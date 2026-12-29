#!/bin/sh
# Called by .github/workflows/refresh.yml. No data, sales-source or code-size change -> nothing is pushed.
set -eu
if git diff --quiet -- data/published pipeline/sources.yaml README.md docs/CODE-SIZE.md; then
  echo "refresh: no data or code-size change; repository untouched"
  exit 0
fi
BR=refresh/auto
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git checkout -B "$BR"
git add data/published pipeline/sources.yaml README.md docs/CODE-SIZE.md
git commit -q -m "data: scheduled refresh $(date -u +%Y-%m-%d)" -m "$(python -m pipeline.report_summary)"
git push -q -f origin "$BR"
python -m pipeline.report_summary > /tmp/refresh-body.md
# Hand-entered facts due for a re-check (scripts/checked_dates.py, run earlier in the workflow).
if [ -f .cache/reports/checked-dates.md ]; then
  { echo; cat .cache/reports/checked-dates.md; } >> /tmp/refresh-body.md
fi
# The monthly sales check switched the county sales source: put its notes first and leave the merge to a person.
SWITCHED=0
if ! git diff --quiet HEAD~1 HEAD -- pipeline/sources.yaml; then
  SWITCHED=1
  { cat .cache/reports/sales-watch.md; echo; cat /tmp/refresh-body.md; } > /tmp/refresh-body2.md
  mv /tmp/refresh-body2.md /tmp/refresh-body.md
fi
# The branch name is reused every week, so look for an open PR only: `gh pr view "$BR"` also finds last week's merged one.
open_pr() { gh pr list --head "$BR" --base main --state open --limit 1 --json number --jq '.[0].number // empty'; }
PR=$(open_pr)
if [ -z "$PR" ]; then
  gh pr create --base main --head "$BR" --title "Data refresh $(date -u +%Y-%m-%d)" --body-file /tmp/refresh-body.md
  PR=$(open_pr)
fi
if [ -z "$PR" ]; then
  echo "::error::refresh: no open PR for $BR"
  exit 1
fi
# PRs opened with GITHUB_TOKEN do not trigger CI by themselves; dispatch it on the branch head.
gh workflow run ci.yml --ref "$BR"
if [ "$SWITCHED" = 1 ]; then
  gh pr edit "$PR" --body-file /tmp/refresh-body.md || true
  echo "refresh: county sales source switched; PR left for review"
  exit 0
fi
# Odd source values (pipeline/odd_values.py) are listed in the PR text; a person checks them and merges.
if ! python -m pipeline.report_summary --odd; then
  gh pr edit "$PR" --body-file /tmp/refresh-body.md || true
  echo "::warning::refresh: odd source values; PR left for review"
  exit 0
fi
sh scripts/merge_refresh_pr.sh "$PR" "$BR" "$(git rev-parse HEAD)"
