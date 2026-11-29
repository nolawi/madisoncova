# Handoff for the Log Cabin Scout project: Madison County, VA guide

Copy this note into the Log Cabin Scout repository (suggested path `docs/project/madisoncova.md`, plus one line in
`docs/project/HANDOFF.md` and a backlog row) so work there knows about this site. Written 2026-11-29.

## What it is

An independent information site about Madison County, Virginia: verified home and land sales, market trends,
ZIP 22727, parcel lookup with flood zones, Census data and local history (Black population history, landmarks,
building permits). It is now a **side project of Log Cabin Scout** and will grow into wineries, historic homes,
log cabins and log cabin maps for the county.

- Repository: https://github.com/nolawi/madisoncova (public; Astro static site, Python data pipeline, CI, weekly
  data refresh, GitHub Pages from `gh-pages`).
- Live now: https://nolawi.github.io/madisoncova/
- Future host: **https://madisoncova.logcabinscout.com/** (subdomain of this site's domain; not live yet).
- Plan: `docs/SEO_AND_LOGCABINSCOUT_PLAN.md` in that repository.
- Backlog: GitHub issues in that repository, labels `seo`, `migration`, `data`, `logcabinscout`:
  https://github.com/nolawi/madisoncova/issues

## What Log Cabin Scout needs to do (owner-approved work only)

1. **DNS (owner, GoDaddy):** add `CNAME madisoncova → nolawi.github.io`. Nothing else in DNS changes; no purchase.
2. **Search Console:** the existing `logcabinscout.com` domain property already covers the subdomain. After the move,
   submit `https://madisoncova.logcabinscout.com/sitemap-index.xml` there.
3. **Links from Log Cabin Scout to the guide:** a footer or "Guides" link; on listings in Madison County and its
   neighbours (Greene, Orange, Culpeper, Rappahannock, Page), a "Local guide: Madison County, VA" link. Plain
   links with descriptive text; never link the github.io address.
4. **Brand:** the guide will reuse the cabin mark and colours from `public/brand/` for its favicon and social image.
5. **Shared place records:** log cabins and historic homes in the guide will carry stable IDs and source links so
   Log Cabin Scout listings can point at them (and vice versa) without copying data.

## Rules carried over

- No domain purchases, DNS changes, paid services or county/organisation outreach without the owner's explicit
  approval.
- Every published fact needs a source; reuse terms are recorded per source. Federal sources (NPS, NRHP, Library of
  Congress, USGS) are generally public domain; state, winery and society sites need their terms checked; write
  original summaries and link out.
- No owner names or private-home details beyond what a public register publishes.
