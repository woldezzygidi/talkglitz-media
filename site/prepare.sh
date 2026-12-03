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
