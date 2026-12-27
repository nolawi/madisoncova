#!/bin/sh
# Called by scripts/open_refresh_pr.sh: waits for the CI run it dispatched on the refresh branch, then merges the PR and
# deploys the site. If CI fails or does not finish, the PR stays open and this exits 1, so the workflow opens an issue.
# Usage: merge_refresh_pr.sh <branch> <commit>
set -eu
BR=$1 SHA=$2 WAIT=${CI_POLL_SECONDS:-20} TRIES=${CI_POLL_TRIES:-75}
result=
i=0
while [ "$i" -lt "$TRIES" ]; do
  result=$(gh run list --workflow ci.yml --branch "$BR" --commit "$SHA" --event workflow_dispatch --limit 1 \
    --json status,conclusion --jq '.[0] | select(.status == "completed") | .conclusion')
  [ -z "$result" ] || break
  i=$((i + 1))
  sleep "$WAIT"
done
if [ "$result" != success ]; then
  echo "::error::refresh: CI on $BR ended as '${result:-not finished}'; PR left open, nothing merged"
  exit 1
fi
gh pr merge "$BR" --merge --match-head-commit "$SHA"
# A merge made with GITHUB_TOKEN does not start the push workflows, so start the deploy here.
gh workflow run deploy.yml --ref main
