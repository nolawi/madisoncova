# Operations

Everything lives in the public repository https://github.com/nolawi/madisoncova: source, CI, the weekly refresh and
GitHub Pages. Never commit secrets, raw source files or owner names. One-time setup of search engines and analytics is in
[SETUP.md](SETUP.md).

## Upkeep calendar

Everything a person has to do, and when. "Reminder" says what tells you; where it says none, this table is the reminder.

| When | What to do | Where | Reminder |
|---|---|---|---|
| Mondays | Read and merge the data refresh PR if it is waiting: it lists odd figures and hand-entered facts due for a re-check | the `refresh/auto` PR | the PR |
| When it opens | Read new county agendas and update the growth cases | `data/manual/places/developments.yaml` | "Agenda watch" issue |
| When it opens | Fix or replace dead links | the file the issue names | "Dead external links" issue |
| When it opens | Look into a failed live-site check | `scripts/check-live.mjs` | "Live site check failed" issue |
| Monthly | Refresh the land for sale list | `src/content/land-for-sale.yaml` | "Update land for sale" issue after 30 days |
| Monthly | Re-check the example estates | `src/content/build.yaml` | "Re-check estate listings" issue after 30 days |
| Monthly | Review a newer county sales list, when there is one | `pipeline/sources.yaml` | "Sales watch" issue or a waiting refresh PR |
| Monthly | Review dependency updates; update Python packages by hand (below) | `package.json`, `requirements.txt` | Dependabot PR (npm and Actions only) |
| Each spring | Add Madison's new tax rate | `data/manual/compare.yaml` `home_tax` | refresh PR after 180 days |
| Each July | Re-check the county, well, septic and driveway fees | `src/content/allows.yaml` `fees` | refresh PR after 180 days |
| Once a year | Update the other counties' tax rates when Virginia Tax posts them | `data/manual/compare.yaml` `tax` | none |
| New Weldon Cooper release | Update the workbook URLs and release dates | `pipeline/sources.yaml` | none |
| New Census or TIGER year | Rebuild outlines, map layers and drive times | "Rebuilt by hand" below | none |

A fact with a `checked` date that is more than 180 days old (45 for listings) is listed in the refresh PR. After
re-checking it, set its date to that day.

## Workflows

| Workflow | When | What |
|---|---|---|
| `CI` (`python-tests`, `web-checks`, `build`) | every PR and push to `main` | pytest (fails if `data/published` would differ); lint, types, unit tests, knip; build, SEO, smoke, map and accessibility checks. Uploads a `site-preview` artifact. |
| `Deploy public site` | push to `main` | builds, stamps the commit in `dist/build.txt` and force-pushes `dist/` to `gh-pages`, then waits up to 15 minutes for the live site to serve that commit and checks its key pages (`npm run check:live`); fails if the site never gets there |
| `Data refresh` | Mondays 11:17 UTC, or "Run workflow" | runs the pipeline; if data changed, opens or updates one PR from `refresh/auto`, waits for green checks, then merges it and deploys. If a check fails, the PR stays open and a "Data refresh failed" issue opens. When a new figure looks odd (`pipeline/odd_values.py`: permit cost per home, home value jumps, parcel count), the PR lists it and waits for you to merge |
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
| drive times to town, after a new TIGER year (the refresh rebuilds them when the parcel layer changes) | `python3 -m pipeline.drive_times --roads <roads zip>` |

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
