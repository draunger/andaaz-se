#!/usr/bin/env bash
# End-to-end test of checkpoint 2: upload a real clip -> status TRANSCRIBING
# -> Transcribe job COMPLETED -> transcript JSON in S3.
# Usage: ./scripts/test_checkpoint2.sh <API_URL> <BUCKET_NAME> <audio-or-video file>
set -euo pipefail

API="${1:?Usage: $0 <API_URL> <BUCKET_NAME> <file>}"
BUCKET="${2:?Usage: $0 <API_URL> <BUCKET_NAME> <file>}"
FILE="${3:?Usage: $0 <API_URL> <BUCKET_NAME> <file>}"

# Pick the content type from the file extension (must be one create_upload allows).
case "${FILE##*.}" in
  mp4) TYPE=video/mp4 ;;  webm) TYPE=video/webm ;;  m4a) TYPE=audio/mp4 ;;
  mp3) TYPE=audio/mpeg ;; wav) TYPE=audio/wav ;;    ogg) TYPE=audio/ogg ;;
  flac) TYPE=audio/flac ;; *) echo "Unsupported file type: $FILE"; exit 1 ;;
esac

json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

echo "== 1. POST /recipes"
RESP=$(curl -s -X POST "$API/recipes" -H "Content-Type: application/json" \
  -d "{\"fileName\":\"$(basename "$FILE")\",\"contentType\":\"$TYPE\"}")
ID=$(echo "$RESP" | json 'd["recipeId"]')
echo "   recipeId: $ID"

echo "== 2. Upload $(basename "$FILE") to S3"
FORM=()
while IFS=$'\t' read -r k v; do FORM+=(--form-string "$k=$v"); done < <(
  echo "$RESP" | python3 -c "import json,sys; [print(f'{k}\t{v}') for k,v in json.load(sys.stdin)['upload']['fields'].items()]")
UPLOAD_URL=$(echo "$RESP" | json 'd["upload"]["url"]')
echo "   S3 replied HTTP $(curl -s -o /dev/null -w '%{http_code}' "${FORM[@]}" -F "file=@$FILE" "$UPLOAD_URL")"

echo "== 3. Wait for status TRANSCRIBING (S3 -> EventBridge -> Lambda)"
for i in $(seq 1 20); do
  STATUS=$(curl -s "$API/recipes/$ID" | json 'd["status"]')
  echo "   [$((i*3))s] status: $STATUS"
  [[ "$STATUS" != "UPLOADING" ]] && break
  sleep 3
done
if [[ "$STATUS" == "FAILED" ]]; then
  echo "   Pipeline failed: $(curl -s "$API/recipes/$ID" | json 'd.get("error")')"
  exit 1
fi

echo "== 4. Wait for the Transcribe job to finish"
for i in $(seq 1 60); do
  JOB=$(aws transcribe get-transcription-job --transcription-job-name "$ID" \
        --query TranscriptionJob.TranscriptionJobStatus --output text 2>/dev/null || echo "NOT_FOUND")
  echo "   [$((i*5))s] job: $JOB"
  [[ "$JOB" == "COMPLETED" || "$JOB" == "FAILED" ]] && break
  sleep 5
done
if [[ "$JOB" == "FAILED" ]]; then
  aws transcribe get-transcription-job --transcription-job-name "$ID" \
    --query TranscriptionJob.FailureReason --output text
  exit 1
fi

echo "== 5. Transcript from s3://$BUCKET/transcripts/$ID.json"
aws s3 cp "s3://$BUCKET/transcripts/$ID.json" - | python3 -c '
import json, sys
r = json.load(sys.stdin)["results"]
print("   TEXT:", r["transcripts"][0]["transcript"])
print("   FIRST WORDS (start-end s, confidence):")
for it in [i for i in r["items"] if i["type"] == "pronunciation"][:12]:
    a = it["alternatives"][0]
    start, end = float(it["start_time"]), float(it["end_time"])
    print("     %5.2f-%5.2f  %s  %s" % (start, end, a["confidence"], a["content"]))
'
