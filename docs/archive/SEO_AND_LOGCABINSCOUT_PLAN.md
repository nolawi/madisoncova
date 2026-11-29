# SEO plan and move under Log Cabin Scout

Written 2026-11-29. This is a plan, not a record of finished work. Backlog items live as GitHub issues in this
repository (labels `seo`, `migration`, `data`, `logcabinscout`); this file explains the order and the reasons.

## Decision recorded

Madison VA Watch becomes a side project of **Log Cabin Scout** (https://logcabinscout.com/, repository
`nolawi/logcabinscout`, GitHub Pages, domain registered at GoDaddy). The owner wrote the future address as
"madisoncova.logcabin.va"; read as the subdomain **https://madisoncova.logcabinscout.com/**. The owner confirmed it
is a subdomain of Log Cabin Scout.

Why a subdomain fits: both sites stay separate repositories and separate GitHub Pages deployments, no proxy or
monorepo is needed, and the existing Search Console **domain property** for `logcabinscout.com` (verified by DNS
TXT on 2026-11-28) already covers every subdomain, so no new verification is required.

Until the DNS step happens, the canonical host stays https://nolawi.github.io/madisoncova/. Nothing in this plan
buys domains, changes DNS or adds recurring cost; those steps are marked **Owner**.

## Where SEO stands today (checked in `src/layouts/Base.astro`, `astro.config.mjs`, deploy.yml)

Good already:
- Unique, descriptive `<title>` and meta description on every page; self-referencing canonical; `trailingSlash:
  'always'`, so one URL per page.
- `@astrojs/sitemap` emits `sitemap-index.xml`; `robots.txt` points to it on public builds and blocks previews
  (`PUBLIC_INDEXABLE`).
- Static HTML with real content (tables, text) rather than an empty JS shell.

Gaps:
1. No social image (`og:image`), no `og:site_name`, no Twitter card tags; links shared on social show no preview.
2. No structured data (JSON-LD) at all.
3. The brand string "Madison VA Watch" does not mention Log Cabin Scout and titles have no consistent suffix.
4. No links between this site and logcabinscout.com in either direction.
5. No breadcrumbs; the history and data pages have few links back into related pages.
6. No automated SEO check in CI (Log Cabin Scout has `scripts/check-seo.mjs`; reuse the idea).
7. Thin coverage of the topics people search for around Madison County: wineries, historic homes, log cabins,
   Shenandoah National Park history, towns and communities. The deeper-data issues address this.

## Phase 1: on-page SEO on the current host (no owner action needed)

| Step | What | Done when |
|---|---|---|
| 1.1 | Title template and site name | Every page title ends with one consistent suffix (proposal: `· Madison County, VA, from Log Cabin Scout`); `og:site_name` set; header says "Madison County, VA" with "a Log Cabin Scout guide" beneath. Owner can veto the wording on the issue. |
| 1.2 | Social cards | 1200×630 `og:image` (one site default, optional per-section images built from own charts/maps, no third-party photos), `twitter:card=summary_large_image`, `og:locale`. |
| 1.3 | JSON-LD | `WebSite` + `Organization` (publisher = Log Cabin Scout, `sameAs` logcabinscout.com and Instagram), `BreadcrumbList` on every inner page, `Dataset` on data-backed pages (market, sales, census, permits) with `license`/`isBasedOn` pointing at the named public source, `Place`/`AdministrativeArea` for Madison County (FIPS 51113, `containedInPlace` Virginia), `LandmarksOrHistoricalBuildings` for curated landmarks. No ratings, offers or claims of rich-result eligibility. |
| 1.4 | Breadcrumbs and internal links | Visible breadcrumbs matching the JSON-LD; each history/data page links to 2–4 related pages; home page links every section. |
| 1.5 | SEO check in CI | A build-time check (added to the `build` job) fails on: missing or duplicate titles/descriptions, description outside ~70–160 chars, canonical not on `PUBLIC_SITE_URL`, invalid JSON-LD, sitemap missing an indexable page, `noindex` on a public build. |
| 1.6 | Content depth | New pages from the data backlog (facts, wineries, historic homes, log cabins, SNP history, communities). Each page must carry original summaries and citations; no thin auto-generated pages. |

## Phase 2: link the two sites (Log Cabin Scout changes need the owner's go-ahead in that repo)

- **This site → Log Cabin Scout:** footer "Part of Log Cabin Scout" link; a "Log cabins for sale" link in the
  header; on the log-cabin pages, link to Log Cabin Scout listings in Virginia.
- **Log Cabin Scout → this site:** a footer or "Guides" link to the Madison County guide; on any listing located in
  Madison County (or neighbouring Greene, Orange, Culpeper, Rappahannock, Page), a "Local guide: Madison County, VA"
  link. Add the guide to Log Cabin Scout's `Organization`/`WebSite` JSON-LD only as a related page, not as a
  listing.
- Use plain links with descriptive anchor text. No reciprocal-link blocks, no `nofollow` between the two sites.
- Shared brand: reuse Log Cabin Scout's cabin mark and colours for the favicon and social image (files in that
  repo under `public/brand/`), so both read as one brand.

## Phase 3: move to madisoncova.logcabinscout.com

Order matters: GitHub serves the old URL as a redirect once the custom domain is set, so the switch is a single
release.

1. **Owner (GoDaddy, DNS for logcabinscout.com):** add `CNAME  madisoncova  →  nolawi.github.io` (TTL 1 hour).
   Leave the apex, `www`, MX and the Search Console TXT record untouched. No purchase needed.
2. **Code PR (this repo):**
   - add `public/CNAME` containing `madisoncova.logcabinscout.com` (deploy.yml force-pushes `dist/` to
     `gh-pages`, so the file must ship in every build or GitHub drops the custom domain);
   - in `deploy.yml` set `PUBLIC_SITE_URL=https://madisoncova.logcabinscout.com` and `PUBLIC_BASE_PATH=/`;
   - update README, STATUS.md and docs/OPERATIONS.md to the new host;
   - run the SEO check against the new origin (canonical, sitemap and robots all on the subdomain).
3. **Owner (repo Settings → Pages):** set Custom domain to `madisoncova.logcabinscout.com`, wait for the
   certificate, then tick "Enforce HTTPS". (The cloud session cannot write Pages settings.)
4. **Verify:** `https://madisoncova.logcabinscout.com/` loads with HTTPS; `https://nolawi.github.io/madisoncova/`
   and a deep link such as `/madisoncova/history/landmarks/` redirect (301) to the same path on the subdomain;
   `robots.txt` and `sitemap-index.xml` list only subdomain URLs; page source canonicals use the subdomain.
5. **Search Console:** under the existing `logcabinscout.com` domain property, submit
   `https://madisoncova.logcabinscout.com/sitemap-index.xml` and inspect the home page. If the old github.io URLs
   were indexed, they drop out as Google follows the redirects; no change-of-address tool is needed for a
   github.io host.
6. **Log Cabin Scout:** add the links from Phase 2 pointing at the subdomain (never at github.io).

Rollback: remove the custom domain in Pages settings and revert the code PR; the github.io URL serves again.

## Phase 4: measure (low cost)

- Search Console only at first (free). Track impressions and clicks for the subdomain with the "Page" filter.
- If analytics are wanted, pick one cookieless option shared with Log Cabin Scout's LCS-17 item; no paid service
  by default.

## Data rules that apply to every new dataset

- Each fact, place or home has at least one citable source URL and a verification status (`verified`,
  `needs-check`). Unverified items are not published.
- Record reuse terms per source in `SOURCES.md`: federal works (NPS, NRHP nomination forms, Library of Congress
  HABS/HAER, USGS) are generally public domain, but photos inside them can carry other rights; state and
  private sites (Virginia DHR, Virginia Wine, winery sites, historical societies) need their terms checked before
  copying anything beyond facts. Write original summaries; link out instead of copying text or photos.
- Private homes: show the historic name, era and register status, but do not publish owner names, and do not
  encourage visits to private property. Point to public viewing only where it is allowed.
- Coordinates come from a public register or are placed at the level of precision the source gives. Do not
  geocode private addresses more precisely than the source.
- Keep a stable `id` per place so Log Cabin Scout can reference the same records (see the shared places model
  issue).
