#!/usr/bin/env bash
# End-to-end test of checkpoint 1 against the deployed API.
# Usage: ./scripts/test_checkpoint1.sh <API_URL> [path/to/video.mp4]
set -euo pipefail

API="${1:?Usage: $0 <API_URL> [video.mp4]}"
VIDEO="${2:-}"

# No real video given? Make a tiny fake one (S3 doesn't check the contents).
if [[ -z "$VIDEO" ]]; then
  VIDEO="$(mktemp -t fake-video).mp4"
  head -c 2048 /dev/urandom > "$VIDEO"
fi

json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

echo "== 1. POST /recipes (ask for an ID + upload pass)"
RESP=$(curl -s -X POST "$API/recipes" \
  -H "Content-Type: application/json" \
  -d '{"fileName":"halwa.mp4","contentType":"video/mp4"}')
RECIPE_ID=$(echo "$RESP" | json 'd["recipeId"]')
UPLOAD_URL=$(echo "$RESP" | json 'd["upload"]["url"]')
echo "   recipeId: $RECIPE_ID"

echo "== 2. GET /recipes/$RECIPE_ID (before upload)"
curl -s "$API/recipes/$RECIPE_ID"; echo

echo "== 3. Upload the video straight to S3 with the pass"
FORM_ARGS=()
while IFS=$'\t' read -r k v; do
  FORM_ARGS+=(--form-string "$k=$v")
done < <(echo "$RESP" | python3 -c "import json,sys; [print(f'{k}\t{v}') for k,v in json.load(sys.stdin)['upload']['fields'].items()]")
CODE=$(curl -s -o /dev/null -w "%{http_code}" "${FORM_ARGS[@]}" -F "file=@$VIDEO" "$UPLOAD_URL")
echo "   S3 replied HTTP $CODE (204 = success)"

echo "== 4. Error cases"
echo -n "   wrong file type (.mov) -> "
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/recipes" \
  -H "Content-Type: application/json" -d '{"fileName":"a.mov","contentType":"video/quicktime"}'
echo -n "   junk id                -> "
curl -s -o /dev/null -w "%{http_code}\n" "$API/recipes/hello"
echo -n "   unknown id             -> "
curl -s -o /dev/null -w "%{http_code}\n" "$API/recipes/r_00000000000000000000000000000000"
echo -n "   upload without a pass  -> "
curl -s -o /dev/null -w "%{http_code}\n" -F "key=uploads/hack.mp4" -F "file=@$VIDEO" "$UPLOAD_URL"
