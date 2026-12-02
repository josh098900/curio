#!/usr/bin/env bash
# Asks production's web app whether it answers, through /api/health, which says only whether the
# database does. The daily health check (health.yml) and each production deploy (deploy.yml) run
# it. Prints the status code, never the body. Needs SITE, the PRODUCTION_SITE_URL variable.
set -eo pipefail

if [ -z "$SITE" ]; then
  echo "::error::Set the PRODUCTION_SITE_URL repository variable."
  exit 1
fi
body=$(mktemp)
status=$(curl -sS --max-time 20 -o "$body" -w '%{http_code}' "$SITE/api/health")
if [ "$status" != "200" ] || [ "$(cat "$body")" != '{"status":"ok"}' ]; then
  echo "::error::Production's web app didn't answer (HTTP $status)."
  exit 1
fi
echo "Production's web app answered."
