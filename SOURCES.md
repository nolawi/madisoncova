# Sources

What each source is used for, when it was checked, how we may reuse it, and what it does not cover. "Viewable" and
"republishable" are different questions: an entry says so when we may only link.

The settings are elsewhere: `pipeline/sources.yaml` holds what the pipeline downloads, and `src/content/sources.yaml`
holds every link the site shows. Add an entry here for each new source.

- [Sales](#sales)
- [Parcels, flood and zoning](#parcels-flood-and-zoning)
- [Home values and market](#home-values-and-market)
- [Census, population and services](#census-population-and-services)
- [Permits and building costs](#permits-and-building-costs)
- [Taxes](#taxes)
- [Places, history and growth cases](#places-history-and-growth-cases)
- [Maps, areas and drive times](#maps-areas-and-drive-times)
- [Looked for and not available](#looked-for-and-not-available)

## Sales

**Madison County verified sales.** [2025 Verified Sale Data PDF](https://www.madisonco.virginia.gov/DocumentCenter/View/51835),
from the county [reassessment page](https://www.madisonco.virginia.gov/575/General-Reassessment).
- Checked: 2026-11-29. Used for: every individual sale on the site (170 sales over 204 parcel rows, 2022-01-18 to
  2024-12-27).
- Limits: a screened subset of deeds, sparse before August 2024. One deed can cover several parcels (22-909 is
  $2,396,000 across 7). The PDF was printed from a spreadsheet the county has not posted. No recurring feed.

**Redfin.** [Data Center](https://www.redfin.com/news/data-center/downloads/), monthly county CSV files.
- Checked: 2026-12-22. Used for: homes sold and median sale price by month in Madison (143 sales in 2025), Greene (337)
  and Rappahannock (83), in `closed_sales.json`.
- Terms: "Data may be used for non-commercial purposes only, with attribution to Redfin." The owner confirmed the site
  is not commercial (2026-12-22).
- Limits: mostly MLS data, and it counts differently from the county's list, so the two are never joined. ZIP rows look
  like rolling three-month figures and are not loaded. The older tracker files return HTTP 403.

## Parcels, flood and zoning

**Virginia parcels (VGIN).** [Virginia Parcels FeatureServer](https://vginmaps.vdem.virginia.gov/arcgis/rest/services/VA_Base_Layers/VA_Parcels/FeatureServer/0).
- Checked: 2026-11-29 (Madison, layer updated 2026-05-08), 2026-12-22 (Greene).
- Used for: Madison's 9,602 parcels (FIPS 51113). `PTM_ID` decodes to county map IDs; 149 IDs are split over several
  features and are merged. 197 of the 204 sale parcels match (96.6%).
- Greene (FIPS 51079, for Stanardsville and Lydia, 22973; 11,899 features, plain IDs such as `57-7-5`) is available but not loaded: the parcel lookup is
  Madison only (#231). Lots for sale there are checked one at a time with `python3 -m pipeline.lot_check`. Listing map
  pins there can be miles off.
- Terms: attribution "VGIN"; cartographic use only.
- Limits: no address field in this layer.

**FEMA flood zones.** [National Flood Hazard Layer 28](https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28).
- Checked: 2026-11-29. Used for: flood zones on the parcel lookup (DFIRM 51113C, 108 special flood hazard polygons,
  latest panel effective 2020-09-18).
- Terms: public domain.
- Limits: a map indication only, not a flood determination.

**Slope.** [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program), 1/3 arc-second (about 10 m) tile n39w079.
- Checked: 2026-12-27 (tile published 2025-05-12). Used for: the share of each parcel under 15% slope on the parcel
  lookup (9,483 parcels; 148 under about a quarter acre have no figure).
- Terms: public domain.
- Limits: a map indication, not a site evaluation.

**Septic soils.** [USDA NRCS Web Soil Survey](https://websoilsurvey.nrcs.usda.gov/app/), survey area VA113, read through
[Soil Data Access](https://sdmdataaccess.sc.egov.usda.gov/).
- Checked: 2026-12-27 (survey saved 2026-08-25). Used for: the share of each parcel rated very, somewhat or not limited
  for septic tank absorption fields (9,613 of 9,631 parcels). No soil in the county is rated "not limited".
- Terms: public domain.
- Limits: a map indication, not a site evaluation. Each map unit takes the rating that covers most of it. Rock land and
  water have no rating.

**Zoning.** [Zoning Map & Ordinances](https://www.madisonco.virginia.gov/402/Zoning-Map-Ordinances) and the
[County WebGIS](https://www.webgis.net/va/Madison/).
- Checked: 2026-11-29. Used for: links only. The ordinance is on Municode.
- Limits: no verified reusable zoning feed or terms, so districts are not shown on our maps.

**Buyer's checklist offices.** VOF, DCR Conservation Lands, VDH (wells and septic, Rappahannock-Rapidan district), VDOE
School Quality Profiles, Madison County Public Schools.
- Checked: 2026-11-30, all load. Used for: links only; no data copied.

## Home values and market

**Zillow Home Value Index (ZHVI).** [Zillow Research](https://www.zillow.com/research/data/), county, ZIP and metro CSV files.
- Checked: 2026-11-29 (files updated 2026-11-16). Used for: typical home value by county, for the ZIPs we cover, and for
  the Washington DC, Charlottesville and Richmond metros (`zillow_zhvi_metro`, `market_metro.json`).
- Terms: attribution required.
- Limits: a modeled value index, not sales.

**Listings.** LandWatch Madison County, Bright MLS display policy, ATTOM.
- Checked: 2026-11-29. Used for: links only.
- Limits: embedding listings or photos needs a feed with display rights and a pricing review.

## Census, population and services

**American Community Survey, 5-year.** Table-based summary files on www2.census.gov.
- Checked: 2026-11-29. Used for: population and housing estimates. Files download without a key; api.census.gov now
  requires one.

**Broadband subscriptions.** ACS table B28002, same files (`acs5_broadband`).
- Checked: 2026-11-29. Used for: share of households with a subscription, 2021 to 2024 vintages (Madison 79.7% in
  2017-2021, 85.2% in 2020-2024).
- Limits: subscriptions, not availability. Starts with the 2021 vintage, and neighboring 5-year periods overlap.

**Broadband availability.** [FCC National Broadband Map](https://broadbandmap.fcc.gov/) through
[US Internet Map's Virginia county table](https://usinternetmap.com/virginia/).
- Checked: 2026-12-11. Used for: wired 100/20 Mbps or better at 94.0% of serviceable locations in Madison County, as of
  2026-06-30 (FCC revision 2026-11-10).
- Terms: [CC BY 4.0 compilation](https://usinternetmap.com/data/), credited on the card.
- Limits: county figure only. No FCC Location Fabric records used.

**Decennial census.** [PL 94-171 state files](https://www.census.gov/programs-surveys/decennial-census/about/rdo/summary-files.html).
- Checked: 2026-11-29. Used for: 2010 and 2020 counts by race (Black alone 1,302 and 1,065).
- Limits: no ZIP level (ZCTA). 2000 and earlier are not loaded (NHGIS needs an account). The 2020 coding of write-in
  answers changed.

**County population estimates.** [Census Bureau](https://www.census.gov/programs-surveys/popest.html), 2025 vintage.
- Checked: 2026-12-22. Used for: Madison, Greene and Rappahannock compared by one method (`population_region.json`).
- Terms: public domain.
- Limits: Madison's 2025 figure (14,237) differs from Weldon Cooper's below (14,012); the growth page says so.

**Virginia population estimates and projections.** Weldon Cooper Center
[estimates](https://www.coopercenter.org/virginia-population-estimates) and
[projections](https://www.coopercenter.org/virginia-population-projections).
- Checked: 2026-12-12. Used for: Madison's 13,837 (Census), 14,012 (July 2025), 14,060 (2030) and 14,496 (2040). The
  projections are the July 2025 vintage; figures are rounded to whole people.
- Terms: the pages give citation wording. Use single county figures with attribution and a link to the workbook. No
  workbook, methodology text or graphics are republished.
- Upkeep: update each workbook URL and release date in the configuration when a new vintage is posted.

**Public schools.** [VDOE School Quality Profile](https://schoolquality.virginia.gov/divisions/madison-county-public-schools).
- Checked: 2026-12-11. Used for: fall 2025 membership (1,572) and four schools, all fully accredited.
- Terms: [VDOE](https://schoolquality.virginia.gov/terms-conditions) limits material downloads to noncommercial use.
  Cite single facts in our own words and link to the profile.

## Permits and building costs

**Census Building Permits Survey.** [Annual and monthly county files](https://www2.census.gov/econ/bps/County/).
- Checked: 2026-11-29 (annual), 2026-12-01 (neighbors), 2026-12-22 (this year so far).
- Used for, all in `permits.json`: new homes by year in Madison; single-family houses and declared value in Culpeper,
  Greene, Orange, Rappahannock and Virginia (`compare`); and the current year so far beside the same months a year
  earlier (`ytd`, from `co{yy}{mm}y.txt`).
- Limits: some county years are imputed; label them. Values are declared, not final cost. The Virginia total mixes
  reported and imputed localities (share shown). Months can be revised, and the newest monthly file can answer with an
  error page, so the pipeline uses the newest file that is real data.

**Construction price index.** Census [price indexes of new single-family houses under construction](https://www.census.gov/construction/cpi/index.html),
[XLSX](https://www.census.gov/construction/nrs/xls/price_uc_cust.xlsx).
- Checked: 2026-12-01. Used for: restating permit values in today's dollars (`build_prices.json`, yearly average of the
  Fisher index, 2005 = 100).
- Terms: public domain.
- Limits: a national index, not Virginia. BLS (CPI) and FRED are not reachable from the build environment.

**Permit fees for a new house.** [County fee schedule](https://www.madisonco.virginia.gov/DocumentCenter/View/2418) (updated
07/2026), [12VAC5-620-70](https://law.lis.virginia.gov/admincode/title12/agency5/chapter620/section70/) (well and septic),
[24VAC30-151-710](https://law.lis.virginia.gov/admincode/title24/agency30/chapter151/section710/) (driveway).
- Checked: 2026-12-25, entered by hand in `src/content/allows.yaml`.
- Terms: public fee schedules.
- Limits: [REC](https://myrec.coop/new-construction) quotes a new power line only after a site visit, and no public source
  gives well, septic or driveway construction costs, so the site says to get quotes.

## Taxes

**County tax rates.** [Virginia Tax, TY 2025 local tax rates](https://tax.ur.virginia.gov/sites/default/files/inline-files/2025-local-tax-rates.pdf).
- Used for: the rate comparison by county, entered by hand once a year in `data/manual/compare.yaml`.
- Terms: public government data.
- Limits: nominal rates only.

**Madison's rate and land use program.** [County tax rates by year](https://www.madisonco.virginia.gov/577/Local-Historical-Tax-Rates),
[Land Use Deferral Program](https://www.madisonco.virginia.gov/576/Land-Use-Deferral-Program).
- Checked: 2026-12-25. Used for: the 2026 rate ($0.53) and the program rules: 5 acres (farm, horticulture) or 20 acres
  (forest) to enroll; roll-back covers the current year and up to five before it. In `data/manual/compare.yaml`
  `home_tax` and `src/content/land.yaml` `taxes`.
- Terms: public record, restated.
- Limits: these pages do not give enrolled acreage.

## Places, history and growth cases

**Historic sites.** [County Historic Sites & Landmarks](https://www.madisonco.virginia.gov/623/Historic-Sites-Landmarks) and
[Virginia DHR registers](https://www.dhr.virginia.gov/historic-registers/).
- Checked: 2026-11-29. Used for: `data/manual/places/landmarks.yaml` and `historic-register.yaml`.
- Terms: facts in our own words; no images and no coordinates from these pages.
- Limits: the DHR list loads dynamically and could not be parsed. Register status is not stated until checked in DHR.

**Black history.** Madison County African American Historical Association.
- Not contacted yet; outreach needs the owner's approval. Stories must be sourced and permissioned.

**Winery and brewery points.** [VGIN Virginia Address Points](https://vginmaps.vdem.virginia.gov/arcgis/rest/services/VA_Base_Layers/VA_Address_Points/FeatureServer/0).
- Checked: 2026-12-22. Used for: the six street addresses in `data/manual/places/wineries.yaml`, looked up by hand
  (`FIPS='51113'`, `FULLADDR`).
- Terms: attribution "VGIN".
- Limits: a point can be the driveway or a building, not always the tasting room door.

**Growth next door.** Greene County [committee packets](https://www.greenecountyva.gov/DocumentCenter/View/929/RAC-Agenda--Packet-12102026)
and Board minutes; Rappahannock County [density guidance](https://cms9files.revize.com/rappahannockva/231005%20Rappahannock%20County%20Subdivision%20and%20Zoning%20Max%20Density%20Guidance.pdf).
- Checked: 2026-12-22, entered by hand in `src/content/growth-nearby.yaml`. The Board minutes are read from a public copy
  at meetings.cvilledata.org.
- Terms: facts restated with a link and the document's date.

## Maps, areas and drive times

The Census road, place and boundary data here is public domain.

**Area outlines.** [2020 ZCTA boundaries 1:500k](https://www2.census.gov/geo/tiger/GENZ2020/shp/cb_2020_us_zcta520_500k.zip) and
[TIGER/Line 2024 Virginia places](https://www2.census.gov/geo/tiger/TIGER2024/PLACE/tl_2024_51_place.zip).
- Checked: 2026-11-30. Used for: ZIP 22727 and the Town of Madison (GEOID 5148488) in `data/published/areas.geojson`.
- Limits: ZCTAs approximate postal ZIPs, and the outline is generalized, so a parcel on the edge may land on the wrong
  side. TIGERweb REST is not reachable from the build environment.

**Distances.** [Census Gazetteer Files](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html).
- Used for: place points in `data/manual/compare.yaml`.
- Limits: straight-line miles, not driving routes.

**Drive times to town.** [TIGER/Line 2024 roads, Madison County](https://www2.census.gov/geo/tiger/TIGER2024/ROADS/tl_2024_51113_roads.zip).
- Checked: 2026-11-30. Used for: estimated minutes to the Town of Madison for 9,301 of 9,602 parcels
  (`pipeline/drive_times.py`).
- Limits: an estimate at fixed typical speeds by road class, not a routing service or live traffic, and labeled so on
  the site. OSRM and Valhalla public routers are not reachable from the build environment.

**Drive times to cities and park entrances.** [TIGER/Line roads](https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html),
[Gazetteer centers](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html) and
[NPS entrance directions](https://www.nps.gov/shen/planyourvisit/directions.htm).
- Checked: 2026-12-12. Used for: six city points and four public Skyline Drive entrances, from Madison and Criglersville.
- Limits: fixed-speed estimates over an undirected 2024 network, without live conditions. Criglersville stands for one
  Blue Ridge starting point.

## Looked for and not available

Check here before searching again.

| What | Checked | Result |
|---|---|---|
| Madison sales after 2024 | 2026-11-30, then monthly by `pipeline/sales_watch.py` | The county's [reassessment](https://www.madisonco.virginia.gov/575/General-Reassessment) and [Real Estate](https://www.madisonco.virginia.gov/574/Real-Estate) pages post nothing newer; reassessments run every six years, last in 2025. The state's [2025 Assessment/Sales Ratio Study](https://tax.am.virginia.gov/sites/default/files/inline-files/2025%20ASRS%20Report.pdf) counts 186 fair-market Madison sales in tax year 2025 (median assessment ratio 91.7%) but lists none. Single sales would need the clerk's land records or a paid feed; neither is reusable here. |
| Rappahannock parcels (Sperryville, 22740) | 2026-12-21 | None free. VGIN has 0 features for FIPS 51157, and the tax maps were paper as of 2015 ([Rappahannock News](https://www.pressreader.com/usa/rappahannock-news/20150820/281608124174805)). Paid copies exist (Regrid, ReportAll). `parcels: null` in `pipeline/sources.yaml` `region`; lots are placed by their listing's map pin. |
| Rappahannock sales (Sperryville, 22740) | 2026-12-21 | No per-sale list found. Virginia Tax's [ratio study](https://www.tax.virginia.gov/sites/default/files/inline-files/2023-assessment-sales-ratio-study.pdf) has county ratios only, and broker reports (such as Long & Foster Market Minute) are not reusable. Zillow values and Census figures for ZIP 22740 are loaded instead. |
| A reusable zoning layer | 2026-11-29 | Only the county's third-party viewer. |
| FCC broadband map, direct download | 2026-11-29 | Not reachable from the build environment; a licensed compilation is used instead. |
