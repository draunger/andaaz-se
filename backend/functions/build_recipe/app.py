"""Checkpoint 3: the "chef".

Woken by EventBridge when an Amazon Transcribe job finishes (COMPLETED or
FAILED). The job name IS the recipeId (we chose that in checkpoint 2), so
we know which tracking slip to update.

Flow:  Transcribe done -> EventBridge rule -> this Lambda
         1. claim the job:      status -> THINKING
         2. read the transcript from s3://<bucket>/transcripts/<id>.json
         3. Strands agent + Claude -> structured Recipe
         4. save it:            status -> DONE   (or FAILED + friendly error)
"""
import json
import os
import re
import time
import traceback
from decimal import Decimal

import boto3
from botocore.exceptions import ClientError

from agent import build_recipe
from transcript import Transcript

s3 = boto3.client("s3")
transcribe = boto3.client("transcribe")
table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])
BUCKET = os.environ["BUCKET_NAME"]

RECIPE_ID = re.compile(r"^r_[0-9a-f]{32}$")
IN_PROGRESS = ["UPLOADING", "TRANSCRIBING", "THINKING"]   # anything but DONE / FAILED


def handler(event, context):
    # 1. READ THE ANNOUNCEMENT from Transcribe (via EventBridge).
    detail = event["detail"]
    recipe_id = detail["TranscriptionJobName"]
    job_status = detail["TranscriptionJobStatus"]
    if not RECIPE_ID.match(recipe_id):
        print(f"Ignoring job we didn't create: {recipe_id}")
        return

    # 2. TRANSCRIBE FAILED? Record why, and stop.
    if job_status == "FAILED":
        job = transcribe.get_transcription_job(TranscriptionJobName=recipe_id)["TranscriptionJob"]
        reason = job.get("FailureReason", "unknown reason")
        print(f"{recipe_id}: transcription failed: {reason}")
        _update(recipe_id, {"status": "FAILED", "error": "We couldn't hear the recording clearly. "
                            "Try a clip with less background noise."}, only_if=IN_PROGRESS)
        return

    # 3. CLAIM THE JOB. If this fails, another run already finished it
    #    (duplicate event), so we stop and don't pay for the AI twice.
    if not _update(recipe_id, {"status": "THINKING"}, only_if=IN_PROGRESS):
        return

    # 4. READ THE TRANSCRIPT that Transcribe wrote into our bucket.
    obj = s3.get_object(Bucket=BUCKET, Key=f"transcripts/{recipe_id}.json")
    transcript = Transcript.from_transcribe_json(json.loads(obj["Body"].read()))
    if transcript.is_empty:
        _update(recipe_id, {"status": "FAILED", "error": "We couldn't hear any speech in this recording."})
        return

    # 5. ASK THE AGENT. Any failure becomes a friendly FAILED, never a silent crash.
    started = time.time()
    try:
        recipe = build_recipe(transcript)
    except Exception:
        traceback.print_exc()                       # full details go to CloudWatch Logs
        _update(recipe_id, {"status": "FAILED", "error": "Our kitchen helper couldn't write this "
                            "recipe. Please try again."})
        return
    print(f"{recipe_id}: recipe built in {time.time() - started:.1f}s "
          f"({len(recipe.ingredients)} ingredients, {len(recipe.steps)} steps)")

    # 6. SAVE. DynamoDB rejects Python floats, so numbers become Decimal.
    _update(recipe_id, {
        "status": "DONE",
        "recipe": json.loads(recipe.model_dump_json(), parse_float=Decimal),
        "transcript": transcript.as_timestamped_text(),
        "durationSec": Decimal(str(round(transcript.duration, 1))),
        "modelId": os.environ.get("MODEL_ID", ""),
    })


def _update(recipe_id: str, fields: dict, only_if: list[str] | None = None) -> bool:
    """Set fields on the tracking slip. With `only_if`, change it only while the
    status is one of those values. Returns False if that condition stopped us."""
    names = {f"#f{i}": k for i, k in enumerate(fields)}
    values = {f":v{i}": v for i, v in enumerate(fields.values())}
    kwargs = {
        "Key": {"recipeId": recipe_id},
        "UpdateExpression": "SET " + ", ".join(f"#f{i} = :v{i}" for i in range(len(fields))),
        "ExpressionAttributeNames": names,
        "ExpressionAttributeValues": values,
    }
    if only_if:
        names["#status"] = "status"
        allowed = []
        for i, s in enumerate(only_if):
            values[f":ok{i}"] = s
            allowed.append(f":ok{i}")
        kwargs["ConditionExpression"] = f"#status IN ({', '.join(allowed)})"
    try:
        table.update_item(**kwargs)
        return True
    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            print(f"{recipe_id}: already finished, skipping (duplicate event)")
            return False
        raise
