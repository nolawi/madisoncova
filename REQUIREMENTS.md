# Madison VA Watch: requirements

Source: the owner's Claude Code handoff (2026-11-29). This file is the long-form spec; `STATUS.md` is the short resume point.

## Authority and limits
> 2026-11-29: the owner switched hosting to a **private GitHub repository**. Read "GitLab" below as the
> equivalent GitHub feature: MR → pull request, pipeline → Actions workflow, protected branch → branch
> protection/ruleset, project access token → GITHUB_TOKEN or fine-grained token, Pages preview → CI artifact.
> Later the same day the owner approved a public site and moved everything into the public repo
> `nolawi/madisoncova`; the private repo was retired.

- One private GitLab.com project in the owner's personal namespace, display name **Madison VA Watch**, slug `madison-va-watch` (fallback `madison-va-real-estate-watch` if the slug belongs to something else). Pass explicit private visibility; verify namespace, URL and privacy before pushing.
- Allowed without asking: implement, CI, merge checks, scheduled data refresh, private preview, merging tested MRs in that project.
- Needs separate owner approval: public deployment, any charge, domain purchase, contacting county staff.
- Ask the owner only for one-time login, authorization or runner activation that cannot be done from the agent environment.

## Product
Search-friendly information site about **Madison County, Virginia** for buyers, residents and people considering a move: what actually sold, how the market is changing, what makes Madison historically and geographically distinctive.
- Use "Madison County, Virginia" in titles and metadata. County FIPS `51113` internally. ZIP coverage starts with `22727`; more ZIPs via configuration plus coverage checks.
- Always distinguish county boundary, postal ZIP, Census ZCTA and the Town of Madison.

### Release 1: recorded sales
- Route "What sold in Madison County, Virginia?" with a keyboard-accessible, filterable sales table: date, transaction price, acreage, parcel ID search, count, source. Filters: price, year, acreage. Filters persist in the URL. Map only if parcel joins and coverage pass validation; unmatched transactions stay searchable.
- Seed from the county's verified reassessment sales PDF (prefer underlying XLSX/CSV if available). Publish the minimum public fields. Raw source copies in restricted storage. Label as historical verified reassessment records with parsed date range, source date and import date. Verify coverage before countywide claims.
- Model transactions and parcel links separately. Group by county + instrument year + number. Validate consistent prices and flag exceptions. Missing instrument IDs: keep records, mark uncertainty. The $2.396M sale across seven parcel rows counts once and exposes its parcels.
- Vacant-land filter and land-only price per acre only after verifying reliable classification and usable acreage; bundled sales need accurate combined acreage. Unknown stays unknown. Keep recorded sales, assessed values and asking prices separate. Show totals and sample sizes.

### Release 2: market and ZIP pages
- Separate county and 22727 routes: market metrics, closed counts, inventory where coverage supports it, rolling/trailing views with explicit periods. Aggregate downloads only where reuse terms allow; show provider metric definitions. Skip thin data gracefully with a visible coverage label.
- Automated population, housing and Census data with vintage, geography, counts, ACS margins of error; distinguish estimates from enumerations. Links to active homes and land for sale (embedding listings/photos needs a feed with display rights).
- Crawlable HTML, descriptive titles, canonical URLs, sitemap for public deployment; preview stays private. Mobile tables, keyboard controls, text alternative to map-only information.

### Release 3: parcels and zoning
- Search address or parcel ID from verified sources; show parcel outline, mapped acreage, FEMA flood overlay, links to official county zoning and records.
- Zoning layer only after verifying Madison coverage and reuse rights; show overlay date and uncertainty; distinguish map indications from surveys, buildability and permits.
- Probe county GIS; document the preferred export schema and draft (not send) a request to the data owner.

### Release 4: local history and growth
- Pages for Black population history and historic homes/landmarks. Consistent race categories or marked definition changes; counts and shares; county vs ZIP; explain record gaps. Sourced stories from local historians and official registers. Review image use; do not publish sensitive site locations.
- Housing construction page if permit coverage suffices. Regional comparisons and tourism/cabin-price page only after the core release, with verified comparable data. Label hypotheses vs measured facts.

## Technical approach
- Simplest searchable static architecture: static TypeScript site (Astro), small generated datasets, client-side map, GitLab CI. Add a database only when justified. Source adapters independent of rendering.
- Reuse maintained packages; pin with lockfiles; keep attribution.

## Data refresh and operations
- One documented refresh command for developer machine, manual pipeline and scheduled pipeline. Machine-readable source config (owner, URL, expected schema, cadence, reuse status, geography).
- Per-run report: source status, row count, changes, data-through, last success. Timeouts, bounded retries, digest checks, idempotent imports, no overlapping publishes. Validate schema, ranges, grouping and minimum coverage before replacing snapshots. Keep last good data with visible stale status. Partial failures visible without blocking healthy sources.
- Separate "last checked" from "data through". Rebuild only on meaningful change. Routine updates use zero model tokens.
- Record when each source and dataset version was used; show provenance on pages; publish only reusable fields; confirm attribution before public release.

## GitLab delivery
- Protect default branch; require successful pipelines if permitted; project-scoped credentials for write/scheduling; no secrets in source, build output or MR logs.
- CI: reproducible install, lint/type checks, critical data tests, production build. MRs for all changes to main; auto-merge only for the intended, tested MR. Verify source commit, target and merged commit.
- Refresh: scheduled deterministic pipeline that opens an MR when snapshots change. Test scheduled identity and no-change behavior. Claude runs (manual or optional headless with turn/cost limits) are a separate entry point.
- Private preview if available; otherwise reproducible build and local preview command. Record settings needing owner action.

## Definition of done
1. A new clone can run documented setup, test, refresh and preview commands.
2. Release 1 shows real county data and the seven-parcel example as one transaction; tests cover missing instrument numbers, duplicate parcels, acreage edge cases and last-good refresh.
3. Verified sources refresh on demand and on schedule; a second identical run changes nothing; unverified feeds and missing ranges have clear fallbacks.
4. Verified mobile and desktop preview, accessible controls, source links; tested ZIP/county labeling, empty results and stale states.
5. For each release: MR and pipeline links, merged SHAs, launch steps, what refreshes automatically, remaining external dependencies.
