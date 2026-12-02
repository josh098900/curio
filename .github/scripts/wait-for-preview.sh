#!/usr/bin/env bash
# Waits for Vercel's preview of SHA and writes its address to GITHUB_OUTPUT as `url` (preview.yml).
# Vercel reports each preview through GitHub's deployments API while its deployment_status events
# are on (Project Settings → Git). Only vercel[bot]'s deployments and statuses count, and only at
# this project's own addresses, <project>-<id>-<team>.vercel.app, since the checks send that
# address Vercel's bypass secret. Needs GH_TOKEN with deployments: read.
set -eo pipefail

for _ in $(seq 60); do
  id=$(gh api "repos/$GITHUB_REPOSITORY/deployments?sha=$SHA" --jq \
    '[.[] | select(.creator.login == "vercel[bot]" and (.environment | startswith("Preview")))][0].id // empty')
  if [ -n "$id" ]; then
    # Newest first. A later deployment can mark a ready one inactive, so a success counts.
    status=$(gh api "repos/$GITHUB_REPOSITORY/deployments/$id/statuses" --jq \
      'map(select(.creator.login == "vercel[bot]"))
        | (map(select(.state == "success"))[0] // .[0] // {})
        | "\(.state // "pending") \(.environment_url // "")"')
    state=${status%% *}
    url=${status#* }
    case "$state" in
      success)
        if [[ ! "$url" =~ ^https://curio-[a-z0-9-]+-josh098900s-projects\.vercel\.app$ ]]; then
          echo "::error::Vercel's preview of $SHA isn't at one of this project's addresses."
          exit 1
        fi
        echo "Vercel's preview of $SHA is at $url."
        echo "url=$url" >> "$GITHUB_OUTPUT"
        exit 0
        ;;
      failure | error)
        echo "::error::Vercel couldn't deploy the preview of $SHA."
        exit 1
        ;;
    esac
  fi
  sleep 15
done
echo "::error::No Vercel preview of $SHA was ready within 15 minutes. Check that Vercel's deployment_status events are on (Project Settings → Git)."
exit 1
