#!/bin/sh
# Called by scripts/open_refresh_pr.sh: waits for the CI run it dispatched on the refresh branch, then merges the PR and
# deploys the site. If CI fails or does not finish, the PR stays open and this exits 1, so the workflow opens an issue.
# Usage: merge_refresh_pr.sh <pull request number> <branch> <commit>
set -eu
PR=$1 BR=$2 SHA=$3 WAIT=${CI_POLL_SECONDS:-20} TRIES=${CI_POLL_TRIES:-75}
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
gh pr merge "$PR" --merge --match-head-commit "$SHA"
# Merging a PR that was already merged also reports success, so ask whether this commit is what went in.
merged=$(gh pr view "$PR" --json state,headRefOid --jq 'select(.state == "MERGED") | .headRefOid')
if [ "$merged" != "$SHA" ]; then
  echo "::error::refresh: PR $PR did not merge $SHA"
  exit 1
fi
# A merge made with GITHUB_TOKEN does not start the push workflows, so start the deploy here.
gh workflow run deploy.yml --ref main
