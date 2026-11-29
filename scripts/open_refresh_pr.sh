#!/bin/sh
# Called by .github/workflows/refresh.yml. No data change -> nothing is pushed.
set -eu
if git diff --quiet -- data/published; then
  echo "refresh: no data change; repository untouched"
  exit 0
fi
BR=refresh/auto
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git checkout -B "$BR"
git add data/published
git commit -q -m "data: scheduled refresh $(date -u +%Y-%m-%d)" -m "$(python -m pipeline.report_summary)"
git push -q -f origin "$BR"
python -m pipeline.report_summary > /tmp/refresh-body.md
if ! gh pr view "$BR" --json number >/dev/null 2>&1; then
  gh pr create --base main --head "$BR" --title "Data refresh $(date -u +%Y-%m-%d)" --body-file /tmp/refresh-body.md
fi
# PRs opened with GITHUB_TOKEN do not trigger CI by themselves; dispatch it on the branch head.
gh workflow run ci.yml --ref "$BR"
gh pr merge "$BR" --auto --squash || echo "auto-merge not available (enable it in repo settings); PR left open"
