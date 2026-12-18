#!/usr/bin/env bash
# End-to-end test of checkpoint 3, using ONLY the public API (like the website will):
# upload a clip -> UPLOADING -> TRANSCRIBING -> THINKING -> DONE, then print the recipe.
# Usage: ./scripts/test_checkpoint3.sh <API_URL> <audio-or-video file>
set -euo pipefail

API="${1:?Usage: $0 <API_URL> <file>}"
FILE="${2:?Usage: $0 <API_URL> <file>}"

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

echo "== 3. Poll GET /recipes/$ID until DONE or FAILED (up to 5 min)"
START=$SECONDS
LAST=""
while (( SECONDS - START < 300 )); do
  STATUS=$(curl -s "$API/recipes/$ID" | json 'd["status"]')
  [[ "$STATUS" != "$LAST" ]] && echo "   [$((SECONDS - START))s] $STATUS" && LAST="$STATUS"
  [[ "$STATUS" == "DONE" || "$STATUS" == "FAILED" ]] && break
  sleep 3
done

echo "== 4. Result"
curl -s "$API/recipes/$ID" | python3 -c '
import json, sys
d = json.load(sys.stdin)
if d["status"] != "DONE":
    print("   status:", d["status"], "| error:", d.get("error")); sys.exit(1)
r = d["recipe"]
mark = {"clear": "✅", "estimated": "🟡", "watch": "🔴"}
t = lambda s: "" if s is None else " @%d:%04.1f" % divmod(float(s), 60)
print("\n  ", r["title"], "|", r.get("title_local") or "", "\n  ", r["summary"])
print("\n   INGREDIENTS")
for i in r["ingredients"]:
    print("    %s %s: %s   (Nani: \"%s\")%s" % (mark[i["certainty"]], i["name"], i["amount"], i["nani_said"], t(i.get("timestamp_sec"))))
print("\n   STEPS")
for s in r["steps"]:
    print("    %s %d. %s%s" % (mark[s["certainty"]], s["number"], s["instruction"], t(s.get("timestamp_sec"))))
    if s.get("done_when"):  print("         done when:", s["done_when"])
    if s.get("watch_hint"): print("         watch:", s["watch_hint"])
for k in ("nani_tips", "questions_for_nani"):
    if r.get(k): print("\n  ", k.upper(), *["\n    - " + x for x in r[k]])
'
