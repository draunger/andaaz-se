"""GET /recipes/{recipeId}

The frontend polls this every few seconds.
Response 200: {"recipeId", "status", "recipe"?, "error"?, "videoUrl"?}
"""

import json
import os
import re
from decimal import Decimal

import boto3
from botocore.config import Config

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
PLAYBACK_URL_TTL_SECONDS = 3600  # long enough to cook along with the video

# Must match the IDs create_upload makes: "r_" + 32 hex characters.
RECIPE_ID_PATTERN = re.compile(r"^r_[0-9a-f]{32}$")


def _json_default(value):
    # DynamoDB returns every number as Decimal (exact, no float rounding).
    # json.dumps can't serialise Decimal, so convert it on the way out.
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError(f"Not JSON serialisable: {type(value).__name__}")


def _response(status, body):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, default=_json_default),
    }


def handler(event, context):
    recipe_id = (event.get("pathParameters") or {}).get("recipeId", "")
    if not RECIPE_ID_PATTERN.match(recipe_id):
        return _response(400, {"error": "Invalid recipeId"})

    item = table.get_item(Key={"recipeId": recipe_id}).get("Item")
    if item is None:
        return _response(404, {"error": "Recipe not found"})

    result = {
        "recipeId": recipe_id,
        "status": item["status"],
        "contentType": item.get("contentType"),   # audio/* or video/*: picks the player
    }
    for field in ("recipe", "error", "transcript", "durationSec"):   # present once they exist
        if field in item:
            result[field] = item[field]

    # Once the video is in S3, give the browser a short-lived link to play it
    # (the bucket is private, so a normal URL would be refused).
    if item["status"] != "UPLOADING":
        result["videoUrl"] = s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": BUCKET, "Key": item["videoKey"]},
            ExpiresIn=PLAYBACK_URL_TTL_SECONDS,
        )

    return _response(200, result)
