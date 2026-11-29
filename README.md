# Madison County, VA guide (a Log Cabin Scout guide)

Formerly "Madison VA Watch". Search-friendly information site about **Madison County, Virginia** (FIPS 51113): verified sales,
market trends for the county and ZIP 22727, parcels and flood zones, Census data and local history.
Static Astro site + Python data adapters + GitHub Actions. Live at https://madisoncova.logcabinscout.com/
(deployed from `main` to the `gh-pages` branch of this repo; the old https://nolawi.github.io/madisoncova/ address
redirects there). Part of [Log Cabin Scout](https://logcabinscout.com/).

Checks: `npm run check:seo` (titles, descriptions, canonicals, social tags, JSON-LD, sitemap) and `npm run a11y`
(axe-core WCAG 2.2 AA on every page in light/dark and desktop/phone, plus keyboard and landmark checks) run in CI
after `npm run build`. `npm run og` re-renders the social preview image.

## Setup (new clone)
```sh
npm ci                                  # Node 22+
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.lock        # Python 3.12+
```

## Everyday commands
| Task | Command |
|---|---|
| Refresh all data (deterministic, no model calls) | `python3 -m pipeline.refresh` |
| Refresh one source | `python3 -m pipeline.refresh --only county_verified_sales` |
| Import a county file by hand | `python3 -m pipeline.refresh --manual county_verified_sales=path/to/file.xlsx` |
| Re-parse cached raw copies offline | `python3 -m pipeline.refresh --offline` |
| Python tests | `python3 -m pytest -q pipeline/tests` |
| Lint + type checks + unit tests | `npm run lint && npm run check && npm test` |
| Build | `npm run build` |
| Local preview | `npm run preview` → http://127.0.0.1:4321/ |
| Browser smoke test (after build) | `npm run smoke` |

The refresh prints a compact report and writes `.cache/reports/last-run.json`. A run with no source
change leaves `data/published/` byte-identical. Exit code 2 means some sources failed and their
last good snapshot is still published (marked stale on the site).

## Layout
- `pipeline/sources.yaml`: source config (owner, URL, schema, cadence, reuse status, geography)
- `pipeline/datasets/`: one runner per dataset (registry in `__init__.py`); `pipeline/parsers/`: the file parsers they use. Independent of the site.
- `data/published/`: validated snapshots the site renders (committed; changes go through MRs)
- `data/manual/`: hand-curated, sourced facts (landmarks, history notes)
- `.cache/`: raw source copies, run state and reports (never committed)
- `src/`: Astro pages and components
- `.github/workflows/`: CI and the scheduled data refresh
- `docs/OPERATIONS.md`: CI, schedules, preview and owner one-time settings

## Returning later in Claude Code
Open this checkout and run `/madison-watch build` to continue the release plan or
`/madison-watch update` to refresh data. `STATUS.md` holds the resume point.
