# Andaaz Se: Learning Guide (Checkpoints 1 and 2)

How the whole system works, then one module at a time. For each module:
**what it is → where it is in the code → how it connects → try it yourself → check yourself.**

Live values used in the examples (region **ap-southeast-2 / Sydney**):

| Thing | Value |
|---|---|
| API URL | `https://nsbjzr7cr0.execute-api.ap-southeast-2.amazonaws.com` |
| S3 bucket | `andaaz-se-mediabucket-wnm3ukodruix` |
| DynamoDB table | `andaaz-se-RecipesTable-PAEZKQD58DET` |
| CloudFormation stack | `andaaz-se` |

---

## Part 1: The big picture

### What works today
A user uploads a recording of Nani cooking. Within seconds the system starts transcribing it, and about 15 seconds later her words (Hindi, with the time each word was said) are saved in S3. The browser can ask for the status at any time.

### The whole flow

```
                                   ┌──────────────── DynamoDB (tracking slips) ───────────────┐
                                   │  r_ID : UPLOADING  ──►  TRANSCRIBING                      │
                                   └────▲──────────────────────────▲──────────────────▲───────┘
                                  ② writes                    ⑦ updates          ⑨ reads
                                        │                          │                  │
Browser ─① POST /recipes─► API Gateway ─► Lambda create_upload     │                  │
   │◄──────────── ③ recipeId + 5-minute upload pass ───┘           │                  │
   │                                                                │                  │
   ├─④ upload file + pass ──────────► S3  uploads/r_ID.m4a          │                  │
   │                                   │                            │                  │
   │                                   │ ⑤ "Object Created" event   │                  │
   │                                   ▼                            │                  │
   │                              EventBridge rule ─⑥─► Lambda start_transcription     │
   │                              (our bucket,               │                         │
   │                               prefix uploads/)          │ ⑧ StartTranscriptionJob │
   │                                                         ▼                         │
   │                                               Amazon Transcribe (≈15 s, async)    │
   │                                                         │                         │
   │                                   S3  transcripts/r_ID.json  ◄──┘ (words + times) │
   │                                                                                   │
   └─⑩ GET /recipes/r_ID every 3 s ─► API Gateway ─► Lambda get_recipe ────────────────┘
```

| Step | Who does it | What happens |
|---|---|---|
| ① | Browser | Asks to upload: sends only the file **name and type**, not the file |
| ② | `create_upload` | Makes `r_ID`, saves the slip `UPLOADING` in DynamoDB |
| ③ | `create_upload` | Returns `r_ID` + a **presigned POST** (5-minute upload pass) |
| ④ | Browser | Uploads the file **directly to S3** using the pass |
| ⑤ | S3 (AWS itself) | Announces "Object Created" on EventBridge |
| ⑥ | EventBridge (AWS itself) | Rule matches (`uploads/` in our bucket) → invokes `start_transcription` |
| ⑦⑧ | `start_transcription` | Starts the Transcribe job, then sets the slip to `TRANSCRIBING` |
| — | Amazon Transcribe | Reads the audio from S3, writes `transcripts/r_ID.json` |
| ⑨⑩ | `get_recipe` | Browser polls; returns the current status (+ a video playback link) |

### Three ideas that explain the whole design
1. **The file goes straight to S3.** API Gateway (10 MB) and Lambda (6 MB) can't carry a 200 MB video. Lambda only hands out a signed pass.
2. **The work is asynchronous.** Transcription takes far longer than an HTTP request can wait (API Gateway times out at ~30 s). So the browser gets an ID immediately and polls a status slip.
3. **Events connect the pieces, and the recipe ID is the thread.** No Lambda calls another Lambda. S3 and EventBridge pass the file name (`uploads/r_ID.m4a`), and the same `r_ID` is the DynamoDB key, the Transcribe job name and the transcript name.

### The files

```
backend/
├── template.yaml                        Module 1: all infrastructure (IaC)
├── functions/
│   ├── create_upload/app.py             Module 5: POST /recipes
│   ├── get_recipe/app.py                Module 6: GET /recipes/{id}
│   └── start_transcription/app.py       Module 8: starts Transcribe
├── scripts/
│   ├── test_checkpoint1.sh              Module 11: tests for checkpoint 1
│   └── test_checkpoint2.sh              Module 11: tests for checkpoint 2
└── samples/nani_suji_halwa.m4a          15-second Hindi test clip
```

### Suggested order of study
| # | Module | Checkpoint |
|---|---|---|
| 1 | `template.yaml` and SAM/CloudFormation | 1 + 2 |
| 2 | S3 (storage) | 1 |
| 3 | DynamoDB (tracking slips) | 1 |
| 4 | API Gateway + Lambda | 1 |
| 5 | `create_upload` | 1 |
| 6 | `get_recipe` | 1 |
| 7 | EventBridge | 2 |
| 8 | `start_transcription` | 2 |
| 9 | Amazon Transcribe | 2 |
| 10 | IAM, SCPs and security | 1 + 2 |
| 11 | Testing and debugging | 1 + 2 |

---

## Module 1: `template.yaml` (Infrastructure as Code)

**What it is.** A description of every AWS resource the app needs. It is not a program: it is read only when you run `sam deploy`.

**How it is used.**
```
sam build   → packs each functions/<name>/ folder
sam deploy  → uploads the code, sends template.yaml to CloudFormation
CloudFormation → compares with what already exists → creates / modifies / deletes only the difference
```
After deploying, AWS runs the resources on its own. Editing the file changes nothing on AWS until the next `sam deploy`.

**What it creates (14 resources in the stack: 10 from checkpoint 1, 4 added in checkpoint 2).**

| In the template | Becomes | Added in |
|---|---|---|
| `MediaBucket` | S3 bucket: private, encrypted, 7-day expiry, CORS, EventBridge announcements on | CP1 (CP2 added the announcements) |
| `RecipesTable` | DynamoDB table, key `recipeId`, on-demand | CP1 |
| `HttpApi` | API Gateway HTTP API with CORS and throttling | CP1 |
| `CreateUploadFunction` | Lambda + IAM role + route `POST /recipes` | CP1 |
| `GetRecipeFunction` | Lambda + IAM role + route `GET /recipes/{recipeId}` | CP1 |
| `StartTranscriptionFunction` | Lambda + IAM role + EventBridge rule + invoke permission | CP2 |

**Key syntax.**
- `Globals:`: settings every Lambda inherits (Python 3.12, arm64, 10 s, 256 MB, `TABLE_NAME`, `BUCKET_NAME`)
- `!Ref X`: the name of X. `!GetAtt X.Arn`: its ARN. `!Sub "${X.Arn}/uploads/*"`: fill values into text
- `Events:` under a function: what triggers it (`HttpApi`, `EventBridgeRule`)
- `Policies:` under a function: its IAM permissions

**Try it yourself.**
```bash
cd backend
sam validate                       # checks the template is well-formed
aws cloudformation describe-stack-resources --stack-name andaaz-se \
  --query 'StackResources[].[LogicalResourceId,ResourceType]' --output table
```
In the console: CloudFormation → `andaaz-se` → **Resources**, **Events** and **Template** tabs.

**Check yourself.**
1. If you edit `template.yaml` and save it, does anything change on AWS? When does it?
2. Why did the checkpoint 2 deploy show `Modify MediaBucket` with `Replacement: False`, and why does that matter?
3. What would CloudFormation do if a deploy failed halfway?

---

## Module 2: S3 (file storage)

**What it is.** Object storage: a bucket holds objects (files) under keys (names). "Folders" are just key prefixes.

**Our bucket's layout.**
```
andaaz-se-mediabucket-wnm3ukodruix/
├── uploads/r_<id>.m4a        ← written by the browser (with a presigned POST)
└── transcripts/r_<id>.json   ← written by Amazon Transcribe
```

**Settings (all in `template.yaml` → `MediaBucket`).**
| Setting | Why |
|---|---|
| Block all public access | Family recordings. Nobody can make the bucket public |
| AES-256 encryption | Encrypted at rest |
| Lifecycle: delete after 7 days | Privacy and cost |
| CORS (POST, GET) | The browser can upload and play files directly |
| EventBridge announcements | CP2: every new file becomes an event |

**How it connects.**
- **In:** browser uploads with a pass from `create_upload`; Transcribe writes transcripts.
- **Out:** an "Object Created" event to EventBridge (Module 7); a 1-hour playback link from `get_recipe`.
- **Bug we fixed:** the pass pointed at S3's *global* address, which redirects (HTTP 307) for new buckets outside us-east-1, and a browser form upload doesn't follow redirects. Both Lambdas now use the **regional** address (`s3.ap-southeast-2.amazonaws.com`).

**Try it yourself.**
```bash
aws s3 ls s3://andaaz-se-mediabucket-wnm3ukodruix/uploads/
aws s3 ls s3://andaaz-se-mediabucket-wnm3ukodruix/transcripts/
```

**Check yourself.**
1. Why doesn't the video go through Lambda?
2. Test 7 in `test_checkpoint1.sh` got a 403. What does that prove?
3. Why is the transcript in the same bucket not a problem for the EventBridge rule?

---

## Module 3: DynamoDB (the tracking slip)

**What it is.** A serverless key-value database. Each item has a unique key; reads and writes by key are fast at any scale.

**One item, over time.**
```json
{ "recipeId": "r_62d4…", "status": "UPLOADING",   "videoKey": "uploads/r_62d4….m4a",
  "contentType": "audio/mp4", "originalFileName": "nani_suji_halwa.m4a", "createdAt": "2026-12-19T…" }
                                     ↓ (start_transcription)
{ … "status": "TRANSCRIBING" … }
```
Status machine: `UPLOADING → TRANSCRIBING → (CP3: THINKING → DONE)`, or `FAILED` with an `error` message.

**Who touches it.**
| Lambda | Operation | Permission |
|---|---|---|
| `create_upload` | `put_item` (create) | `dynamodb:PutItem` |
| `start_transcription` | `update_item` (status) | `dynamodb:UpdateItem` |
| `get_recipe` | `get_item` (read) | `dynamodb:GetItem` |

**Two details worth knowing.**
- **Conditional update:** `start_transcription` changes the status *only if* it is currently `UPLOADING`, so a late or duplicate event can never move a recipe backwards.
- **Decimals:** DynamoDB returns numbers as `Decimal`. `get_recipe` converts them before `json.dumps` (needed in CP3 for timestamps).

**Why DynamoDB and not a SQL database?** We only ever look up by `recipeId`. It is serverless and pay-per-request (~₹0 idle), and Lambda doesn't have to manage database connections.

**Try it yourself.**
```bash
aws dynamodb scan --table-name andaaz-se-RecipesTable-PAEZKQD58DET \
  --query 'Items[].[recipeId.S,status.S]' --output table
```

**Check yourself.**
1. Why do we create the slip *before* the file is uploaded?
2. What does `only_if="UPLOADING"` protect against?

---

## Module 4: API Gateway + Lambda

**What they are.**
- **API Gateway:** the public HTTPS front door (≈ `app.listen` + routing in Express). Adds CORS and throttling (10 req/s, burst 20).
- **Lambda:** runs our `handler(event, context)` only when triggered (≈ an Express route handler, without a server). Pay per run, scales automatically.

**One request, step by step.**
```
POST /recipes
→ API Gateway: CORS ok? under rate limit? route "POST /recipes" → CreateUploadFunction
→ packs the HTTP request into a JSON "event" (body, headers, pathParameters…)
→ invokes the Lambda (permission created by SAM at deploy)
→ handler returns {"statusCode": 201, "headers": …, "body": "<json text>"}
→ API Gateway turns that into a real HTTP response
```

**How Lambda talks to other services.** `boto3` (the AWS SDK for Python). Credentials come automatically from the function's IAM role. No keys in code.

**Cold vs warm.** Code at the top of `app.py` (creating boto3 clients) runs once per environment (cold start); later calls reuse it.

**Try it yourself.**
```bash
curl -s -X POST https://nsbjzr7cr0.execute-api.ap-southeast-2.amazonaws.com/recipes \
  -H "Content-Type: application/json" -d '{"fileName":"a.m4a","contentType":"audio/mp4"}'
```
Console: Lambda → a function → **Monitor → View CloudWatch logs**.

**Check yourself.**
1. What in our system plays the role of Express's `app.listen`? Of `req`?
2. Why must `body` in the return value be a string?

---

## Module 5: `create_upload/app.py` (`POST /recipes`)

**Job:** check → name → slip → pass.

```
1. CHECK  body is JSON; contentType is one Transcribe can read   (else 400)
2. NAME   recipe_id = "r_" + 32 random hex;  video_key = "uploads/<id>.<ext>"
3. SLIP   DynamoDB put_item: status UPLOADING
4. PASS   s3.generate_presigned_post(... content-type must match, 1 B–200 MB, expires in 300 s)
→ 201 {"recipeId", "upload": {"url", "fields"}}
```

**Why these choices.**
- `.mov` is rejected up front because Transcribe can't read it (fail fast with a clear message).
- We ignore the user's file name for the key: no collisions, no `../` tricks, and the ID becomes the Transcribe job name.
- **Presigned POST, not PUT:** POST lets S3 itself enforce the size limit and content type.
- `generate_presigned_post` doesn't contact S3. It signs locally with the Lambda's role credentials; S3 checks the signature at upload time.

**Check yourself.**
1. Which line connects this file to checkpoint 2? (Hint: the key format.)
2. What would happen if someone reused an upload pass after 6 minutes?

---

## Module 6: `get_recipe/app.py` (`GET /recipes/{recipeId}`)

**Job:** the status checker the browser polls.

```
1. CHECK ID   regex ^r_[0-9a-f]{32}$              (else 400, before touching the DB)
2. FIND SLIP  DynamoDB get_item                    (missing → 404)
3. REPLY      status always; recipe / error only when present
4. VIDEO LINK if not UPLOADING: 1-hour presigned GET (the bucket is private)
→ 200 {"recipeId", "status", "recipe"?, "error"?, "videoUrl"?}
```

**Check yourself.**
1. Why are "junk ID" (400) and "unknown ID" (404) different answers?
2. Why does it hide `videoKey` from the response?

---

## Module 7: EventBridge (the "loudspeaker")

**What it is.** A serverless event bus. AWS services publish events; **rules** match patterns and send matching events to targets.

**Our rule (in `template.yaml` → `StartTranscriptionFunction` → `Events`).**
```yaml
source: [aws.s3]
detail-type: [Object Created]
detail:
  bucket: { name: [<our bucket>] }
  object: { key: [{ prefix: uploads/ }] }
```
Every condition must match. `transcripts/…` files are ignored, so Transcribe's output can't re-trigger the pipeline.

**The event our Lambda receives (shortened).**
```json
{ "source": "aws.s3", "detail-type": "Object Created",
  "detail": { "bucket": { "name": "andaaz-se-mediabucket-…" },
              "object": { "key": "uploads/r_62d4….m4a", "size": 95593 } } }
```

**Why S3 → EventBridge → Lambda, and not S3 → Lambda directly?** A direct S3 notification makes the bucket depend on the function while the function depends on the bucket (its permissions and `BUCKET_NAME`): a **circular dependency** CloudFormation can't create. With EventBridge, the bucket just announces; it doesn't need to know who listens. Checkpoint 3 uses the same pattern for "Transcribe finished".

**Check yourself.**
1. What would happen without the `prefix: uploads/` filter?
2. Who writes the event JSON: our code or AWS?

---

## Module 8: `start_transcription/app.py` (the "manager")

**Job:** read the event → validate → start Transcribe → update the slip. Runs in well under a second.

```python
key = event["detail"]["object"]["key"]                    # "uploads/r_62d4….m4a"
match = KEY_PATTERN.match(key)                            # check it AND extract:
recipe_id, media_format = match.group(1), match.group(2)  #   "r_62d4…", "m4a"

transcribe.start_transcription_job(
    TranscriptionJobName=recipe_id,                       # same ID everywhere
    Media={"MediaFileUri": f"s3://{BUCKET}/{key}"},       # Transcribe reads S3 directly
    MediaFormat=media_format,
    LanguageCode=LANGUAGE,                                # "hi-IN" (from template.yaml)
    OutputBucketName=BUCKET,
    OutputKey=f"transcripts/{recipe_id}.json",
)
_set_status(recipe_id, "TRANSCRIBING", only_if="UPLOADING")
```

**Design decisions.**
| Decision | Reason |
|---|---|
| It doesn't wait for the transcript | Lambda bills per second; Transcribe works on its own |
| Start the job first, then update the status | The slip only says `TRANSCRIBING` once the job really exists |
| `ConflictException` is treated as success | Events can be delivered twice; a duplicate job name means the work is already happening (**idempotency**) |
| On any other error: status `FAILED` + re-raise | The user sees a reason; Lambda logs the error and retries |

**Check yourself.**
1. How does this Lambda know the recipe ID without reading DynamoDB?
2. What happens if EventBridge delivers the same event twice?

---

## Module 9: Amazon Transcribe (speech to text)

**What it is.** A managed speech-recognition service. **Batch mode:** start a job pointing at a file in S3; it writes a JSON result to S3 when done.

**Our real result** (15-second Hindi clip, finished in ~15 s):
```
TEXT: बेटा पहले कढ़ाई में थोड़ा सा घी गरम करो । फिर एक कटोरी सूजी डालो और धीमी आँच पर भनो …
  0.04-0.68  0.887  बेटा
  2.36-2.56  0.915  घी
  4.00-4.56  0.018  कटोरी     ← right word, but very low confidence
```
Shape of the file:
```json
{ "results": {
    "transcripts": [ { "transcript": "<full text>" } ],
    "items": [ { "type": "pronunciation", "start_time": "2.36", "end_time": "2.56",
                 "alternatives": [ { "content": "घी", "confidence": "0.915" } ] } ] } }
```

**What to remember.**
- `hi-IN` returns **Devanagari** script. That's fine: the AI in checkpoint 3 reads Hindi.
- **Word timestamps** power the "▶ Hear Nani say it" button later.
- **Confidence** shows where Transcribe is unsure. It made one mistake: "भनो" instead of "भूनो" (roast). The AI can fix these from context, and a custom kitchen vocabulary would help.
- Transcribe reads and writes S3 **using the calling Lambda's permissions**, which is why `start_transcription` has `s3:GetObject` on `uploads/*` and `s3:PutObject` on `transcripts/*`.

**Try it yourself.**
```bash
aws transcribe list-transcription-jobs --max-results 5 --output table
aws s3 cp s3://andaaz-se-mediabucket-wnm3ukodruix/transcripts/<r_id>.json - | python3 -m json.tool | head -40
```

**Check yourself.**
1. Where does Transcribe get the audio from, and where does it put the result?
2. Why are the word timestamps important for this product?

---

## Module 10: IAM, SCPs and security

**IAM roles.** Each Lambda has its own role with only what it needs (**least privilege**):

| Lambda | Allowed |
|---|---|
| `create_upload` | `s3:PutObject` on `uploads/*`, `dynamodb:PutItem` |
| `get_recipe` | `dynamodb:GetItem`, `s3:GetObject` on `uploads/*` |
| `start_transcription` | `transcribe:StartTranscriptionJob`, `s3:GetObject` on `uploads/*`, `s3:PutObject` on `transcripts/*`, `dynamodb:UpdateItem` |

AWS gives each running Lambda **temporary credentials** for its role; boto3 finds them and signs every request. The presigned upload pass is signed with those same credentials, so S3 trusts it.

**How AWS decides (the order that bit us).**
```
1. Does an SCP (organization rule) explicitly DENY it?  → yes → refused   ← our free-plan Transcribe error
2. Does the IAM policy ALLOW it?                         → no  → refused
3. Otherwise                                             → allowed
```
An **explicit deny always wins**. On the free plan, an AWS Organization SCP denied Transcribe, even though our IAM allowed it. Upgrading the account lifted it. (Bedrock model access is a separate, still-pending authorization.)

**Other protections already in place.** Private bucket, presigned URLs (5 min upload, 1 h playback), size/type limits enforced by S3, input validation (400s), API throttling, auto-delete after 7 days, a $20 monthly spend limit with alerts.

**Check yourself.**
1. Why can't the browser upload to S3 without a pass, while the Lambda can?
2. IAM allowed `StartTranscriptionJob`, yet it was denied. Why?

---

## Module 11: Testing and debugging

**The tests (integration tests against the real deployed system).**

`./scripts/test_checkpoint1.sh <API_URL>`
| # | Test | Expected |
|---|---|---|
| 1 | POST /recipes | ID + pass |
| 2 | GET status before upload | `UPLOADING` |
| 3 | Upload with the pass | 204 |
| 4 | `.mov` type | 400 |
| 5 | Junk ID | 400 |
| 6 | Unknown ID | 404 |
| 7 | Upload without a pass | 403 |

`./scripts/test_checkpoint2.sh <API_URL> <BUCKET> samples/nani_suji_halwa.m4a`
→ upload a real clip → status `TRANSCRIBING` → job `COMPLETED` → print the transcript and the first words with timestamps.

**How we debugged the real bugs.**
| Symptom | How we found the cause | Cause | Fix |
|---|---|---|---|
| 500 Internal Server Error | Lambda logs in CloudWatch | `//` comment (JavaScript) in Python | Use `#` |
| Upload got 307 | Test 3 status code | S3 global address redirects for new regional buckets | Regional S3 endpoint |
| Status `FAILED` | Error saved in the slip + Lambda logs | SCP denied Transcribe on the free plan | Upgrade the account |

**Your debugging toolkit.**
```bash
# Logs of a Lambda (replace the logical ID)
FN=$(aws cloudformation describe-stack-resource --stack-name andaaz-se \
      --logical-resource-id StartTranscriptionFunction \
      --query StackResourceDetail.PhysicalResourceId --output text)
aws logs tail /aws/lambda/$FN --since 15m

# The slip
curl -s https://nsbjzr7cr0.execute-api.ap-southeast-2.amazonaws.com/recipes/<r_id>
```

**Check yourself.**
1. A deploy succeeds but the API returns 500. Where do you look first?
2. Why couldn't a plain "does the Python compile" check have found the 307 bug?

---

## Part 3: Explaining it in an interview (90 seconds)

> "Andaaz Se turns a grandmother's spoken Hinglish recipe into a step-by-step recipe. The backend is serverless on AWS, defined with SAM.
>
> The browser calls an API Gateway HTTP API. A Lambda creates a job record in DynamoDB and returns a presigned S3 POST, so the video uploads straight to a private S3 bucket. That avoids Lambda's 6 MB payload limit, and S3 enforces the size and type.
>
> Processing is asynchronous and event-driven. S3 emits an Object Created event to EventBridge; a rule filtered on the `uploads/` prefix invokes a Lambda that starts an Amazon Transcribe job in Hindi, using the recipe ID as the job name so duplicate events are harmless. Transcribe writes word-level timestamps back to S3. The browser polls a status endpoint backed by DynamoDB, and conditional updates stop the status from ever moving backwards.
>
> Each Lambda has a least-privilege IAM role. While building it I debugged a free-plan SCP that denied Transcribe despite an IAM allow, and an S3 307 redirect on presigned POSTs, which I fixed with the regional endpoint."

## What's next: checkpoint 3
Transcribe also emits an event when a job finishes. A second EventBridge rule will invoke a `build_recipe` Lambda that reads `transcripts/r_ID.json`, runs a Strands agent on Bedrock to turn it into a structured recipe (amounts, steps, timestamps, certainty), and saves it to the slip as `DONE`. Waiting on: Bedrock model authorization for the account.
