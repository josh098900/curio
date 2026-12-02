#!/usr/bin/env bash
# Deploys SHA to production through Vercel's REST API and waits until it's ready (deploy.yml).
# Vercel builds the exact commit CI tested from GitHub, as it does previews, so no CLI and its
# dependencies run here; the token is the only credential. Only Vercel's error code is ever
# printed, never a full response.
#
# Needs SHA, VERCEL_TOKEN, VERCEL_PROJECT_ID, VERCEL_TEAM_ID and REPO_ID.
set -eo pipefail

api="https://api.vercel.com/v13/deployments"
query="teamId=$VERCEL_TEAM_ID"
body=$(jq -n --arg project "$VERCEL_PROJECT_ID" --argjson repoId "$REPO_ID" --arg sha "$SHA" \
  '{name: $project, project: $project, target: "production",
    gitSource: {type: "github", repoId: $repoId, ref: "main", sha: $sha}}')
if ! created=$(curl -sS --fail-with-body --max-time 30 \
    -X POST "$api?$query&forceNew=1&skipAutoDetectionConfirmation=1" \
    -H "Authorization: Bearer $VERCEL_TOKEN" -H "Content-Type: application/json" -d "$body"); then
  echo "::error::Vercel refused the deployment ($(jq -r '.error.code // "no code"' <<< "$created" 2> /dev/null))."
  exit 1
fi
id=$(jq -r '.id' <<< "$created")
if [[ "$id" != dpl_* ]]; then
  echo "::error::Vercel didn't return a deployment id."
  exit 1
fi
echo "Vercel is building deployment $id from $SHA."
for _ in $(seq 60); do
  deployment=$(curl -sS --fail-with-body --max-time 30 "$api/$id?$query" \
    -H "Authorization: Bearer $VERCEL_TOKEN")
  state=$(jq -r '.readyState' <<< "$deployment")
  case "$state" in
    READY)
      if jq -e --arg sha "$SHA" \
          '.target == "production" and ((.meta.githubCommitSha // .gitSource.sha) == $sha)' \
          <<< "$deployment" > /dev/null; then
        echo "Production is deployed from $SHA."
        exit 0
      fi
      echo "::error::Vercel's deployment isn't a production build of $SHA."
      exit 1
      ;;
    ERROR | CANCELED)
      echo "::error::The deployment ended as $state."
      exit 1
      ;;
  esac
  sleep 10
done
echo "::error::The deployment didn't finish within 10 minutes."
exit 1
