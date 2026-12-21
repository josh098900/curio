#!/usr/bin/env bash
# Serves the Edge Functions on CI's local stack, in the background for the rest of the job, with
# supabase/config.toml's settings and the simulated provider. The runtime `supabase start` brings up
# answers a call without a JWT but fails every request that reaches the database, so it isn't enough.
#
# Sentry starts as it does on the hosted projects, with a DSN nothing listens on, so the SDK's
# start-up runs in an edge runtime: the image the pinned CLI runs, which can lag the hosted one, so a
# CLI bump is a runtime change too. The deploy checks each function starts on the hosted runtime
# itself.
set -euo pipefail

log="$RUNNER_TEMP/functions.log"
echo "SENTRY_DSN=https://public@127.0.0.1/1" > "$RUNNER_TEMP/functions-settings"
nohup pnpm supabase functions serve --env-file "$RUNNER_TEMP/functions-settings" > "$log" 2>&1 &
serve=$!

# The stack's own runtime already answers, so wait for serve's own line, not a 401.
for _ in $(seq 60); do
  if grep -q 'Serving functions' "$log"; then exit 0; fi
  if ! kill -0 "$serve" 2> /dev/null; then break; fi
  sleep 2
done
echo "::error::The Edge Functions weren't served."
exit 1
