# Status

Last updated: 2026-11-29

## Hosting
Public GitHub repository https://github.com/nolawi/madisoncova (source, CI, refresh and Pages in one repo since
2026-11-29; earlier history came from the retired private repo `nolawi/madison-va-watch`, with commit emails
normalized to the owner's GitHub noreply address). CI: `.github/workflows/ci.yml`; refresh:
`.github/workflows/refresh.yml`; deploy: `.github/workflows/deploy.yml`. One-time settings: `docs/OPERATIONS.md`.

## Last verified phase
Release 1 (recorded sales) verified locally: 204 county rows → 170 transactions, 22-909 ($2,396,000)
one sale with 7 parcels, parcel join 197/204 (96.6%), map shown. pytest, astro check + tsc, vitest,
build and Playwright smoke (desktop + mobile) pass.

## Public site
https://madisoncova.logcabinscout.com/ (branch gh-pages of this repo, written by deploy.yml; see docs/OPERATIONS.md).
DNS: `CNAME madisoncova → nolawi.github.io` at GoDaddy (added 2026-11-29). The old github.io address redirects.

## SEO, accessibility and the move under Log Cabin Scout (2026-11-29)
The site is a side project of Log Cabin Scout (https://logcabinscout.com/), served at
https://madisoncova.logcabinscout.com/. Shipped: title suffix and Log Cabin Scout branding, social card
(`public/og/default.png`), JSON-LD (WebSite, Organization, WebPage, BreadcrumbList, Dataset, landmarks), visible
breadcrumbs and related links, `scripts/check-seo.mjs` and `tests/a11y.mjs` in CI. Search Console (#35, done
2026-11-29): the logcabinscout.com domain property (DNS TXT) covers the subdomain, so no meta tag is needed.
Submitted `sitemap-index.xml` and `sitemap-0.xml` (36 pages discovered); the homepage is indexed and a
re-crawl was requested. Check Indexing > Pages there for coverage. Plan: docs/SEO_AND_LOGCABINSCOUT_PLAN.md.
Note for the Log Cabin Scout project: docs/LOGCABINSCOUT_HANDOFF.md. Backlog: GitHub issues (labels seo, migration, data).

## PRs, runs, merged SHAs
R1–R3 were reviewed and merged in the retired private repo (PRs #1–#3, CI green); in this repo they are
commits 0480f16 (R1), dbd31c4 (R2) and 96df286 (R3). The move to this repo is PR #1 (c66343a).
R4 is PR #2 in this repo.

## Release checklist
- [x] R1 sales route, filters in URL, parcel search, map (validated join), provenance, coverage label
- [x] R2 county market (ZHVI + trailing periods, closed counts), ZIP 22727 page, ACS with MOE, listing links
- [x] R3 parcel lookup (tax map ID; no addresses in open layer), mapped acreage, FEMA SFHA overlay + per-parcel indication, official links, county request draft (docs/COUNTY_DATA_REQUEST.md, not sent)
- [x] R4 Black population history (decennial 2010/2020 counts + ACS county vs ZCTA with MOE, record gaps), landmarks (curated, text only), construction (BPS 2000–2025, imputed years flagged), regional ZHVI comparison on /market/
- [ ] Tourism/cabin page: not built; needs verified, reusable short-term rental and visitor data

## Map, places and growth (2026-11-29)
- Base map on every map (OpenFreeMap streets / USGS topo / simple offline fallback), context layers from TIGER 2024 + GNIS
  (`pipeline/context_layers.py`). `/map/` shows all place records.
- Shared place records: `data/manual/places/*.yaml` -> `python3 -m pipeline.places` -> `data/published/places.json`
  (docs/PLACES.md). 22 DHR register listings, county landmarks, 23 land-use cases (`/growth/`).
- Agenda watcher: `python3 -m pipeline.agenda_watch` runs in the Monday refresh, remembers seen agendas in
  `data/published/agenda_watch.json` (2026 agendas through 2026-11-29 already reviewed) and opens an "Agenda watch"
  issue when new agendas mention land-use keywords. A person updates developments.yaml from it.
- Market comparison leaves out Page County (`src/lib/compare.ts`, owner request).

## Source gaps
- County sales: PDF only, screened subset, uneven coverage (2022: 30, 2023: 33, 2024: 107). XLSX not posted.
- Redfin downloads 403. Census API needs a key; ACS and decennial load from summary/PL files without one.
- Decennial before 2010 and historical race counts: not loaded (NHGIS needs an account).
- Black history stories: MCAAHA not contacted (outreach needs owner approval).
- Zoning: county viewer only; no verified reusable feed.
