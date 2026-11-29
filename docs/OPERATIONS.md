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

## Public launch (needs owner approval)
Choose a host, set `PUBLIC_SITE_URL` and `PUBLIC_INDEXABLE=1` at build time, replace `public/robots.txt`, and
confirm attribution: Zillow (ZHVI), VGIN parcels, FEMA NFHL, Census. No map tiles are used.

## Claude runs (separate entry point)
Routine refreshes never call a model. For broken feeds or new features run Claude Code in a checkout with
`/madison-watch update` or `/madison-watch build`. An optional headless job would use
`claude -p "/madison-watch update" --max-turns 30 --allowedTools "Bash(python3 -m pipeline.*),Bash(git *),Read,Edit"`
with a fine-grained token scoped to this repo; it is not configured by default.
