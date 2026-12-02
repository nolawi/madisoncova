# Operations

Hosting: public GitHub repository https://github.com/nolawi/madisoncova (one repo for source, CI, the
scheduled refresh and GitHub Pages since 2026-11-29). Never commit secrets, raw source payloads or owner names:
everything in this repo is public.

## Workflows
| Workflow / job | When | What |
|---|---|---|
| `CI / python-tests` | every PR, push to main | pytest; re-parses the cached county PDF and fails if `data/published` would differ |
| `CI / web-checks` | every PR, push to main | ESLint, `astro check`, `tsc --noEmit`, vitest, knip (unused files, exports and dependencies) |
| `CI / build` | every PR, push to main | production build, SEO check, Playwright smoke (desktop + mobile), axe accessibility check, uploads `site-preview` artifact |
| `Deploy public site` | push to main | builds and force-pushes `dist/` to `gh-pages` (see Public site) |
| `Data refresh` | Mondays 11:17 UTC (06:17 EST / 07:17 EDT), or "Run workflow" | `python -m pipeline.refresh`; if `data/published` changed, force-pushes `refresh/auto`, opens/updates one PR, dispatches CI on it and requests auto-merge |
| `Dependabot` | monthly | grouped minor/patch PRs for npm and GitHub Actions, one PR per major (`.github/dependabot.yml`); each runs CI like any PR |

Python dependencies are not on Dependabot, because it would bump `requirements.txt` without `requirements.lock`.
Check them by hand now and then: bump the pins in `requirements.txt`, install them into a fresh venv, write
`pip freeze > requirements.lock`, and run the Python tests.

Polling is weekly; runners skip unchanged payloads using HTTP validators and SHA-256, so most runs
end with "no data change; repository untouched" and push nothing. The county sales file has no feed:
re-import manually with `python -m pipeline.refresh --manual county_verified_sales=<file>` on a branch.

Monthly sales check (#83): the first refresh of each month (days 1 to 7, or any "Run workflow") also runs
`python -m pipeline.sales_watch`. It lists sales-like documents (sales, transfers, land book) on the county General
Reassessment, Real Estate and Commissioner of the Revenue pages, plus the yearly Virginia Tax Assessment/Sales Ratio
Study, and remembers them in `data/published/sales_watch.json`. A new document that parses with the county sales
parser and has later sales switches `county_verified_sales` in `pipeline/sources.yaml` to it (`--apply`); the refresh
then rebuilds every price figure from it and the refresh PR carries the source change, its notes first, without
auto-merge so a person reviews it. Anything else new opens one "Sales watch" issue.

## Data pipeline

`pipeline/sources.yaml` lists every source. `python -m pipeline.refresh` walks it in order and calls the runner
registered for each source id in `pipeline/datasets/__init__.py`; each runner's docstring names its source,
schedule and output file. A runner fetches, skips work when the payload is unchanged, parses (with
`pipeline/parsers/`), validates and publishes `data/published/<dataset>.json` with a provenance entry. A failed
source keeps its last good snapshot and shows as stale on the site.

To add a source: add its entry to `sources.yaml`, write `pipeline/datasets/<name>.py` with `run(ctx)`, add one
line to `REGISTRY`, add a schema in `src/lib/data/schemas.ts`, and test it in `pipeline/tests/`.

Map context layers (county line, park, roads, streams, communities) are rebuilt by hand when Census publishes a
new TIGER year: `python3 -m pipeline.context_layers --tiger-dir <dir> --gnis <DomesticNames_VA.txt>`.

Every refresh ends by re-tagging the focus area (`pipeline/areas.py`, see `docs/CONTENT.md`), shown as
`focus_areas` in the summary. The ZIP 22727 and town outlines are rebuilt by hand for a new Census vintage:
`python3 -m pipeline.areas --zcta cb_2020_us_zcta520_500k.zip --place tl_2024_51_place.zip` (URLs in
`data/manual/areas.yaml`).

Estimated drive times to the town (`data/published/drive.json`, #78) are built by hand over TIGER roads, after a
new TIGER year or when many parcels change: `python3 -m pipeline.drive_times --roads tl_2024_51113_roads.zip`
(URL and road speeds in `pipeline/drive_times.py`). Parcels added since the last build show no drive time.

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

## Search Console

The logcabinscout.com domain property (DNS TXT) covers this subdomain, so no meta tag is needed. The sitemap
(`sitemap-index.xml`) is submitted there; check Indexing > Pages for coverage.

## Claude runs (separate entry point)
Routine refreshes never call a model. For broken feeds or new features run Claude Code in a checkout with
`/madison-watch update` or `/madison-watch build`. An optional headless job would use
`claude -p "/madison-watch update" --max-turns 30 --allowedTools "Bash(python3 -m pipeline.*),Bash(git *),Read,Edit"`
with a fine-grained token scoped to this repo; it is not configured by default.
