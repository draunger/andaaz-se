#!/usr/bin/env bash
# Build the site and publish it to AWS Amplify Hosting (manual zip deploy).
# Usage (from frontend/):  ./deploy.sh
set -euo pipefail

APP_ID="${AMPLIFY_APP_ID:-d3pn2q0030pivq}"
BRANCH=main
REGION=ap-southeast-2
ZIP="$(mktemp -d)/site.zip"

npm run build
(cd dist && zip -qr "$ZIP" .)

# 1. Ask Amplify for an upload slot, 2. upload the zip, 3. tell it to go live.
read -r JOB URL < <(aws amplify create-deployment --app-id "$APP_ID" --branch-name "$BRANCH" \
  --region "$REGION" --query '[jobId,zipUploadUrl]' --output text)
curl -sf -X PUT -H "Content-Type: application/zip" --data-binary @"$ZIP" "$URL"
aws amplify start-deployment --app-id "$APP_ID" --branch-name "$BRANCH" --job-id "$JOB" --region "$REGION" >/dev/null

echo -n "Deploying job $JOB"
while :; do
  S=$(aws amplify get-job --app-id "$APP_ID" --branch-name "$BRANCH" --job-id "$JOB" \
      --region "$REGION" --query job.summary.status --output text)
  [[ "$S" == SUCCEED || "$S" == FAILED ]] && break
  echo -n "."; sleep 3
done
echo " $S"
echo "Live at https://$BRANCH.$APP_ID.amplifyapp.com"
