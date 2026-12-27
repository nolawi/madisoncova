# Madison County, VA Real Estate

**What it is for:** helping someone decide to buy land or build in the Blue Ridge foothills around Madison County,
Virginia, from Stanardsville to Sperryville. It uses public records, and every figure links to its source and says how
current it is. It is not a home search, and it makes no forecasts.

New work belongs here when all three are true:

1. It helps someone judge land, prices, rules or growth in this area.
2. It has a public source we may restate, with a date.
3. It fits a page the site already has.

- Live: https://madisoncova.logcabinscout.com/ (published by [Log Cabin Scout](https://logcabinscout.com/))
- What it shows: land for sale and a parcel lookup, verified sales, home values, building permits, growth cases, maps and
  local history, with the areas next door in Greene and Rappahannock
- Stack: static Astro site, a Python data pipeline, GitHub Actions. No server or database
- Backlog: [GitHub issues](https://github.com/nolawi/madisoncova/issues)

## Docs

- [docs/CONTENT.md](docs/CONTENT.md): changing what the site says or shows
- [docs/OPERATIONS.md](docs/OPERATIONS.md): upkeep calendar, data refresh, CI, deploy
- [docs/SETUP.md](docs/SETUP.md): one-time setup of search engines and analytics
- [SOURCES.md](SOURCES.md): data sources, what was verified, reuse terms
- [docs/CODE-SIZE.md](docs/CODE-SIZE.md): how big the code is, updated weekly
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
npm run build && npm run check:seo && npm run check:dist && npm run smoke && npm run maps && npm run a11y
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
scripts/, tests/  build checks and unit, smoke, map and accessibility tests
```

The pipeline never imports site code, and the site never fetches sources: it only reads `data/`.

## Known gaps

- County sales come from one PDF, a screened subset (2022 to 2024, about 170 sales). Nothing newer is posted; a
  monthly check (`pipeline/sales_watch.py`) watches for it.
- Redfin gives monthly sale counts and medians only, not individual sales, and allows non-commercial use only. Census counts before 2010 need an NHGIS account.
- Zoning exists only in the county's own viewer; there is no reusable feed.
