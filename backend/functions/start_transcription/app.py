"""Checkpoint 2: the "manager".

Woken by EventBridge when a new file lands in s3://<bucket>/uploads/.
It gives Amazon Transcribe a work order and updates the tracking slip.
It does NOT wait for the transcript (that takes minutes); Transcribe
works on its own and writes transcripts/<recipeId>.json when finished.
"""

import os
import re

import boto3
from botocore.exceptions import ClientError

transcribe = boto3.client("transcribe")
table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])

BUCKET = os.environ["BUCKET_NAME"]
LANGUAGE = os.environ.get("TRANSCRIBE_LANGUAGE", "hi-IN")

# Only files that create_upload named: uploads/r_<32 hex>.<ext>
KEY_PATTERN = re.compile(r"^uploads/(r_[0-9a-f]{32})\.(mp4|webm|m4a|mp3|wav|ogg|flac)$")


def handler(event, context):
    # 1. READ THE ANNOUNCEMENT. EventBridge puts S3's details under "detail".
    key = event["detail"]["object"]["key"]          # e.g. uploads/r_ab12....mp4

    # 2. CHECK THE NAME. Ignore anything we didn't create.
    match = KEY_PATTERN.match(key)
    if not match:
        print(f"Ignoring unexpected file: {key}")
        return
    recipe_id, media_format = match.group(1), match.group(2)

    # 3. WORK ORDER FOR THE TYPIST.
    try:
        transcribe.start_transcription_job(
            TranscriptionJobName=recipe_id,           # same ID everywhere
            Media={"MediaFileUri": f"s3://{BUCKET}/{key}"},
            MediaFormat=media_format,
            LanguageCode=LANGUAGE,
            OutputBucketName=BUCKET,                  # put the result back in
            OutputKey=f"transcripts/{recipe_id}.json",  # our own bucket
        )
        print(f"Started Transcribe job {recipe_id} for {key}")
    except ClientError as err:
        code = err.response["Error"]["Code"]
        if code == "ConflictException":
            # A job with this name already exists: this event was delivered
            # twice. The work is already happening, so it's safe to continue.
            print(f"Job {recipe_id} already exists (duplicate event)")
        else:
            # A real failure (bad file, permissions...). Tell the user, then
            # re-raise so Lambda records the error and retries.
            _set_status(recipe_id, "FAILED", error=f"Could not start transcription ({code})")
            raise

    # 4. UPDATE THE REGISTER: UPLOADING -> TRANSCRIBING.
    _set_status(recipe_id, "TRANSCRIBING", only_if="UPLOADING")


def _set_status(recipe_id, status, error=None, only_if=None):
    """Update the tracking slip. `only_if` = change it only from that status,
    so a late/duplicate event can never move a recipe backwards."""
    update = "SET #s = :new"
    values = {":new": status}
    if error:
        update += ", #e = :err"
        values[":err"] = error
    kwargs = {
        "Key": {"recipeId": recipe_id},
        "UpdateExpression": update,
        "ExpressionAttributeNames": {"#s": "status", **({"#e": "error"} if error else {})},
        "ExpressionAttributeValues": values,
    }
    if only_if:
        kwargs["ConditionExpression"] = "#s = :old"
        values[":old"] = only_if
    try:
        table.update_item(**kwargs)
    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            print(f"{recipe_id}: status was not {only_if}, left unchanged")
        else:
            raise
