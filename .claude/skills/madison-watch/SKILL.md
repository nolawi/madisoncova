---
name: madison-watch
description: Build or update the Madison County, VA guide site and data. Use for "/madison-watch build", "/madison-watch update", or a plain request to refresh or continue Madison VA Watch.
---

# Madison County, VA guide workflow

Arguments: `build` (continue the release plan) or `update` (refresh data). A plain-language
"update the Madison data" means `update`.

## Always first
1. Read `README.md` (status and repo map) only. Open `docs/CONTENT.md`, `docs/OPERATIONS.md` or `SOURCES.md` sections only when the task needs them.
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
5. Changes: on a branch `refresh/<date>` commit `data/published/`, push, open a PR with `gh pr create`;
   `gh pr merge --auto --squash` once CI (python-tests, web-checks, build) is green.
6. A county file with no feed: `python3 -m pipeline.refresh --manual county_verified_sales=path.xlsx`.

## build
1. Pick the next open item from the GitHub issues backlog (or the task you were given).
2. Verify a small sample of any new source before coding; record findings in `SOURCES.md`.
3. Prefer maintained packages (pin exact versions; keep the lockfiles).
4. Implement in a feature branch, following "Code: where things go" in `docs/CONTENT.md`: a runner in
   `pipeline/datasets/`, content in `src/content/` or `data/manual/`, logic in `src/lib/`, no new pages.
   Tests in `pipeline/tests/` and `tests/`.
5. Checks: `npm run lint && npm run check && npm test && npm run knip && python3 -m pytest -q && npm run build`.
   Fix recoverable failures; re-run only what failed.
6. Push, `gh pr create`, `gh pr merge --auto --squash`, then verify the merged SHA on `main`
   (`gh pr view --json mergeCommit,headRefOid,baseRefName`).
7. Update the README's Status section if what is shipped or the known gaps changed, and close the issue.

## Limits
- Public deployment, charges, domains and contacting county staff need the owner's approval.
- Scheduled refreshes are plain scripts (`.github/workflows/refresh.yml`); they never call a model.
- An optional headless Claude job must use `--max-turns`, a narrow `--allowedTools` list, and a
  repo-scoped token, and must leave a progress note on its issue before its limit.
