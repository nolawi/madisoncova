---
name: madison-watch
description: Build or update the Madison County, VA guide site and data. Use for "/madison-watch build", "/madison-watch update", or a plain request to refresh or continue Madison VA Watch.
---

# Madison County, VA guide workflow

Arguments: `build` (continue the release plan) or `update` (refresh data). A plain-language
"update the Madison data" means `update`.

## Always first
1. Read `README.md` only. Open sections of `docs/CONTENT.md` (words and code), `docs/OPERATIONS.md` (upkeep and data) or
   `SOURCES.md` only when the task needs them.
2. `git status` and `git log -5 --oneline`; confirm you are on a feature branch, never on `main`.
3. Never print credentials. Never paste bulk source payloads into context: inspect with `head`,
   `python3 -c` row counts, or targeted `jq` on `data/published/*.json`.

## update
1. Run `python3 -m pipeline.refresh` (add `--only <source_id>` to narrow).
2. Read the compact summary it prints, or `.cache/reports/last-run.json`.
3. `changed=0 failed=0`: stop. Leave the repo untouched; report "no change".
4. `failed>0`: the last good snapshot is still published and marked stale. Investigate only the
   failed source: fetch a small sample, compare with `expected_schema` in `pipeline/sources.yaml`,
   fix the runner in `pipeline/datasets/` or its parser in `pipeline/parsers/`, add a test in `pipeline/tests/`, run `python3 -m pytest -q`.
5. Changes: on a branch `refresh/<date>` commit `data/published/`, push, open a PR, and merge it (merge commit,
   never squash) once CI (python-tests, web-checks, build) is green.
6. A county file with no feed, facts due for a re-check, or data rebuilt by hand: `docs/OPERATIONS.md`.

## build
1. Pick the next open item from the GitHub issues backlog (or the task you were given).
2. Verify a small sample of any new source before coding; record findings in `SOURCES.md`.
3. Prefer maintained packages (pin exact versions; keep the lockfiles).
4. Implement in a feature branch, following "Code: where things go" in `docs/CONTENT.md` and, for a data source,
   "Data pipeline" in `docs/OPERATIONS.md`. No new pages. Add tests.
5. Run the checks listed in `README.md`. Fix recoverable failures; re-run only what failed.
6. Push, open a PR, merge it with a merge commit (never squash) once CI is green, and confirm the commit is on `main`.
7. Update the README's "Known gaps" if they changed, and close the issue.

## Limits
- Public deployment, charges, domains and contacting county staff need the owner's approval.
- Scheduled refreshes are plain scripts (`.github/workflows/refresh.yml`); they never call a model.
