# County data request (draft, not sent)

Outreach to county staff needs the owner's approval. This is a ready-to-send draft plus the export
schema the pipeline already accepts (`python3 -m pipeline.refresh --manual county_verified_sales=<file>`).

## What we probed (2026-11-29)
- Sales: only the 2025 reassessment "Verified Sale Data" PDF is posted. Its metadata says it was printed
  from an XLSX ("2025 Madison County Verified Sale Data for GIS Sale Layer"), so a spreadsheet exists.
- Zoning: the county's Zoning Map & Ordinances page points to the third-party GIS viewer
  (webgis.net). No downloadable zoning layer or reuse terms are published.
- Parcels: VGIN's statewide layer carries Madison parcels (updated 2026-05-08) but no addresses.

## Preferred export schema
**Sales** (CSV or XLSX, one row per parcel in a sale):
| Column | Example | Notes |
|---|---|---|
| map_id | 21-75A | tax map ID as used in GIS |
| sale_date | 2022-06-13 | ISO date |
| price | 2396000 | total consideration for the instrument |
| instrument_year | 2022 | |
| instrument_number | 909 | groups multi-parcel sales |
| acreage | 36.452 | assessed acreage |
| land_use_class | vacant / improved / ag | enables vacant-land filters and price per acre |
| validity_code | verified / excluded + reason | |
Current PDF columns (MRECNO, MAP-#, PRICE, MONTH, DAY, YEAR, INST. YR., INST. #, ACREAGE, ...) also import as-is.

**Zoning** (GeoJSON or shapefile): `district`, `overlay`, `ordinance_ref`, `effective_date`, plus terms allowing
public display with attribution.

## Draft email (to the Commissioner of the Revenue / Zoning & Planning)
> Subject: Request for the verified sales spreadsheet and zoning layer
>
> Hello,
>
> I run a free, non-commercial information site about Madison County housing that links back to county
> sources. The county's reassessment page posts the 2025 Verified Sale Data as a PDF. Would you be able to
> share the underlying spreadsheet (the PDF notes it came from an XLSX), and let me know whether updated
> sales lists will be published in the future?
>
> I'd also like to ask whether the zoning district layer shown in the county GIS can be shared as a
> download (GeoJSON or shapefile), and under what terms it may be displayed with attribution.
>
> Only the public fields would be shown (date, price, parcel ID, acreage, instrument number), with the county
> credited as the source and a link to the official pages.
>
> Thank you,
> [name]
