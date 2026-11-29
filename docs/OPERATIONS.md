# Operations

Hosting: public GitHub repository https://github.com/nolawi/madisoncova (one repo for source, CI, the
scheduled refresh and GitHub Pages since 2026-11-29). Never commit secrets, raw source payloads or owner names:
everything in this repo is public.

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

## Previews
Each CI run uploads a `site-preview` artifact (download, unzip, then `npx serve .` inside it). Locally:
`npm ci && npm run build && npm run preview` → http://127.0.0.1:4321/

## Owner one-time settings (Settings tab of the repo)
1. **Branch protection for `main`** (Settings → Branches → Add rule, or Rules → Rulesets): require a pull request
   before merging; require status checks `python-tests`, `web-checks`, `build`; block force pushes.
   Branch protection is free on public repositories.
2. **Allow auto-merge** (Settings → General → Pull Requests) and "Automatically delete head branches".
3. **Actions permissions** (Settings → Actions → General → Workflow permissions): "Read and write permissions" and
   "Allow GitHub Actions to create and approve pull requests". The refresh needs both to open its PR.
4. **Default branch** (Settings → General): set to `main` (it was `gh-pages` when the repo only held the built site).
5. **Pages** (Settings → Pages): Source "Deploy from a branch" → `gh-pages` / root.
6. No secrets are required. ACS and decennial counts load from Census summary files without a key.
   Actions minutes are free on public repositories.

## Public site (approved by the owner 2026-11-29)
https://madisoncova.logcabinscout.com/ (custom domain; DNS `CNAME madisoncova → nolawi.github.io` at GoDaddy,
Pages custom domain set with "Enforce HTTPS") is served by GitHub Pages from this repo's `gh-pages` branch, which holds only
built HTML/JSON.
- `.github/workflows/deploy.yml` runs on every push to `main`: builds with `PUBLIC_SITE_URL=https://madisoncova.logcabinscout.com`,
  `PUBLIC_BASE_PATH=/`, `PUBLIC_INDEXABLE=1`, checks `dist/CNAME` and runs the SEO check, and force-pushes `dist/` to `gh-pages` using the built-in
  `GITHUB_TOKEN` (no personal token needed).
- `public/CNAME` must stay in the repo: the deploy force-pushes `gh-pages`, and Pages drops the custom domain
  if a deploy lacks the file. Rollback: remove the custom domain in Settings → Pages and revert the move PR.
- Manual deploy: same build, then push `dist/` (with `.nojekyll`) to `gh-pages`.
- Published fields: sale date, price, parcel map IDs, acreage, instrument year/number (county public record);
  aggregated ZHVI, ACS, BPS, decennial, FEMA and VGIN geometry with attribution on each page. No raw files, no owner names.

## Claude runs (separate entry point)
Routine refreshes never call a model. For broken feeds or new features run Claude Code in a checkout with
`/madison-watch update` or `/madison-watch build`. An optional headless job would use
`claude -p "/madison-watch update" --max-turns 30 --allowedTools "Bash(python3 -m pipeline.*),Bash(git *),Read,Edit"`
with a fine-grained token scoped to this repo; it is not configured by default.
