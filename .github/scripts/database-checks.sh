#!/usr/bin/env bash
# Runs database-checks.sql on a hosted database after its migrations, and fails with the name
# of each check that didn't pass.
set -euo pipefail

failed=$(psql "$DATABASE_URL" -X -q -t -A -v ON_ERROR_STOP=1 -f "$(dirname "$0")/database-checks.sql")
if [ -n "$failed" ]; then
  while IFS= read -r check; do
    echo "::error::$check"
  done <<< "$failed"
  exit 1
fi
echo "The database checks passed."
