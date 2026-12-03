#!/usr/bin/env bash
# Turns a checkout into the plain-files build for Cloudflare: removes the parts
# that need a server (the Studio, its APIs, the WordPress catch-all, which
# Cloudflare's redirect rule already handles). Only ever run on a CI copy.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf src/app/studio src/app/api/studio src/app/api/cron src/app/api/revalidate \
       src/app/api/posts src/app/api/media src/app/api/share \
       'src/app/[...legacy]' src/app/demo-media src/proxy.ts
echo "Server-only routes removed for the static build."
# A static build can't have a page type with no pages: until the first article
# is published, leave the article pages out.
if ! ls content/articles/*.json >/dev/null 2>&1; then
  rm -rf 'src/app/news'
  echo "No articles yet: article pages left out of this build."
fi
