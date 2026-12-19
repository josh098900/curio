#!/usr/bin/env bash
# Checks a project's Data API exposes public only (OWASP A02). Asked for the private schema,
# PostgREST refuses with PGRST106 and lists the schemas it does expose, which must be public
# alone. Prints the status code rather than the body, because the logs are public.
set -euo pipefail
: "${URL:?}" "${KEY:?}"

body=$(mktemp)
status=$(curl -sS --max-time 20 -o "$body" -w '%{http_code}' -X POST "$URL/rest/v1/rpc/health" \
  -H "apikey: $KEY" -H "Content-Type: application/json" -H "Content-Profile: private" -d '{}')
exposed=$(jq -r 'select(.code == "PGRST106") | .hint' "$body" 2> /dev/null || true)
if [ "$exposed" = "Only the following schemas are exposed: public" ]; then
  echo "$PROJECT exposes public only."
elif [ -n "$exposed" ]; then
  echo "::error::$PROJECT's Data API exposes more than public: ${exposed#Only the following schemas are exposed: }."
  exit 1
else
  echo "::error::$PROJECT's exposed-schema check didn't get the expected refusal (HTTP $status)."
  exit 1
fi
