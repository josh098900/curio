#!/usr/bin/env bash
# Deploys every Edge Function to one hosted project, tags its Sentry reports with the commit, and
# checks the deploy left the project's verification settings alone.
set -euo pipefail
: "${SUPABASE_ACCESS_TOKEN:?Add the Supabase access token to this GitHub environment.}"

# The project's ref is the first label of its address.
ref=${URL#https://}
ref=${ref%%.*}
if ! [[ $ref =~ ^[a-z]{20}$ ]]; then
  echo "::error::Couldn't read the project's ref from its URL."
  exit 1
fi

# Docker bundles the functions on the runner, so deno.lock pins every dependency. Without Docker
# the CLI bundles through Supabase's API, which ignores the lockfile, so its warning fails the step.
# The slim image is the one the CLI pins by digest; the default is pulled by a tag that can move.
docker info > /dev/null
log=$(mktemp)
SUPABASE_USE_SLIM_IMAGES=1 pnpm supabase functions deploy --remote="$ref" 2>&1 | tee "$log"
if grep -q "Docker is not running" "$log"; then
  echo "::error::The functions were bundled without Docker, so deno.lock wasn't used."
  exit 1
fi

# Supabase's Management API, with the token read from stdin so it never appears in a process list.
# Not the CLI's secrets command: it also uploads config.toml's local-only settings.
secrets_api() {
  printf 'Authorization: Bearer %s\n' "$SUPABASE_ACCESS_TOKEN" |
    curl -sS --fail --max-time 30 -H @- "$@" "https://api.supabase.com/v1/projects/$ref/secrets"
}

# After the deploy, so a failed one leaves the running code's release tag in place.
secrets_api -o /dev/null -X POST -H "Content-Type: application/json" \
  --data "$(jq -cn --arg sha "$SHA" '[{name: "SENTRY_RELEASE", value: $sha}]')"

# The API lists each secret's SHA-256 digest, never its value. Nothing from it is printed.
digest() { printf '%s' "$1" | sha256sum | cut -d' ' -f1; }
secrets=$(secrets_api)
if ! jq -e --arg stripe "$(digest stripe)" --arg local "$(digest whsec_local_simulated)" '
  any(.[]; .name == "VERIFICATION_PROVIDER" and .value == $stripe)
  and any(.[]; .name == "STRIPE_WEBHOOK_SECRET" and .value != $local)' <<< "$secrets" > /dev/null; then
  echo "::error::VERIFICATION_PROVIDER must be stripe, and STRIPE_WEBHOOK_SECRET set and not the local stack's."
  exit 1
fi

# Each function starts on the hosted runtime: it answers its own refusal, not the runtime's 500.
# A few tries, as a new deployment can take a moment to serve.
answers() {
  local status
  for _ in 1 2 3 4 5 6; do
    # A failed connection prints 000 and is retried, rather than ending the script.
    status=$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' -X POST \
      "${URL%/}/functions/v1/$1" -H "Content-Type: application/json" -d '{}' || true)
    [ "$status" = "$2" ] && return 0
    sleep 5
  done
  echo "::error::$1 answered HTTP $status, not $2, so it may not start on the hosted runtime."
  exit 1
}
answers verification/start 401
answers stripe-webhook 400
echo "Deployed; the functions start, and the verification settings are the project's own."
