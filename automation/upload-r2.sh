#!/usr/bin/env bash
# Uploads a folder to the talkglitz-photos R2 bucket (img.talkglitz.media/<prefix>/…).
#   automation/upload-r2.sh <folder> <prefix> <content-type> [attachment]
# Needs CLOUDFLARE_API_TOKEN (R2 S3 key = token id, secret = sha256 of the token).
set -euo pipefail
dir=$1 prefix=$2 type=$3 attach=${4:-}
ls "$dir"/* >/dev/null 2>&1 || { echo "Nothing in $dir"; exit 0; }
account=c3820430abd1f0e741b40b2117dd42f4
api=https://api.cloudflare.com/client/v4
id=$(curl -fsS "$api/user/tokens/verify" -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" | jq -r '.result.id // empty' || true)
[ -n "$id" ] || id=$(curl -fsS "$api/accounts/$account/tokens/verify" -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" | jq -r '.result.id // empty')
secret=$(printf %s "$CLOUDFLARE_API_TOKEN" | sha256sum | cut -d' ' -f1); echo "::add-mask::$secret"
extra=()
[ -n "$attach" ] && extra=(--content-disposition attachment)
AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required \
AWS_ACCESS_KEY_ID=$id AWS_SECRET_ACCESS_KEY=$secret aws s3 cp "$dir" "s3://talkglitz-photos/$prefix" --recursive \
  --endpoint-url "https://$account.r2.cloudflarestorage.com" --only-show-errors \
  --content-type "$type" --cache-control 'public, max-age=31536000, immutable' "${extra[@]}"
echo "Uploaded $(ls "$dir" | wc -l) file(s) to $prefix/"
