# Operations

Hosting: private GitHub repository (the owner switched from GitLab on 2026-11-29). CI and the
scheduled refresh run on GitHub Actions.

## Workflows
| Workflow / job | When | What |
|---|---|---|
| `CI / python-tests` | every PR, push to main | pytest; re-parses the cached county PDF and fails if `data/published` would differ |
| `CI / web-checks` | every PR, push to main | `astro check`, `tsc --noEmit`, vitest |
| `CI / build` | every PR, push to main | production build, Playwright smoke (desktop + mobile), uploads `site-preview` artifact |
| `Data refresh` | Mondays 11:17 UTC (06:17 EST / 07:17 EDT), or "Run workflow" | `python -m pipeline.refresh`; if `data/published` changed, force-pushes `refresh/auto`, opens/updates one PR, dispatches CI on it and requests auto-merge |

Polling is weekly; adapters skip unchanged payloads using HTTP validators and SHA-256, so most runs
end with "no data change; repository untouched" and push nothing. The county sales file has no feed:
re-import manually with `python -m pipeline.refresh --manual county_verified_sales=<file>` on a branch.

## Private preview
GitHub Pages on a private repository is public on Free/Pro plans (access control needs Enterprise
Cloud), so Pages is **not** used. The private preview is:
- the `site-preview` artifact on each CI run (download, unzip, then `npx serve .` inside it), or
- locally: `npm ci && npm run build && npm run preview` → http://127.0.0.1:4321/

## Owner one-time settings (Settings tab of the repo)
1. **Branch protection for `main`** (Settings → Branches → Add rule, or Rules → Rulesets): require a pull request
   before merging; require status checks `python-tests`, `web-checks`, `build`; block force pushes.
   Branch protection on private repos needs GitHub Pro (personal) or Team; on GitHub Free it is unavailable and
   the workflow still runs, but nothing blocks a direct push.
2. **Allow auto-merge** (Settings → General → Pull Requests) and "Automatically delete head branches".
3. **Actions permissions** (Settings → Actions → General → Workflow permissions): "Read and write permissions" and
   "Allow GitHub Actions to create and approve pull requests". The refresh needs both to open its PR.
4. **Optional** repository secret `CENSUS_API_KEY` (free key from api.census.gov/data/key_signup.html) for
   decennial race counts. Without it ACS still loads from summary files and decennial panels say "not available".
5. Actions minutes: private repos use the account's included minutes (2,000/month on Free). A weekly refresh plus
   CI on PRs uses well under that; no purchase needed.

## Public site (approved by the owner 2026-11-29)
https://nolawi.github.io/madisoncova/ is served by GitHub Pages from the **public** repo `nolawi/madisoncova`,
branch `gh-pages`, which holds only built HTML/JSON. Source, raw files and workflows stay private here.
- `.github/workflows/deploy.yml` builds main with `PUBLIC_SITE_URL=https://nolawi.github.io`,
  `PUBLIC_BASE_PATH=/madisoncova/`, `PUBLIC_INDEXABLE=1` and force-pushes `dist/` to `gh-pages`.
- Needs secret `PAGES_DEPLOY_TOKEN` (fine-grained token, repository access: only `nolawi/madisoncova`,
  permission Contents: read and write). Without it the job warns and skips; a manual deploy is
  `PUBLIC_SITE_URL=https://nolawi.github.io PUBLIC_BASE_PATH=/madisoncova/ PUBLIC_INDEXABLE=1 npm run build`
  then push `dist/` (with `.nojekyll`) to `gh-pages` of `nolawi/madisoncova`.
- Owner one-time: in `nolawi/madisoncova` Settings → Pages → Source "Deploy from a branch" → `gh-pages` / root.
- Published fields: sale date, price, parcel map IDs, acreage, instrument year/number (county public record);
  aggregated ZHVI, ACS, BPS, FEMA and VGIN geometry with attribution on each page. No raw files, no owner names.

## Claude runs (separate entry point)
Routine refreshes never call a model. For broken feeds or new features run Claude Code in a checkout with
`/madison-watch update` or `/madison-watch build`. An optional headless job would use
`claude -p "/madison-watch update" --max-turns 30 --allowedTools "Bash(python3 -m pipeline.*),Bash(git *),Read,Edit"`
with a fine-grained token scoped to this repo; it is not configured by default.
