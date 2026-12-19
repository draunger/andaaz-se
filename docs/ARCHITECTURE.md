# Andaaz Se: Architecture and Design Decisions

> Turn Nani's spoken recipe ("thoda sa ghee, jab tak khushbu na aaye…") into a recipe a first-time cook can follow, with every step linked back to the moment she said it.

This document explains **what** we built, **why** each piece was chosen, **how** each AWS service works underneath, and the **trade-offs** we accepted. Its last section is a list of interview and judging questions with answers.

---

## 1. The problem

| | |
|---|---|
| **Who** | A young person in a hostel or a new city who wants to cook their grandmother's winter halwa (gajar, suji, moong dal). |
| **Moment** | December. Nani explains it over a video call or in a voice note: in Hinglish, full of *"thoda sa"*, *"andaaz se"* ("by eye") and *"itna"* shown with her hand. |
| **Pain** | Written recipes online are not *her* recipe. Her recording has no amounts and no order, and half of it is gestures. |
| **Hard part** | Matching her **words** to her **actions**. Vague amounts, sensory timing ("until it smells nutty"), and gestures the mic cannot hear. |

**Our core design principle: do not hide the uncertainty, show it.** Every step is marked:

- ✅ **Clear**: she said an exact amount ("ek katori suji").
- 🟡 **Estimated**: we turned a vague word into a range ("thoda sa ghee ≈ 1–2 tbsp").
- 🔴 **Watch Nani**: she showed it with her hands, so we link to that moment in the clip.

---

## 2. High-level architecture

```mermaid
flowchart LR
    U[User browser<br/>React app] -->|1. GET upload URL| APIGW[API Gateway<br/>HTTP API]
    APIGW --> L1[Lambda<br/>create-upload]
    L1 -->|write status=UPLOADING| DDB[(DynamoDB<br/>Recipes)]
    L1 -->|presigned POST form| U
    U -->|2. POST video directly| S3[(S3 bucket<br/>uploads/)]
    S3 -->|3. ObjectCreated event| L2[Lambda<br/>start-transcription]
    L2 -->|StartTranscriptionJob| TR[Amazon Transcribe]
    TR -->|transcript JSON| S3T[(S3<br/>transcripts/)]
    TR -->|4. Job State Change| EB[EventBridge]
    EB --> L3[Lambda<br/>build-recipe<br/>Strands Agent]
    L3 -->|read transcript| S3T
    L3 -->|5. Converse API| BR[Amazon Bedrock<br/>DeepSeek V3.2]
    L3 -->|write recipe, status=DONE| DDB
    U -->|6. poll GET /recipes/id| APIGW
    APIGW --> L4[Lambda<br/>get-recipe] --> DDB
    AMP[AWS Amplify Hosting<br/>CDN] -.serves.-> U
```

### Request lifecycle, step by step

1. The **user opens the site**, which is served by **Amplify Hosting** (static React build over a CDN).
2. The user picks a clip. The frontend calls `POST /recipes`. Lambda `create-upload` creates a `recipeId`, writes `{status: UPLOADING}` to DynamoDB, and returns a **presigned S3 POST form** (valid for 5 minutes; S3 enforces max size 200 MB and file type).
3. The **browser uploads the file straight to S3** using that URL. The file never passes through our Lambda.
4. **S3 fires an `ObjectCreated` event**, which invokes Lambda `start-transcription`. It calls `StartTranscriptionJob` (language `hi-IN`, with a custom vocabulary of kitchen words) and sets `status: TRANSCRIBING`.
5. Transcribe works **asynchronously**, writes the transcript JSON (words, timestamps, confidence) to S3, and emits a **"Transcribe Job State Change"** event to **EventBridge**.
6. An EventBridge rule invokes Lambda `build-recipe`. It runs the **Strands agent**, which calls **DeepSeek V3.2 on Amazon Bedrock** and uses our tools to produce a structured recipe. The Lambda saves it to DynamoDB and sets `status: DONE`.
7. The frontend **polls** `GET /recipes/{id}` every 3 seconds, then renders the recipe card. Each step has a **▶ Hear Nani say it** button that seeks the `<video>` to `step.startTime`.

---

## 3. Tech stack, and why each piece

| Layer | Choice | Why this | Alternatives considered |
|---|---|---|---|
| Frontend | **React + Vite + TypeScript** | Fast dev server, simple static build, and `<video>` seeking for the "hear Nani" feature. | Next.js: server-side rendering isn't needed for a single-page tool. |
| Hosting | **AWS Amplify Hosting** | Deploys on each git push, HTTPS, a global CDN, free tier, and a live link for judges in minutes. | S3 + CloudFront by hand: same result with more setup. |
| API | **API Gateway (HTTP API)** | Managed HTTPS endpoint with CORS and throttling. HTTP API is cheaper and simpler than REST API. | A FastAPI server on EC2 means paying for an idle server and patching an OS. |
| Compute | **AWS Lambda (Python 3.12)** | Runs only when called, so idle cost is zero. Scales automatically. Python fits the Strands SDK. | EC2 or ECS Fargate: better for long-running jobs, unnecessary here. |
| File storage | **Amazon S3** | Built for large binary files, highly durable, can trigger events, and supports presigned URLs. | Storing videos in a database (wrong tool, expensive). |
| Speech to text | **Amazon Transcribe** | Supports **Hindi (hi-IN)** and **Indian English (en-IN)**, word-level **timestamps and confidence**, **custom vocabulary**, async batch jobs. | OpenAI Whisper on our own GPU: more work to run and pay for, and not AWS. |
| Agent framework | **Strands Agents (open source, by AWS)** | Model-driven agent loop with Python tools and structured output, and runs well on Bedrock. Little boilerplate. | LangChain: heavier, more abstraction. A raw Bedrock call: no tool use. |
| LLM | **DeepSeek V3.2 on Amazon Bedrock** | Handles Hindi/Hinglish, follows tool calls and the strict recipe schema reliably (tested against Amazon Nova, which was much slower on our agent loop). Bedrock means no GPUs to manage, IAM-based auth, and **prompts are not used to train models**. The model is a deploy-time setting (`ModelId`), so switching models needs no code change. Claude was the first choice but is not enabled on this account. | Self-hosting an open model on SageMaker: costly and slow to set up. |
| Database | **Amazon DynamoDB (on-demand)** | Serverless. We only ever look up by `recipeId`, so a key-value store fits. No connection pool problems from Lambda. | RDS Postgres: relational features we don't need, plus connection limits with Lambda. |
| Events | **S3 Event Notifications + EventBridge** | Loosely coupled steps, so no service waits on another. Transcribe publishes job-state events natively. | Polling Transcribe in a loop: wastes Lambda time and money. |
| Infra as code | **AWS SAM** | The whole backend is one `template.yaml`, so it's reproducible and reviewable. SAM CLI is in the hackathon's open-source list. | Clicking in the console isn't reproducible. CDK is fine but has more concepts. |
| Logs | **Amazon CloudWatch** | Every Lambda logs there automatically, for debugging and the demo. | — |

### Why AWS overall?
1. **Requirement:** the hackathon requires building on AWS to be eligible for prizes.
2. **Managed AI building blocks:** speech-to-text that handles Hindi, and frontier LLMs through one API (Bedrock), with no ML infrastructure to run.
3. **Serverless means pay per use:** a hackathon app has bursty, low traffic. With Lambda, DynamoDB on-demand and S3, **idle cost is about ₹0**, and the same design handles 10,000 users without changes.
4. **Security model:** IAM roles give each Lambda exactly the permissions it needs. There are no API keys hard-coded in our code.

### Why serverless and event-driven (and not one big server)?
- **The hard constraint:** API Gateway HTTP API has a **30-second integration timeout**. Transcribing a 5-minute clip and running an agent can take more than a minute. **We cannot do it inside one HTTP request**, so the work must be **asynchronous**.
- **Event-driven steps** (S3 → Lambda → Transcribe → EventBridge → Lambda) mean each step is small, retryable and independently scalable. A failure in one step doesn't crash the others.
- **Accepted trade-offs:**
  - Cold starts (around 1 second on first call): fine for this use.
  - The 15-minute Lambda limit: our agent finishes in under 1 minute.
  - More moving parts to debug: CloudWatch helps.
  - Tighter tie to AWS: accepted for a hackathon, and the agent logic itself is portable Python.

---

## 4. How each AWS service works underneath (interview depth)

### Amazon S3: object storage
- Stores **objects** (bytes + metadata) under a **key** inside a **bucket**. It's a flat key-value namespace. "Folders" like `uploads/` are just key prefixes.
- **Durability of 99.999999999% (11 nines)**: data is copied across several **Availability Zones** (physically separate data centres in a region).
- **Strong read-after-write consistency** (since Dec 2020): once a PUT succeeds, the next GET returns it.
- **Presigned URL:** our Lambda signs a URL with *its own* IAM credentials (SigV4 signature + expiry). Anyone holding it can do exactly that one operation (upload to this key) until it expires. We use a presigned **POST** rather than PUT because POST policies let S3 itself enforce a max file size (`content-length-range`) and content type. **Why we use it:** Lambda's request payload limit is **6 MB** and API Gateway's is **10 MB**, but videos are bigger. Direct-to-S3 upload avoids both limits and saves Lambda time.
- **Event notifications:** S3 can invoke a Lambda on `s3:ObjectCreated:*` for a prefix, which is our pipeline trigger.
- **Security:** Block Public Access is on. Objects are encrypted at rest (SSE-S3) by default. A lifecycle rule deletes uploads after 7 days, for privacy and cost.

### AWS Lambda: functions as a service
- You upload code. AWS runs it in a **Firecracker microVM** (a lightweight VM with strong isolation) when an event arrives.
- **Cold start:** the first call creates the environment and runs your import code, which takes extra time. Later calls **reuse the warm environment**, so we create boto3 clients *outside* the handler to reuse them.
- **Scaling:** each concurrent request gets its own environment. The default account limit is 1,000 concurrent executions.
- **Limits that matter to us:** 15-minute max runtime, a 6 MB synchronous payload, and a 250 MB unzipped deployment package (container images can be up to 10 GB, which is our fallback if dependencies get large).
- **Pricing:** per request plus per GB-second of memory × time. The free tier covers 1M requests a month.
- **Async invocations** (from S3 and EventBridge) are **retried twice** automatically on error. We add a **dead-letter queue / on-failure destination** so failed jobs aren't lost silently.

### Amazon API Gateway (HTTP API)
- A managed HTTPS front door that handles TLS, routing (`POST /recipes`), CORS and throttling, then forwards to a Lambda as a JSON event.
- HTTP API vs REST API: HTTP API is **cheaper and lower-latency**, and we don't need REST API extras like request validation models or usage plans.

### Amazon Transcribe: automatic speech recognition
- A deep-learning speech model turns audio into text. **Batch mode:** you give it an S3 file, it runs as a job and writes the output JSON to S3.
- **The output** contains `items[]`, one per word, each with `start_time`, `end_time`, `content` and **`confidence`**. **We use the timestamps to link each recipe step to the clip**, and low confidence to flag words that may be wrong.
- **Custom vocabulary:** a list of domain words (suji, elaichi, kadhai, bhoono) that improves recognition of rare words.
- **Languages:** `hi-IN` handles Hindi with common English words. Multi-language identification (`IdentifyMultipleLanguages` with `hi-IN` + `en-IN`) is an option for heavily code-switched audio. We tested both on our clips and kept the one with better results.
- **Streaming vs batch:** streaming is for live captions. We chose **batch** because the input is a recorded clip, which is simpler and cheaper.

### Amazon Bedrock: managed foundation models
- **One API** (the `Converse` API) to call models from several providers (Anthropic Claude, Amazon Nova, Meta Llama…). There are no GPUs or servers to manage.
- **Auth is IAM**, not an API key. The Lambda's role needs `bedrock:InvokeModel`.
- **Data privacy:** prompts and outputs are **not used to train** the models and are not shared with the model provider. That matters because we send family recordings.
- **Model access** must be enabled once per account in the console. **Cross-region inference profiles** route requests to whichever nearby region has capacity.
- **Pricing:** per input and output token.

### Strands Agents: the agent framework
- An **open-source Python SDK from AWS**. An **agent = model + system prompt + tools**.
- **The agent loop:** the model reads the task and decides to call a tool. Strands runs our Python function and feeds the result back. The model continues until it has an answer. We don't hand-code the control flow; **the model decides**, which Strands calls being "model-driven".
- **Tools** are plain Python functions with the `@tool` decorator. The docstring and type hints become the tool description the model sees.
- **Structured output:** we give it a **Pydantic model** (`Recipe`), and Strands makes the model return data matching that schema, so the frontend always gets valid JSON.
- **Our tools:**

| Tool | What it does | Why it's a tool and not part of the prompt |
|---|---|---|
| `get_transcript_window(start, end)` | Returns the exact words with timestamps between two times | Keeps the context small and gives the model exact timestamps instead of guesses |
| `lookup_desi_measure(phrase)` | A fixed table: "thoda sa" → 1–2 tsp/tbsp by ingredient, "ek katori" → ~150 ml, "ek mutthi" → ~30 g | **Consistent, explainable answers** for amounts instead of the model making them up each time |
| `flag_gesture(time, reason)` | Marks a moment where the amount was shown by hand ("itna", "aise") | Produces the 🔴 "Watch Nani" steps |
| `describe_frame(time)` *(future work, not built)* | Takes a video frame at that time and asks a Claude model that reads images to estimate the amount | Turns the "mic can't see gestures" problem into a feature |

**Why use an agent and not a single prompt?** An honest answer: a single prompt gets you about 70% of the way. The agent adds **fixed amount lookups** (the same phrase always maps to the same range), **exact timestamp lookup**, and **multimodal gesture checks**, and each tool call is visible in logs, so the output can be checked.

### Amazon DynamoDB: NoSQL key-value store
- A table is split into **partitions** by hashing the **partition key**, so reads and writes by key are fast (single-digit milliseconds) at any scale.
- **Our access pattern is only "get or update recipe by recipeId"**, which is a perfect fit. No joins needed.
- **On-demand capacity:** pay per request, nothing to provision, and free-tier friendly.
- **Why not RDS:** each Lambda environment would open its own database connection, which can exhaust Postgres connection limits (it needs RDS Proxy). DynamoDB uses HTTP calls with no connections to manage.

### Amazon EventBridge
- A serverless **event bus**. AWS services publish events, and **rules** match on event patterns and send them to targets.
- Our rule: `source = aws.transcribe`, `detail-type = Transcribe Job State Change`, `TranscriptionJobStatus ∈ {COMPLETED, FAILED}` → Lambda `build-recipe`.
- This **decouples** our code from Transcribe: we don't keep checking whether the job is finished; Transcribe tells us.

### AWS IAM: security
- **Principle of least privilege:** each Lambda has its own role:
  - `create-upload`: `s3:PutObject` on `uploads/*`, `dynamodb:PutItem`
  - `start-transcription`: `transcribe:StartTranscriptionJob`, `s3:GetObject` on `uploads/*`, `dynamodb:UpdateItem`
  - `build-recipe`: `s3:GetObject` on `transcripts/*`, `bedrock:InvokeModel`, `dynamodb:UpdateItem`
- No access keys in code. Lambdas get temporary credentials from their role automatically.

### AWS Amplify Hosting
- Connect the GitHub repo. Each push runs `npm run build` and deploys the static files to a **CDN** with HTTPS. Pull requests can get preview URLs.

---

## 5. Data model

**DynamoDB table `Recipes`** (partition key `recipeId`)

```json
{
  "recipeId": "r_01JF8…",
  "status": "UPLOADING | TRANSCRIBING | THINKING | DONE | FAILED",
  "videoKey": "uploads/r_01JF8….mp4",
  "transcriptKey": "transcripts/r_01JF8….json",
  "createdAt": "2026-12-17T10:30:00Z",
  "error": null,
  "recipe": {
    "title": "Nani's Gajar ka Halwa",
    "servings": "4",
    "ingredients": [
      {"name": "ghee", "said": "thoda sa ghee", "amount": "1–2 tbsp", "certainty": "estimated"}
    ],
    "steps": [
      {
        "order": 1,
        "text": "Heat 1–2 tbsp ghee in a heavy kadhai on medium flame.",
        "said": "pehle kadhai mein thoda sa ghee garam karo",
        "startTime": 42.3,
        "endTime": 47.9,
        "certainty": "estimated",
        "cue": "Ghee is ready when it melts fully and shimmers"
      }
    ],
    "nanisTips": ["Gajar laal wali lena, Dilli wali"]
  }
}
```

**Why we keep `said` next to `text`:** the original words stay visible and can be checked, and the user can always see what Nani actually said.

## 6. API contract

| Method | Path | Request | Response |
|---|---|---|---|
| `POST` | `/recipes` | `{ "fileName": "halwa.mp4", "contentType": "video/mp4" }` | `{ "recipeId", "uploadUrl" }` |
| `GET` | `/recipes/{id}` | — | `{ "status", "recipe"?, "videoUrl"? }` (`videoUrl` is a presigned GET for playback) |

**Why polling and not WebSockets?** Processing takes about 30–90 seconds, and polling every 3 seconds is about 30 tiny requests. WebSockets (API Gateway WebSocket API or AppSync) would add connection management for no real gain. **It's the simple choice, and it can be upgraded later.**

---

## 7. Reliability and failure handling

| Failure | What happens |
|---|---|
| Upload never completes | Status stays `UPLOADING`. The UI times out after 2 minutes and offers a retry. |
| Transcribe job fails (bad audio) | EventBridge also sends `FAILED` events. `build-recipe` sets `status: FAILED` with a friendly reason. |
| Bedrock throttles or errors | Strands/boto3 retries with exponential backoff, and Lambda's async retry runs twice more. After that, it goes to the on-failure destination (SQS) and the status becomes `FAILED`. |
| The model returns bad JSON | Pydantic structured output validates it. On failure we retry once with the validation error included in the prompt. |
| The same S3 event delivered twice | **Idempotency:** the Transcribe job name = `recipeId`. Starting a second job with the same name fails, and we ignore that error. |

## 8. Security and privacy
- The S3 bucket is private. Access is only through short-lived presigned URLs.
- Data is encrypted at rest (S3 SSE, DynamoDB default) and in transit (HTTPS everywhere).
- Least-privilege IAM role per Lambda. No secrets in the repo.
- Bedrock doesn't use our data for training. Uploads are auto-deleted after 7 days by an S3 lifecycle rule.
- API Gateway throttling limits abuse and runaway cost.
- *Not in the MVP:* user accounts (Cognito). With accounts, each family could keep private recipe books.

## 9. Cost (rough, for a demo-scale app)

| Service | Approximate cost |
|---|---|
| Transcribe | ~US$0.024 per audio minute → a 5-minute clip is about ₹10 |
| Bedrock (DeepSeek V3.2) | A few thousand tokens per recipe → around ₹1–5 depending on the model |
| Lambda, API Gateway, DynamoDB, S3, Amplify | Within free tier at hackathon scale |

**The point to make in interviews:** cost **scales with use, not with time**. With no users, the bill is about zero. *(Check the current prices on the AWS pricing pages before quoting numbers.)*

## 10. Scaling: what happens with 100,000 users?
- Lambda, API Gateway, S3, DynamoDB on-demand and EventBridge **all scale automatically**.
- **Real bottlenecks:** Transcribe has a limit on concurrent jobs, and Bedrock has a tokens-per-minute limit. **The fix:** put an **SQS queue** in front of `start-transcription` and `build-recipe` to smooth spikes, request higher quotas, and use cross-region inference.
- **Caching:** reuse the stored result for a re-uploaded file by hashing it (the SHA-256 of the file is the key).

## 11. Known limitations, stated honestly
- Gesture amounts are **estimates**. That's why we mark them and link to the video instead of pretending.
- Transcription quality drops with heavy background noise (pressure-cooker whistles!).
- Our desi-measure table is hand-built and region-specific (one "katori" isn't the same size everywhere).

## 12. Future work
- Use the vision model for every gesture moment (the stretch goal), and keyframe thumbnails per step.
- A "cook-along" mode: Polly reads each step aloud in Nani's style, and you say "next" to continue.
- Family recipe books (Cognito + per-user DynamoDB partition).
- Regional languages: Transcribe supports Tamil, Telugu, Marathi, Gujarati and more.

---

## 13. Interview and judge questions, with answers

**Q1. Walk me through your architecture.**
A React app on Amplify uploads the video directly to S3 with a presigned URL. An S3 event triggers a Lambda that starts an async Transcribe job. When it finishes, EventBridge triggers a second Lambda that runs a Strands agent on Amazon Bedrock (DeepSeek V3.2) to build a structured recipe, which is saved in DynamoDB. The frontend polls an API Gateway endpoint until the status is DONE.

**Q2. Why not do everything in one API call?**
API Gateway times out at about 30 seconds, and transcription plus agent work can take more than a minute. So it must be asynchronous. The event-driven steps also give us retries and isolation per step.

**Q3. Why presigned URLs?**
Lambda and API Gateway have 6 MB and 10 MB payload limits, and videos are bigger. Direct upload also saves Lambda time and money. The URL is limited to one key, one method and 5 minutes, so it's safe.

**Q4. Why DynamoDB and not MySQL or Postgres?**
Our only access pattern is lookup by ID, so key-value is enough. It's serverless with no connection pooling problem from Lambda, and on-demand costs about zero when idle. If we needed complex queries (search recipes by ingredient), I'd add an index (GSI) or OpenSearch.

**Q5. What is a cold start, and did it matter?**
It's the extra time on the first call while Lambda creates a microVM and runs imports. For an async pipeline that already takes 30+ seconds, a 1-second cold start doesn't matter. If it did, I'd use provisioned concurrency or SnapStart (for Python), and keep imports light.

**Q6. Why use an agent, and what is "agentic" about it?**
The model decides which tools to call: it fetches exact transcript windows, looks up amounts in a fixed table, and flags gestures. The tools make the output consistent and easy to check. A single prompt would hallucinate timestamps and give different amounts each run.

**Q7. How do you stop the LLM from hallucinating?**
(1) Fixed tools for amounts and timestamps. (2) Pydantic structured output. (3) We keep the original `said` text next to every step. (4) We mark certainty and never present an estimate as exact. (5) Every step links to the source moment in the video, so the user can check it.

**Q8. How did you handle Hinglish?**
Transcribe `hi-IN` (it returns Devanagari, with word timestamps and confidence). Low-confidence words are marked `(?)` and the agent can re-check them with a tool, so mis-heard words like भनो → भूनो are recovered from cooking context. A custom vocabulary for kitchen terms is planned future work.

**Q9. How does it scale? Where would it break first?**
The serverless parts scale automatically. It would break first at the Transcribe concurrent-job and Bedrock token quotas. The fix: SQS buffering, quota increases, cross-region inference, and caching by file hash.

**Q10. What if Lambda processes the same event twice?**
Async invocations can be delivered more than once, so the handlers are idempotent: the Transcribe job name = recipeId, and DynamoDB updates use conditional writes on status.

**Q11. How is the app secured?**
Private bucket, presigned URLs, least-privilege IAM role per function, encryption at rest and in transit, API throttling, no secrets in code, and Bedrock doesn't train on our data.

**Q12. How much does it cost?**
About ₹10–15 per 5-minute recipe (mostly Transcribe), and about zero when idle. Pay-per-use was a deliberate choice.

**Q13. What does Strands do that a plain Bedrock call doesn't?**
It runs the agent loop (model → tool → model), handles tool definitions from Python type hints and docstrings, validates structured output, and plugs into Bedrock and observability. Without it I'd write that loop and the JSON tool schemas myself.

**Q14. Why serverless instead of EC2?**
The traffic is bursty and low. EC2 means paying 24/7, patching the OS and setting up scaling. Lambda has zero idle cost and scales on its own. The trade-offs are cold starts, the 15-minute limit and being tied to AWS, and none of those matter for this workload.

**Q15. What was the hardest technical problem?**
Amounts shown with a gesture: the transcript only says "itna". We detect those moments and mark them, link to the exact timestamp, and (future work) send the video frame to a vision model that reads images to estimate the amount.

**Q16. What would you do differently with more time?**
SQS buffering, Cognito accounts, an evaluation set of 20 recorded recipes to measure the accuracy of amounts and steps, and support for more regional languages.

**Q17. How did you test it?**
Unit tests for the tools (the measure table, the transcript window), a fixed sample transcript JSON to test the agent without calling Transcribe, and end-to-end runs on 3 real family recordings.

**Q18. What does the infrastructure-as-code give you?**
The whole backend (bucket, table, Lambdas, roles, EventBridge rule, API) is in one SAM `template.yaml`. `sam deploy` recreates it in any account, and changes are reviewed in git like code.

---

## 14. Repo layout (planned)

```
bharatbulid/
├── docs/ARCHITECTURE.md        ← this file
├── backend/
│   ├── template.yaml           ← AWS SAM: all infrastructure
│   ├── functions/
│   │   ├── create_upload/app.py
│   │   ├── start_transcription/app.py
│   │   ├── build_recipe/
│   │   │   ├── app.py          ← Lambda handler
│   │   │   ├── agent.py        ← Strands agent + system prompt
│   │   │   ├── tools.py        ← @tool functions
│   │   │   └── models.py       ← Pydantic Recipe schema
│   │   └── get_recipe/app.py
│   └── vocab/kitchen_hi.txt    ← Transcribe custom vocabulary
├── frontend/                   ← React + Vite (deployed with Amplify)
└── README.md                   ← problem, demo video, how AWS is used, AI tools used
```
