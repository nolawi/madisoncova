# Operations

Everything lives in the public repository https://github.com/nolawi/madisoncova: source, CI, the weekly refresh and
GitHub Pages. Never commit secrets, raw source files or owner names.

## Workflows

| Workflow | When | What |
|---|---|---|
| `CI` (`python-tests`, `web-checks`, `build`) | every PR and push to `main` | pytest (fails if `data/published` would differ); lint, types, unit tests, knip; build, SEO, smoke and accessibility checks. Uploads a `site-preview` artifact. |
| `Deploy public site` | push to `main` | builds, stamps the commit in `dist/build.txt` and force-pushes `dist/` to `gh-pages`, then waits up to 15 minutes for the live site to serve that commit and checks its key pages (`npm run check:live`); fails if the site never gets there |
| `Data refresh` | Mondays 11:17 UTC, or "Run workflow" | runs the pipeline; if data changed, opens or updates one PR from `refresh/auto` with auto-merge. When a new figure looks odd (`pipeline/odd_values.py`: permit cost per home, home value jumps, parcel count), the PR lists it and waits for you to merge |
| `Link check` | Wednesdays 12:41 UTC, or "Run workflow" | builds the site and checks every external link (`npm run check:links`); dead or moved links open or update one "Dead external links" issue, a clean run closes it. Never fails a build. Zillow blocks bots, so its links are checked by shape only. |
| `Live site check` | Thursdays 13:23 UTC, or "Run workflow" | checks the live site's homepage, sitemap, robots.txt, `/sales/`, the parcel lookup and its data, and the http to https redirect (`scripts/check-live.mjs`); a failure opens or updates one "Live site check failed" issue and turns the run red, a clean run closes it |
| `Dependabot` | monthly | grouped npm and GitHub Actions updates |

Python dependencies are updated by hand: bump `requirements.txt`, install into a fresh venv,
`pip freeze > requirements.lock`, run the Python tests.

## Data pipeline

`pipeline/sources.yaml` lists every source. `python3 -m pipeline.refresh` runs the runner registered for each one in
`pipeline/datasets/__init__.py`. A runner skips unchanged payloads, parses, validates and writes
`data/published/<dataset>.json` with its provenance. A failed source keeps its last good snapshot and shows as stale.

**Add a source:** an entry in `pipeline/sources.yaml`, a runner `pipeline/datasets/<name>.py` with `run(ctx)`, one line
in `REGISTRY`, a schema in `src/lib/data/schemas.ts`, and a test in `pipeline/tests/`.

**County sales** have no feed. Re-import a new file on a branch with
`python3 -m pipeline.refresh --manual county_verified_sales=<file>`. The first refresh of each month also runs
`pipeline/sales_watch.py`, which looks for a newer county sales file, switches to it if it parses (that PR is not
auto-merged), and otherwise opens a "Sales watch" issue.

**Rebuilt by hand**, only after a new Census or TIGER year (download URLs are in the files named):

| Data | Command |
|---|---|
| map context layers | `python3 -m pipeline.context_layers --tiger-dir <dir> --gnis <DomesticNames_VA.txt> --zcta <cb_2020_us_zcta520_500k.zip>` (TIGER county, arealm, and roads/linearwater/areawater for every county in `region`) |
| ZIP 22727, town, nearby-area and tinted-region outlines (`data/manual/areas.yaml`) | `python3 -m pipeline.areas --zcta <zcta zip> --place <place zip> --county <tl_2024_us_county.zip> --arealm <tl_2024_51_arealm.zip>` |
| parcel and flood check for a lot for sale in Greene (`record` in `src/content/land-for-sale.yaml`) | `python3 -m pipeline.lot_check 51079 <tax map id> [<tax map id> ...]` |
| regional drive times | Download the 2024 county ZIPs in `tiger_regional_roads.counties`, then run `python3 -m pipeline.regional_drive --roads-dir <directory>` |
| drive times to town (`pipeline/drive_times.py`) | `python3 -m pipeline.drive_times --roads <roads zip>` |

**Add a nearby area** (a ZIP over the county line, like Sperryville or Dyke; it gets map and land data, not a page):

1. `pipeline/sources.yaml` `region`: add the county (role `edge`, `side`, `offices` and, if it differs, `health`: keys in
   `src/content/sources.yaml`) or add the ZIP to a county already there, with the name visitors know it by in `places`.
2. `data/manual/areas.yaml`: add the ZIP under `nearby`, and a new county under `ridge.counties`.
3. Rebuild the outlines and the map context layers (first two commands above; a new county needs its own TIGER roads,
   linearwater and areawater files), then fetch its home values and Census figures:
   `python3 -m pipeline.refresh --only zillow_zhvi_zip --only acs5 --only census_popest`. A new county also needs its name
   under `redfin_market_tracker.neighbors` and its code under `census_bps.neighbors` in `sources.yaml`.
4. Add lots for sale there in `src/content/land-for-sale.yaml` with `county` and `at`.

`pipeline/tests/test_region.py` and `tests/region.test.ts` fail when one of these files is missing the new area. Code reads
the home county and ZIP from `HOME` in `src/lib/data`; don't type `51113`, `51-113` or `22727` into a loader.

## Public site

https://madisoncova.logcabinscout.com/ is served by GitHub Pages from the `gh-pages` branch (DNS: `CNAME madisoncova →
nolawi.github.io` at GoDaddy). `.github/workflows/deploy.yml` builds with the public URL and pushes `dist/` there.
Keep `public/CNAME` in the repo, or Pages drops the custom domain on the next deploy.

Search Console covers the site through the logcabinscout.com domain property; the sitemap is `sitemap-index.xml`.

### Google Search Console

Use the existing `logcabinscout.com` domain property. Open **Pages** and review the reasons reported for the Madison guide.
Re-submit `https://madisoncova.logcabinscout.com/sitemap-index.xml`, then use **URL Inspection** on the homepage, sales,
market, map, growth and ZIP pages. Request indexing where needed. The build checks that each sitemap page has its own
canonical, allowing it to be indexed, and can be reached by following links from the homepage.

### Bing Webmaster Tools and IndexNow

Import the domain property from Google Search Console in [Bing Webmaster Tools](https://www.bing.com/webmasters).
If import is unavailable, verify the site with a DNS record. Submit the Madison sitemap if it did not transfer, then
inspect and request indexing for the homepage. Compare a `site:madisoncova.logcabinscout.com` search before and afterward.

To opt in to IndexNow, generate a key such as the output of `openssl rand -hex 16` and set the `INDEXNOW_KEY`
repository Actions variable. The deploy publishes the public verification file and submits changed sitemap URLs after
the file is live. On the first keyed deploy or a manual “Deploy public site” run, it submits the full sitemap.
The action log distinguishes acceptance for processing from an unsuccessful notification. [IndexNow protocol](https://www.indexnow.org/documentation)

### Google Analytics 4

Create a GA4 web stream for the Madison site and set its measurement ID as the `PUBLIC_GA_MEASUREMENT_ID` repository
Actions variable. The tag loads only on the public site after deployment. Turn off Google Signals, select **Device-based**
reporting identity, and use the Demographic details report's **Region** or **City** dimension. In the stream's Enhanced
Measurement settings, leave outbound clicks on, disable history-based page changes and disable site search. GA4 records
the Log Cabin Scout, estate and other outbound links as `click` events. Use `link_domain` and `link_url` to filter them.

### Monthly Search Console report

Enable the Search Console API, grant a Google service account restricted access to the domain property, and configure
Google Workload Identity Federation for the private repository and its default branch. Call the reusable workflow
from that private repository so the report stays private. The workflow returns the top 25 queries and pages by clicks
for the homepage, sales and ZIP pages in the previous calendar month.

```yaml
name: Monthly Madison search report
on:
  schedule:
    - cron: '17 13 6 * *'
  workflow_dispatch:
permissions:
  contents: read
  id-token: write
jobs:
  report:
    uses: nolawi/madisoncova/.github/workflows/search-console-report.yml@main
    with:
      workload_identity_provider: ${{ vars.GOOGLE_WORKLOAD_IDENTITY_PROVIDER }}
      service_account: ${{ vars.SEARCH_CONSOLE_SERVICE_ACCOUNT }}
```

Download the `madison-search-console` artifact from the private workflow run. An empty list means Search Console returned
no reportable rows for that dimension and month.
