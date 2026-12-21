# Madison County, VA Real Estate

A small, automated guide to **Madison County, Virginia** that makes the case for building and investing there:
verified sales, land and home values, taxes, parcels and flood zones, growth cases, Census data and local history.
Every figure links to its public source and says how current it is.

- Live: https://madisoncova.logcabinscout.com/ (published by [Log Cabin Scout](https://logcabinscout.com/))
- Stack: static Astro site, a Python data pipeline, GitHub Actions. No server, database or secrets.
- Backlog: [GitHub issues](https://github.com/nolawi/madisoncova/issues)

## Docs

- [docs/CONTENT.md](docs/CONTENT.md): changing what the site says or shows
- [docs/OPERATIONS.md](docs/OPERATIONS.md): data refresh, CI, deploy
- [SOURCES.md](SOURCES.md): data sources, what was verified, reuse terms
- [CLAUDE.md](CLAUDE.md): rules for Claude Code sessions

<!-- data-refresh:start -->
Data last refreshed: December 2026
<!-- data-refresh:end -->

## Run it

Node 22+ and Python 3.12+.

```sh
npm ci
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.lock

python3 -m pipeline.refresh              # refresh data (--only <source_id> for one source)
npm run build && npm run preview         # http://127.0.0.1:4321/
```

Checks (CI runs the same):

```sh
npm run lint && npm run check && npm test && npm run knip
npm run build && npm run check:seo && npm run check:dist && npm run smoke && npm run a11y
python3 -m pytest -q pipeline/tests
```

## Where things live

```
src/content/      the site's words and settings (sections.yaml is the site map; sources.yaml holds every outside link)
data/manual/      hand-kept data: places, tax rates, top sales, focus area
data/published/   snapshots the site renders, written by the pipeline (committed)
src/lib/          data/ reads files, figures/ calculates, pages/ has one loader per page, site/ structure and words
src/pages/        route templates only; no new pages (tests/pages-guard.test.ts)
src/components/   reusable blocks and the shared charts
pipeline/         data sources (sources.yaml), one runner per dataset, parsers, watchers
scripts/, tests/  build checks and unit, smoke and accessibility tests
```

The pipeline never imports site code, and the site never fetches sources: it only reads `data/`.

## Known gaps

- County sales come from one PDF, a screened subset (2022 to 2024, about 170 sales). Nothing newer is posted; a
  monthly check (`pipeline/sales_watch.py`) watches for it.
- Redfin downloads return 403. Census counts before 2010 need an NHGIS account.
- Zoning exists only in the county's own viewer; there is no reusable feed.

## Code size

<!-- code-size:start -->
Non-blank lines in the repository on 2026-12-20, by area, with the change since 2026-12-12. Generated data
(`data/published/`), the lockfile and images are not counted. Updated weekly by `scripts/code-size.mjs`.

| Area | Files | Lines | Last 7 days |
|---|--:|--:|--:|
| Site code | 107 | 6,662 | +755 |
| Content | 27 | 1,880 | +219 |
| Pipeline | 26 | 2,904 | +178 |
| Tests | 47 | 3,121 | +525 |
| Scripts and CI | 19 | 1,355 | +362 |
| Docs | 5 | 252 | +17 |
| **Total** | **231** | **16,174** | **+2,056** |

```mermaid
xychart-beta
  title "Total lines of code and docs, by day"
  x-axis ["11-29", "11-30", "12-01", "12-02", "12-03", "12-04", "12-07", "12-11", "12-12", "12-14", "12-18", "12-19", "12-20"]
  y-axis "Lines" 0 --> 18000
  line [8509, 10875, 12436, 12799, 13071, 13072, 12595, 13369, 14118, 14371, 14404, 15352, 16174]
```
<!-- code-size:end -->
