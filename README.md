# Madison County, VA Real Estate

A small, automated, search-friendly real estate guide to **Madison County, Virginia** (FIPS 51113): verified sales, home
values against nearby counties and metros, taxes, parcels and flood zones, growth cases, Census data and local
history. Every figure links to its public source and says how current it is.

- Live: https://madisoncova.logcabinscout.com/ (published by [Log Cabin Scout](https://logcabinscout.com/), which supplies the cabin listings)
- Stack: static Astro site, a Python data pipeline, GitHub Actions. No server, no database, no secrets.
- Backlog and plans: [GitHub issues](https://github.com/nolawi/madisoncova/issues). Finished work is in closed issues and PRs.

## Docs

| Doc | Read it for |
|---|---|
| [README.md](README.md) | what this is, how to run it, where everything lives (this page) |
| [docs/CONTENT.md](docs/CONTENT.md) | adding or changing anything on the site: sections, sources, places, facts, pages, code |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | data refresh, deploy, CI, DNS, repository settings |
| [SOURCES.md](SOURCES.md) | every data source, what was verified and its reuse terms |
| [CLAUDE.md](CLAUDE.md) | short rules for Claude Code sessions in this repo |
| [docs/archive/](docs/archive/README.md) | finished plans and drafts, kept for history |

## Run it

```sh
npm ci                                  # Node 22+
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.lock        # Python 3.12+
```

| Task | Command |
|---|---|
| Refresh all data (deterministic, no model calls) | `python3 -m pipeline.refresh` |
| Refresh one source | `python3 -m pipeline.refresh --only county_verified_sales` |
| Rebuild place records after editing YAML | `python3 -m pipeline.places` |
| Python tests | `python3 -m pytest -q pipeline/tests` |
| Lint, types, unit tests, unused code | `npm run lint && npm run check && npm test && npm run knip` |
| Build and preview | `npm run build && npm run preview` (http://127.0.0.1:4321/) |
| Browser checks after a build | `npm run check:seo && npm run check:dist && npm run smoke && npm run a11y` |

## Where everything lives

```
src/
  content/        words and registries: sections.yaml (site map), sources.yaml (every outside link),
                  pitch.yaml, facts.yaml, build.yaml (estates, checked date), downtown.yaml, allows.yaml,
                  checklist.yaml, charts.yaml (chart titles and captions), pages/*.md
  pages/          route templates only; each calls one loader (no new pages: tests/pages-guard.test.ts)
  components/     reusable blocks (tables, provenance notes); charts/ holds the shared chart set
  layouts/        Base.astro: menu, breadcrumbs, structured data, Official sources, footer
  lib/
    data/         the only code that reads files: load(name) with a schema per dataset
    figures/      pure calculations and formatting (format.ts; chart geometry in charts.ts)
    site/         site structure and words: sections, sources, seo, places, facts, pitch, build, downtown, charts
    pages/        one loader per page: everything a page shows, unit-tested
  scripts/        browser code: maps, sales table, parcel lookup
  styles/         site.css (the one stylesheet; light and dark tokens)
data/
  published/      validated snapshots the site renders, written by the pipeline (committed)
  manual/         hand-kept data: places/*.yaml, compare.yaml (tax rates, distance points), areas.yaml (focus area)
pipeline/
  sources.yaml    every source: URL, owner, schedule, reuse status
  datasets/       one runner per dataset, registered in __init__.py
  parsers/        file parsers the runners use (PDF, CSV, ArcGIS, Census)
  places.py, agenda_watch.py, sales_watch.py, context_layers.py, areas.py, drive_times.py   place records, agenda and sales watchers, map layers, focus-area tags, drive times
tests/            vitest unit tests, smoke.mjs and a11y.mjs (Playwright)
scripts/          check-seo.mjs, render-og.mjs, open_refresh_pr.sh, listing_check.py (monthly estate re-check),
                  code-size.mjs (the Code size table and chart below)
```

The pipeline never imports site code, and the site never fetches sources: it only reads `data/`.

## Code size

<!-- code-size:start -->
Non-blank lines in the repository on 2026-12-03, by area, with the change since 2026-11-29. Generated data
(`data/published/`), the lockfile and images are not counted. Updated weekly by `scripts/code-size.mjs`.

| Area | Files | Lines | Last 7 days |
|---|--:|--:|--:|
| Site code | 92 | 5,333 | +1,860 |
| Content | 22 | 1,586 | +287 |
| Pipeline | 24 | 2,512 | +707 |
| Tests | 38 | 2,181 | +1,135 |
| Scripts and CI | 11 | 622 | +259 |
| Docs | 11 | 630 | +107 |
| **Total** | **198** | **12,864** | **+4,355** |

```mermaid
xychart-beta
  title "Total lines of code and docs, by day"
  x-axis ["11-29", "11-30", "12-01", "12-02", "12-03"]
  y-axis "Lines" 0 --> 15000
  line [8509, 10875, 12436, 12799, 12864]
```
<!-- code-size:end -->

## Status (2026-11-29)

Shipped: verified sales with map and filters, county and ZIP 22727 market pages, the nearby-county, metro and tax
comparisons, the "Why Madison County" homepage pitch, parcel lookup with FEMA flood indication, growth cases from
county agendas, historic places and wineries, the county map with communities, and history pages (Black
population, landmarks, construction). Search Console covers the site through the logcabinscout.com domain property.

Known gaps:
- County sales come from one PDF: a screened subset with uneven coverage (2022: 30, 2023: 33, 2024: 107 sales). No feed. Nothing newer is posted (checked 2026-11-30, #83); a monthly check (`pipeline/sales_watch.py`) watches for one.
- Redfin downloads return 403. Decennial counts before 2010 need an NHGIS account.
- Zoning is only in the county's own viewer; there is no reusable feed.
- Black history stories need the Madison County African American Historical Association's sourcing and permission;
  they have not been contacted (outreach needs the owner's approval).
