# Andaaz Se 🍲

**Some recipes aren't written. They're remembered.**

Andaaz Se turns a grandmother's Hindi/Hinglish cooking video into a recipe a first-time cook can actually follow, and it is honest about which parts are guesses.

**[▶ Live app](https://main.d3pn2q0030pivq.amplifyapp.com)** · **[🎬 Demo video (3 min)](https://youtu.be/PKItQCjsE9k)** · **[📐 Architecture deep-dive](docs/ARCHITECTURE.md)**

Built for **Winter Hacks · Bharat Builds with AWS** (WeMakeDevs × AWS Builder Center), Dec 17–20, 2026.

![Recipe view: what she said, when she said it, and the written step](docs/images/recipe.png)

---

## The problem

Many Indian family recipes were never written down. Nani cooks *andaaz se*, by feel:

> "Thoda sa ghee garam karo. Ek katori suji daalo… jab tak khushbu na aaye. Ab **itni** cheeni daalo."

A transcript of that is still useless to a beginner. How much is *thoda sa*? How big is *ek katori*? And *itni cheeni* ("this much sugar") only makes sense if you can **see her hands**. When the grandchildren move away, these recipes quietly disappear.

## What Andaaz Se does

1. **Upload** a video or voice note of her cooking, and pick whose recipe it is (Dadi, Nani, Maa, Amma, or any name).
2. **Amazon Transcribe** writes down every Hindi word, with a timestamp and a confidence score.
3. **An AI agent** (Strands Agents on Amazon Bedrock) writes a structured recipe: ingredients, steps, sensory "done when" cues, her tips, and questions to ask her next time.

### It's honest about what it doesn't know

Every ingredient and step carries a certainty badge:

| Badge | Meaning | Example |
|---|---|---|
| ✓ **She said it** | A plain amount or action | "do cup paani" → 2 cups water |
| ≈ **We estimated** | A desi measure, converted with a **fixed lookup table** (never an AI guess) | "ek katori suji" → ≈ 150 ml ≈ ¾ cup |
| 👁 **Watch her** | She *showed* it instead of saying it, so we don't invent a number | "itni cheeni" → *see video*, tap **▶ 0:08** to replay that exact moment |

Words that Transcribe was unsure about are marked `(?)`, and the agent re-checks them. Anything still unclear becomes a **"Ask Nani next time"** question instead of a guess.

### Features

- **Thread view:** for every step, *what she said* → *the moment she said it* (tap to play) → *the written step*
- **Cook mode:** one large step at a time, ingredient checklist, keeps the phone screen awake
- **Keep & pass it on:** share to the family WhatsApp group, or print / save as a PDF card
- **My recipes:** a recipe box on your device, no login needed
- **Private by default:** recordings are in a private, encrypted bucket and are deleted after 7 days; the written recipe stays

![Home page](docs/images/home.png)

---

## Architecture

![Architecture](docs/images/architecture.png)

Fully serverless and event-driven, defined as infrastructure as code with **AWS SAM** ([backend/template.yaml](backend/template.yaml)):

```
Browser ──POST /recipes──► API Gateway ─► Lambda create_upload ─► DynamoDB (status UPLOADING)
   │                                           └─► returns a 5-minute presigned S3 POST
   └──── video uploaded DIRECTLY to S3 (never through Lambda) ─► Amazon S3 uploads/
                                                                     │ "Object Created"
                                                                EventBridge rule
                                                                     ▼
                                     Lambda start_transcription ─► Amazon Transcribe (hi-IN)
                                                                     │ "Transcribe Job State Change"
                                                                EventBridge rule
                                                                     ▼
                     Lambda build_recipe: Strands agent ⇄ Amazon Bedrock (DeepSeek V3.2)
                         tools: get_transcript_window · lookup_desi_measure · find_gesture_moments
                         output: validated Pydantic Recipe ─► DynamoDB (status DONE)
Browser ──GET /recipes/{id} every 3 s──► Lambda get_recipe ─► status + recipe + presigned playback URL
```

Status machine: `UPLOADING → TRANSCRIBING → THINKING → DONE / FAILED`

### AWS services

| Service | How it's used |
|---|---|
| **Amazon S3** | Private, encrypted, public-access-blocked bucket. Browser uploads directly with a presigned POST scoped to one key, one content type and ≤ 200 MB. Lifecycle rule deletes recordings after 7 days. |
| **Amazon Transcribe** | Batch transcription in Hindi (`hi-IN`) with word-level timestamps and confidence. Timestamps power tap-to-replay. Job name = recipe ID, so duplicate events can't start two jobs. |
| **Amazon Bedrock** | Model inference for the agent: **DeepSeek V3.2** via the Converse API. The model is a deploy-time parameter (`ModelId`). |
| **AWS Lambda** | 4 functions, Python 3.12 on arm64 (Graviton): `create_upload`, `get_recipe`, `start_transcription`, `build_recipe`. |
| **Amazon EventBridge** | 2 rules make the pipeline event-driven: S3 *Object Created* → start transcription; *Transcribe Job State Change* → run the agent. |
| **Amazon DynamoDB** | On-demand table, one item per recipe. Conditional writes make duplicate events safe (the AI never runs twice for one recipe). |
| **Amazon API Gateway** | HTTP API with CORS and throttling (10 req/s, burst 20). |
| **AWS Amplify Hosting** | Hosts the React + Vite frontend over HTTPS on a global CDN. |
| **AWS IAM** | One least-privilege role per Lambda (e.g. the agent can only read `transcripts/*` and update the table). |
| **Amazon CloudWatch Logs** | Debugging every function. |

### AWS open source

- **[Strands Agents](https://github.com/strands-agents/sdk-python)**: the agent loop, `@tool` functions, and structured output into a Pydantic schema
- **AWS SAM / SAM CLI**: infrastructure as code and deployment
- **boto3** and the **AWS CLI**

---

## The agent

[backend/functions/build_recipe/](backend/functions/build_recipe/)

| File | Role |
|---|---|
| [transcript.py](backend/functions/build_recipe/transcript.py) | Turns Transcribe JSON into timestamped lines; marks low-confidence words `(?)` |
| [tools.py](backend/functions/build_recipe/tools.py) | The 3 tools the model can call |
| [models.py](backend/functions/build_recipe/models.py) | The `Recipe` schema the model must fill in (with `certainty` on every item) |
| [agent.py](backend/functions/build_recipe/agent.py) | Model selection (env-driven), system prompt, `agent(prompt, structured_output_model=Recipe)` |
| [app.py](backend/functions/build_recipe/app.py) | Lambda handler: claim the job, run the agent, save the recipe, friendly errors |

**Tools:**
- `get_transcript_window(start, end)`: word-by-word view with confidence scores, to double-check unclear words
- `lookup_desi_measure(phrase)`: katori, chammach, chutki, mutthi, glass, thoda sa, andaaz se… in Roman or Devanagari, matched as whole words (so `itna` never matches inside `kitna`)
- `find_gesture_moments()`: finds *itna/itni/aise/yahan tak/dekho*, where she shows instead of says

Design choice: **facts come from code, judgement comes from the model.** Conversions are deterministic, so every recipe uses the same numbers; the model decides *when* to use them.

---

## Repository layout

```
backend/
  template.yaml              AWS SAM: every AWS resource
  functions/
    create_upload/           POST /recipes
    get_recipe/              GET /recipes/{id}
    start_transcription/     S3 event → Transcribe
    build_recipe/            Transcribe event → Strands agent → recipe
  scripts/                   end-to-end tests per checkpoint, local agent runner
  tests/                     unit tests (pytest)
  samples/                   a 15 s Hindi test clip + its transcript
frontend/                    React 19 + Vite, deployed to Amplify (deploy.sh)
demo/                        how the demo video was made (script, slides, recording, editing)
docs/
  ARCHITECTURE.md            design decisions, trade-offs, interview Q&A
  LEARNING_GUIDE.md          module-by-module walkthrough
```

## Run it yourself

**Prerequisites:** an AWS account with Transcribe and Bedrock model access, AWS CLI, AWS SAM CLI, Python 3.12, Node 20+.

```bash
# Backend
cd backend
sam build
sam deploy --stack-name andaaz-se --region ap-southeast-2 --resolve-s3 \
  --capabilities CAPABILITY_IAM --parameter-overrides ModelId=deepseek.v3.2
# note the ApiUrl output

# End-to-end test: upload → transcribe → agent → recipe
./scripts/test_checkpoint3.sh <ApiUrl> samples/nani_suji_halwa.m4a

# Unit tests (no AWS needed)
python3.12 -m venv .venv && .venv/bin/pip install strands-agents pytest
.venv/bin/python -m pytest tests -q

# Try the agent locally on a saved transcript
MODEL_ID=deepseek.v3.2 .venv/bin/python scripts/run_agent_local.py samples/transcript_nani_suji_halwa.json

# Frontend
cd ../frontend
cp .env.example .env        # set VITE_API_URL=<ApiUrl>
npm install && npm run dev  # local
./deploy.sh                 # publish to Amplify (set AMPLIFY_APP_ID)
```

**Cost:** pay-per-use, scales to zero. A recipe costs a few cents of Transcribe time plus a fraction of a cent of Bedrock tokens.

---

## Challenges and what I learned

- **Account guardrails:** the free plan's Service Control Policy blocked Transcribe and Bedrock. I learned how SCPs override IAM, upgraded the account, and worked through Bedrock authorization with AWS Support. Because the agent's model is a single config value, switching from the planned Claude to DeepSeek V3.2 needed no code change.
- **S3 307 redirects** for presigned uploads to a new bucket outside us-east-1: fixed by signing against the regional endpoint.
- **Choosing a model by measuring:** DeepSeek V3.2 built the recipe in ~80 s; Amazon Nova 2 Lite didn't finish in 6 minutes on the same agent loop.
- **Idempotency in event-driven systems:** EventBridge can deliver an event twice, so the Transcribe job name equals the recipe ID and DynamoDB conditional writes "claim" each recipe before the AI runs.
- **Honest UX:** the app only *listens*; it doesn't analyze video frames. So the UI says "Watch her" and links to the moment, instead of claiming to know the amount.

## Limitations and future work

- Video frames aren't analyzed yet. Next: send the frame at each "watch her" moment to a vision model to estimate the amount.
- No accounts: recipes are shared by unguessable link, and "My recipes" is per device. Next: Amazon Cognito, with an owner ID per recipe.
- A Transcribe custom vocabulary for kitchen words (katori, kadhai, elaichi) would improve accuracy on real kitchen audio.

## AI tools used

- **Claude Code** (Anthropic): AI coding assistant used throughout for code, infrastructure, debugging and docs.
- **DeepSeek V3.2 on Amazon Bedrock**: the model inside the product's recipe agent.
- **Coqui XTTS-v2**: the demo video's narration is an **AI clone of my own voice**, generated locally on my machine.
- **Playwright**: automated the screen recording of the live app for the demo video.

## Author

**Krishna Sharma**: design, development, AWS infrastructure and demo.
