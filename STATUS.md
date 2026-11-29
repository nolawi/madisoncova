# Status

Last updated: 2026-11-29

## Hosting
Private GitHub repository (owner switched from GitLab on 2026-11-29). Repo URL: (pending, being
created in a separate thread from the git bundle). CI: `.github/workflows/ci.yml`; refresh:
`.github/workflows/refresh.yml`. One-time settings: `docs/OPERATIONS.md`.

## Last verified phase
Release 1 (recorded sales) verified locally: 204 county rows → 170 transactions, 22-909 ($2,396,000)
one sale with 7 parcels, parcel join 197/204 (96.6%), map shown. pytest, astro check + tsc, vitest,
build and Playwright smoke (desktop + mobile) pass.

## PRs, runs, merged SHAs
(fill in after the first push)

## Release checklist
- [x] R1 sales route, filters in URL, parcel search, map (validated join), provenance, coverage label
- [ ] R2 county market, ZIP 22727, Census
- [ ] R3 parcel lookup, flood overlay, zoning links, county export request draft
- [ ] R4 Black population history, landmarks, construction

## Source gaps
- County sales: PDF only, screened subset, uneven coverage (2022: 30, 2023: 33, 2024: 107). XLSX not posted.
- Redfin downloads 403. Census API needs a key (ACS falls back to summary files).
- Zoning: county viewer only; no verified reusable feed.
