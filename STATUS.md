# Status

Last updated: 2026-11-29

## Hosting
Private GitHub repository https://github.com/nolawi/madison-va-watch (owner switched from GitLab on 2026-11-29). CI: `.github/workflows/ci.yml`; refresh:
`.github/workflows/refresh.yml`. One-time settings: `docs/OPERATIONS.md`.

## Last verified phase
Release 1 (recorded sales) verified locally: 204 county rows → 170 transactions, 22-909 ($2,396,000)
one sale with 7 parcels, parcel join 197/204 (96.6%), map shown. pytest, astro check + tsc, vitest,
build and Playwright smoke (desktop + mobile) pass.

## Public site
https://nolawi.github.io/madisoncova/ (public repo nolawi/madisoncova, branch gh-pages; see docs/OPERATIONS.md)

## PRs, runs, merged SHAs
- R1: https://github.com/nolawi/madison-va-watch/pull/1 (CI green: python-tests, web-checks, build), squash-merged as 56d856f
- R2: https://github.com/nolawi/madison-va-watch/pull/2 (CI green), squash-merged as c8892ee

## Release checklist
- [x] R1 sales route, filters in URL, parcel search, map (validated join), provenance, coverage label
- [x] R2 county market (ZHVI + trailing periods, closed counts), ZIP 22727 page, ACS with MOE, listing links
- [x] R3 parcel lookup (tax map ID; no addresses in open layer), mapped acreage, FEMA SFHA overlay + per-parcel indication, official links, county request draft (docs/COUNTY_DATA_REQUEST.md, not sent)
- [ ] R4 Black population history, landmarks, construction

## Source gaps
- County sales: PDF only, screened subset, uneven coverage (2022: 30, 2023: 33, 2024: 107). XLSX not posted.
- Redfin downloads 403. Census API needs a key (ACS falls back to summary files).
- Zoning: county viewer only; no verified reusable feed.
