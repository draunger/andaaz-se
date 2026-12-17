"""POST /recipes
this file creates 
Creates a new recipe record and returns a presigned S3 POST form so the
browser can upload Nani's video directly to S3 (never through Lambda).

Request body:  {"fileName": "halwa.mp4", "contentType": "video/mp4"}
Response 201:  {"recipeId": "...", "upload": {"url": "...", "fields": {...}}}
"""

import json
import os
import uuid
from datetime import datetime, timezone

import boto3
from botocore.config import Config

# Created once per Lambda environment (outside the handler) and reused by
# every warm invocation -> faster calls after the first (cold) one.
# Use S3's *regional* address (bucket.s3.<region>.amazonaws.com). The global
# address redirects (HTTP 307) for new buckets outside us-east-1, and a
# browser form upload does not follow that redirect.
REGION = os.environ["AWS_REGION"]  # set automatically by Lambda
s3 = boto3.client(
    "s3",
    region_name=REGION,
    endpoint_url=f"https://s3.{REGION}.amazonaws.com",
    config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
)
table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])

BUCKET = os.environ["BUCKET_NAME"]
MAX_BYTES = int(os.environ.get("MAX_UPLOAD_MB", "200")) * 1024 * 1024
UPLOAD_URL_TTL_SECONDS = 300  # the upload form is valid for 5 minutes

# Only formats Amazon Transcribe can read. Content type -> file extension.
# (iPhone .mov is NOT supported by Transcribe; the frontend will convert
# or ask for mp4. Rejecting it here gives a clear error instead of a
# confusing failure two steps later.)
ALLOWED_TYPES = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "audio/mp4": "m4a",
    "audio/x-m4a": "m4a",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/ogg": "ogg",
    "audio/flac": "flac",
}


def _response(status, body):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body),
    }

# aws basically run this function when the post/recipe arrives
def handler(event, context):
    # 1. Parse and validate input. Never trust the client.
    try:
        body = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return _response(400, {"error": "Body must be JSON"})

    content_type = body.get("contentType", "")
    ext = ALLOWED_TYPES.get(content_type)
    if ext is None:
        return _response(400, {
            "error": f"Unsupported file type '{content_type}'",
            "allowed": sorted(ALLOWED_TYPES),
        })

    # 2. Our own ID and S3 key. We ignore the user's file name for the key:
    #    no path tricks ("../"), no collisions, and the ID doubles as the
    #    Transcribe job name later (which makes retries idempotent).
    recipe_id = f"r_{uuid.uuid4().hex}"
    video_key = f"uploads/{recipe_id}.{ext}"

    # 3. Record that a recipe exists, so the frontend can start polling.
    table.put_item(Item={
        "recipeId": recipe_id,
        "status": "UPLOADING",
        "videoKey": video_key,
        "contentType": content_type,
        "originalFileName": str(body.get("fileName", ""))[:200],
        "createdAt": datetime.now(timezone.utc).isoformat(),
    })

    # 4. Presigned POST (not PUT) because POST lets S3 itself enforce
    #    a maximum file size and the exact content type.
    upload = s3.generate_presigned_post(
        Bucket=BUCKET,
        Key=video_key,
        Fields={"Content-Type": content_type},
        Conditions=[
            {"Content-Type": content_type},
            ["content-length-range", 1, MAX_BYTES],
        ],
        ExpiresIn=UPLOAD_URL_TTL_SECONDS,
    )

    return _response(201, {"recipeId": recipe_id, "upload": upload})
