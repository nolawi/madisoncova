# Sources shortlist and verification log

Machine-readable configuration lives in `pipeline/sources.yaml` (what the pipeline downloads) and `src/content/sources.yaml` (every link the site shows). This file records what was verified, when, and what is still open. "Viewable" and "republishable" are different questions.

| Feature | Source | Verified 2026-11-29 | Open questions |
|---|---|---|---|
| Recorded sales | [County reassessment page](https://www.madisonco.virginia.gov/575/General-Reassessment), [2025 Verified Sale Data PDF](https://www.madisonco.virginia.gov/DocumentCenter/View/51835) | PDF downloads (6 pages, 204 parcel rows, 170 transactions, 2022-01-18 to 2024-12-27). PDF metadata title shows it was printed from an XLSX ("...for GIS Sale Layer"). Instrument year+number present on every row. 22-909 = $2,396,000 across 7 parcels. | Underlying XLSX not posted. No recurring feed. Coverage is a screened subset, sparse before Aug 2024. |
| Parcels | [VGIN Virginia Parcels FeatureServer](https://vginmaps.vdem.virginia.gov/arcgis/rest/services/VA_Base_Layers/VA_Parcels/FeatureServer/0) | 9,767 Madison parcels (FIPS 51113), LASTUPDATE 2026-05-08. PTM_ID decodes to county map IDs; 149 IDs are split across several features and are merged; 9,602 unique parcels; 197 of 204 sale parcels join (96.6%). | Attribution "VGIN"; cartographic use only. No address field in this layer. |
| Flood | [FEMA NFHL layer 28](https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28) | DFIRM 51113C, 108 special flood hazard polygons, latest panel effective 2020-09-18. | Public domain. Map indication only. |
| Zoning | [County WebGIS](https://www.webgis.net/va/Madison/), [Zoning Map & Ordinances](https://www.madisonco.virginia.gov/402/Zoning-Map-Ordinances) | County page sends users to the third-party GIS viewer; ordinance on Municode. | No verified reusable zoning feed or terms. Not displayed; links only. |
| Market | [Zillow Research](https://www.zillow.com/research/data/) ZHVI CSVs | County and ZIP files download (13.6 MB / 125 MB), updated 2026-11-16. | Zillow terms require attribution; ZHVI is a modeled value index, not sales. |
| Market | [Redfin Data Center](https://www.redfin.com/news/data-center/) | S3 tracker URLs return HTTP 403. | Disabled until a working download URL and terms are confirmed. |
| Census | ACS 5-year table-based summary files on www2.census.gov | Per-table files download without a key (~18 MB each). | api.census.gov now requires a key (keyless requests redirect to missing_key). |
| Census | [Decennial PL 94-171 state files](https://www.census.gov/programs-surveys/decennial-census/about/rdo/summary-files.html) on www2.census.gov | 2010 and 2020 Virginia zips download without a key; county record found via the geo file, P1/P2 read from segment 1. Black alone 1,302 (2010) and 1,065 (2020). | No ZCTA level in PL files. 2000 and earlier not loaded (NHGIS needs an account). 2020 coding change for write-ins. |
| Permits | [Census Building Permits Survey](https://www2.census.gov/econ/bps/County/) | Annual county files reachable. | County coverage is imputed for some years; label it. |
| Historic sites | [County Historic Sites & Landmarks](https://www.madisonco.virginia.gov/623/Historic-Sites-Landmarks), [Virginia DHR registers](https://www.dhr.virginia.gov/historic-registers/) | County page curated into `data/manual/places/landmarks.yaml`. DHR list loads dynamically and could not be parsed. | Text facts only, no images, no coordinates. Register status not stated until checked in DHR. |
| Black history | Madison County African American Historical Association | Not yet contacted; outreach needs owner approval. | Stories must be sourced and permissioned. |
| Listings | LandWatch Madison County, Bright MLS display policy, ATTOM | Links only. | Embedding listings or photos needs a feed with display rights and pricing review. |
| Metro home values | [Zillow ZHVI, metro](https://www.zillow.com/research/data/) | Pipeline source `zillow_zhvi_metro` (Washington DC, Charlottesville and Richmond metros) to `market_metro.json`. | Attribution required, same terms as the county ZHVI. |
| Real estate tax rates | [Virginia Tax, TY 2025 local tax rates](https://tax.ur.virginia.gov/sites/default/files/inline-files/2025-local-tax-rates.pdf) | Hand-entered once a year in `data/manual/compare.yaml`. | Public government data; nominal rates only. |
| Distances | [Census Gazetteer Files](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html) | Place internal points in `data/manual/compare.yaml`; straight-line miles computed at build. | Public domain. Not driving routes. |

## Reuse candidates (chosen)
- **Astro** 7 static site (MIT). **MapLibre GL JS** 5 (BSD-3) with no commercial basemap. **yaml** (ISC).
- **pdfplumber** (MIT) for the county PDF; **openpyxl** (MIT) for a future county XLSX; **PyYAML** (MIT).
- **Vitest** (MIT), **pytest** (MIT), **Playwright** (Apache-2.0) for smoke tests. TanStack Table not needed at ~200 rows.
