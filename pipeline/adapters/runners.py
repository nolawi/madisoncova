"""Source runners: fetch -> digest check -> parse -> validate -> publish."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from .. import common as c
from . import county_sales
from .registry import Context, adapter, publish, unchanged_digest

SALES_PARSER = "sales-v2"


@adapter("county_verified_sales")
def run_sales(ctx: Context) -> dict[str, Any]:
    if ctx.manual_path:
        data = Path(ctx.manual_path).read_bytes()
        suffix = Path(ctx.manual_path).suffix.lower()
        c.cache_raw(ctx.source_id, data, suffix)
    else:
        data = ctx.get(ctx.cfg["url"], ".pdf", timeout=90)
        suffix = ".pdf"
    digest = c.sha256_bytes(data)
    prev = unchanged_digest("sales", digest, SALES_PARSER)
    if prev:
        return {"status": "unchanged", "rows": prev["rows"], "data_through": prev["data_through"]}

    if suffix in (".xlsx", ".xlsm"):
        rows, info = county_sales.parse_xlsx(data)
    else:
        if not data.startswith(b"%PDF"):
            raise county_sales.SchemaError("payload is not a PDF")
        rows, info = county_sales.parse_pdf(data)
    fips = ctx.county["fips"]
    txs = county_sales.build_transactions(rows, fips)
    errors = county_sales.validate(rows, txs, min_rows=int(ctx.cfg.get("min_rows", 1)))
    if errors:
        raise county_sales.SchemaError("; ".join(errors))
    summary = county_sales.summarize(txs, rows)
    meta = {
        "dataset": "sales",
        "parser_version": SALES_PARSER,
        "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"],
        "source_url": ctx.cfg["url"],
        "landing_page": ctx.cfg.get("landing_page"),
        "source_date": info.get("source_date"),
        "county_fips": fips,
        "geography": "Madison County, Virginia (county boundary)",
        "label": "Historical verified reassessment sales",
        "rows": summary["row_count"],
        "data_from": summary["date_min"],
        "data_through": summary["date_max"],
        "summary": summary,
        "coverage_note": (
            "Sales the county reassessor verified for the 2025 general reassessment. This is a "
            "screened subset of recorded deeds, not every transfer, and coverage is uneven by month."),
    }
    changed, prev_meta = publish("sales", {"meta": meta, "transactions": txs},
                                 source_ids=[ctx.source_id], source_digest=digest)
    changes = {}
    if prev_meta:
        changes = {"transactions": summary["transaction_count"] - prev_meta.get("summary", {}).get("transaction_count", 0)}
    return {"status": "updated" if changed else "unchanged", "rows": summary["row_count"],
            "data_through": summary["date_max"], "changes": changes}


# ---------------------------------------------------------------- parcels (VGIN)
from . import parcels as parcel_mod  # noqa: E402
import json as _json  # noqa: E402
import urllib.parse as _up  # noqa: E402

PARCEL_PARSER = "parcels-v3"


def _arcgis_pages(ctx: Context, base: str, params: dict[str, str], page: int = 2000) -> bytes:
    """Fetch every page of an ArcGIS query as one GeoJSON payload (bytes, deterministic)."""
    feats: list[Any] = []
    offset = 0
    while True:
        q = {**params, "resultOffset": str(offset), "resultRecordCount": str(page), "f": "geojson"}
        raw = c.fetch(f"{base}/query?{_up.urlencode(q)}", timeout=120)
        d = _json.loads(raw)
        if "error" in d:
            raise c.FetchError(f"ArcGIS error: {d['error']}")
        got = d.get("features", [])
        feats.extend(got)
        if not got or not (d.get("exceededTransferLimit") or d.get("properties", {}).get("exceededTransferLimit")):
            break
        offset += len(got)
        if offset > 100_000:
            raise c.FetchError("runaway paging")
    feats.sort(key=lambda f: _json.dumps(f.get("properties"), sort_keys=True))
    return _json.dumps({"type": "FeatureCollection", "features": feats}, sort_keys=True).encode()


def _cached_or_fetch(ctx: Context, suffix: str, fetcher) -> bytes:
    if ctx.offline:
        return ctx.get("", suffix)
    data = fetcher()
    c.cache_raw(ctx.source_id, data, suffix)
    return data


@adapter("vgin_parcels")
def run_parcels(ctx: Context) -> dict[str, Any]:
    fips = ctx.county["fips"]
    data = _cached_or_fetch(ctx, ".geojson", lambda: _arcgis_pages(ctx, ctx.cfg["url"], {
        "where": f"FIPS='{fips}'", "outFields": "PTM_ID,PARCELID,LASTUPDATE", "outSR": "4326",
        "maxAllowableOffset": "0.00003", "geometryPrecision": "5", "orderByFields": "OBJECTID"}))
    # The sales join is part of this dataset, so a sales change also invalidates it.
    sales_meta = (c.read_json(c.PUBLISHED / "sales.json") or {}).get("meta", {})
    sales_key = f"{sales_meta.get('source_sha256')}:{sales_meta.get('parser_version')}".encode()
    flood_meta = (c.read_json(c.PUBLISHED / "flood.json") or {}).get("meta", {})
    flood_key = f"{flood_meta.get('source_sha256')}:{flood_meta.get('parser_version')}".encode()
    digest = c.sha256_bytes(data + b"|" + sales_key + b"|" + flood_key)
    prev = unchanged_digest("parcels", digest, PARCEL_PARSER)
    if prev:
        return {"status": "unchanged", "rows": prev["rows"], "data_through": prev["data_through"]}
    fc = _json.loads(data)
    feats = fc["features"]
    if len(feats) < int(ctx.cfg.get("min_rows", 1)):
        raise ValueError(f"only {len(feats)} parcels (< {ctx.cfg.get('min_rows')})")
    updates = [f["properties"].get("LASTUPDATE") for f in feats if f["properties"].get("LASTUPDATE")]
    import datetime as _dt
    last_update = _dt.datetime.fromtimestamp(max(updates) / 1000, _dt.timezone.utc).date().isoformat() if updates else None
    geo, index = parcel_mod.build(feats)
    sales = c.read_json(c.PUBLISHED / "sales.json") or {"transactions": []}
    sale_ids = [p["map_id"] for t in sales["transactions"] for p in t["parcels"]]
    join = parcel_mod.join_report(index, sale_ids)
    xs = [pt[0] for pt in index.values()]
    ys = [pt[1] for pt in index.values()]
    meta = {
        "dataset": "parcels", "parser_version": PARCEL_PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": ctx.cfg["url"], "source_date": last_update,
        "data_through": last_update, "rows": len(geo["features"]), "county_fips": fips,
        "geography": "Madison County, Virginia (county boundary)",
        "bbox": [min(xs), min(ys), max(xs), max(ys)] if xs else None,
        "sales_join": {k: v for k, v in join.items() if k != "unmatched"},
        "sales_unmatched": join["unmatched"][:200],
        "attribution": "Parcel boundaries: Virginia Geographic Information Network (VGIN), VDEM. Cartographic use only; not a survey.",
    }
    flood_fc = c.read_json(c.PUBLISHED / "flood.geojson")
    zones = parcel_mod.flood_index(geo, flood_fc) if flood_fc else {}
    acres = {f["properties"]["id"]: parcel_mod.mapped_acres(f["geometry"]) for f in geo["features"]}
    records = {pid: {"c": pt, "a": acres.get(pid), **({"f": zones[pid]["zones"], "fs": zones[pid]["share"]} if pid in zones else {})}
               for pid, pt in index.items()}
    meta["flood"] = {"source": flood_meta.get("source_title"), "effective": flood_meta.get("data_through"),
                     "parcels_touching_sfha": len(zones), "method": "outline overlap with FEMA special flood hazard areas (map indication)"} if flood_fc else None
    changed, _ = publish("parcels", {"meta": meta, "parcels": records}, source_ids=[ctx.source_id, "fema_nfhl"], source_digest=digest)
    gpath = c.PUBLISHED / "parcels.geojson"
    gtext = _json.dumps(geo, separators=(",", ":"), sort_keys=True) + "\n"
    if not gpath.exists() or gpath.read_text() != gtext:
        gpath.write_text(gtext)
        changed = True
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"],
            "data_through": last_update, "changes": {"sales_join_rate": join["rate"]}}


# ---------------------------------------------------------------- FEMA flood
FLOOD_PARSER = "flood-v2"


@adapter("fema_nfhl")
def run_flood(ctx: Context) -> dict[str, Any]:
    fips = ctx.county["fips"]
    base = ctx.cfg["url"]
    panels_url = base.rsplit("/", 1)[0] + "/3"

    def fetch_both() -> bytes:
        zones = _arcgis_pages(ctx, base, {
            "where": f"DFIRM_ID LIKE '{fips}%' AND SFHA_TF='T'", "outFields": "FLD_ZONE,ZONE_SUBTY,SFHA_TF,DFIRM_ID",
            "outSR": "4326", "maxAllowableOffset": "0.00005", "geometryPrecision": "5", "orderByFields": "OBJECTID"})
        panels = _arcgis_pages(ctx, panels_url, {
            "where": f"DFIRM_ID LIKE '{fips}%'", "outFields": "FIRM_PAN,EFF_DATE", "returnGeometry": "false",
            "orderByFields": "OBJECTID"})
        return _json.dumps({"zones": _json.loads(zones), "panels": _json.loads(panels)}, sort_keys=True).encode()

    data = _cached_or_fetch(ctx, ".json", fetch_both)
    digest = c.sha256_bytes(data)
    prev = unchanged_digest("flood", digest, FLOOD_PARSER)
    if prev:
        return {"status": "unchanged", "rows": prev["rows"], "data_through": prev["data_through"]}
    d = _json.loads(data)
    zones = d["zones"]["features"]
    if not zones:
        raise ValueError("no flood zones returned for county")
    import datetime as _dt
    effs = []
    for p in d["panels"]["features"]:
        v = p["properties"].get("EFF_DATE")
        if isinstance(v, (int, float)):
            day = _dt.datetime.fromtimestamp(v / 1000, _dt.timezone.utc).date()
            if day <= _dt.date.today():  # NFHL uses 9999-09-09 as a placeholder
                effs.append(day.isoformat())
    eff = max(effs) if effs else None
    geo = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": z["geometry"],
         "properties": {"zone": z["properties"].get("FLD_ZONE"), "subtype": z["properties"].get("ZONE_SUBTY")}}
        for z in zones if z.get("geometry")]}
    meta = {
        "dataset": "flood", "parser_version": FLOOD_PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": ctx.cfg["url"], "source_date": eff,
        "data_through": eff, "rows": len(geo["features"]), "county_fips": fips,
        "panel_count": len(d["panels"]["features"]),
        "zones": sorted({f["properties"]["zone"] for f in geo["features"] if f["properties"]["zone"]}),
        "attribution": "Flood hazard areas: FEMA National Flood Hazard Layer. Map indication only; check the effective FIRM and a survey for determinations.",
    }
    changed, _ = publish("flood", {"meta": meta}, source_ids=[ctx.source_id], source_digest=digest)
    gpath = c.PUBLISHED / "flood.geojson"
    gtext = _json.dumps(geo, separators=(",", ":"), sort_keys=True) + "\n"
    if not gpath.exists() or gpath.read_text() != gtext:
        gpath.write_text(gtext)
        changed = True
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"], "data_through": eff}


# ---------------------------------------------------------------- Zillow ZHVI
from . import market_census as mc  # noqa: E402

MARKET_PARSER = "market-v2"


def _version_key(heads: list[Any]) -> str:
    return c.sha256_bytes(_json.dumps(heads, sort_keys=True).encode())


def _zhvi(ctx: Context, dataset: str, match_list: list[dict[str, str]], geography: str) -> dict[str, Any]:
    url = ctx.cfg["url"]
    if ctx.offline:
        data = ctx.get(url, ".csv")
        version = c.sha256_bytes(data)
    else:
        h = c.head(url)
        if h is None:
            raise c.FetchError(f"{url} not found")
        version = _version_key([url, h["etag"], h["last_modified"], h["length"]])
        prev = unchanged_digest(dataset, version, MARKET_PARSER)
        if prev:
            return {"status": "unchanged", "rows": prev["rows"], "data_through": prev["data_through"]}
        data = c.fetch(url, timeout=300)
    series = {}
    for match in match_list:
        rows = mc.zhvi_rows(data, match)
        key = "-".join(match.values())
        if not rows:
            series[key] = {"available": False, "points": [], "reason": "region not in provider file"}
            continue
        r = rows[0]
        series[key] = {"available": True, **{k: v for k, v in r.items() if k != "points"},
                       "points": r["points"], "trailing": mc.trailing(r["points"])}
    avail = [s for s in series.values() if s["available"]]
    through = max((s["points"][-1][0] for s in avail), default=None)
    meta = {
        "dataset": dataset, "parser_version": MARKET_PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": ctx.cfg["definitions"], "download_url": url,
        "data_through": through, "rows": sum(len(s["points"]) for s in avail), "geography": geography,
        "definition": ("Zillow Home Value Index (ZHVI): a smoothed, seasonally adjusted measure of the typical "
                       "home value for homes in the 35th to 65th percentile range, all home types. It is a "
                       "modeled estimate of value, not a count or average of recorded sale prices."),
        "attribution": "Data: Zillow Home Value Index (ZHVI), Zillow Research, zillow.com/research/data.",
    }
    changed, _ = publish(dataset, {"meta": meta, "series": series}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"], "data_through": through}


@adapter("zillow_zhvi_county")
def run_zhvi_county(ctx: Context) -> dict[str, Any]:
    return _zhvi(ctx, "market_county", [ctx.cfg["match"], *ctx.cfg.get("neighbors", [])], "county")


@adapter("zillow_zhvi_zip")
def run_zhvi_zip(ctx: Context) -> dict[str, Any]:
    return _zhvi(ctx, "market_zip", [{"RegionName": z} for z in ctx.county["zips"]], "zip")


@adapter("zillow_zhvi_metro")
def run_zhvi_metro(ctx: Context) -> dict[str, Any]:
    return _zhvi(ctx, "market_metro", [{"RegionName": m} for m in ctx.cfg["metros"]], "metro")


# ---------------------------------------------------------------- ACS 5-year
ACS_PARSER = "acs-v1"
import datetime as _dtm  # noqa: E402


def _latest_acs_year(ctx: Context) -> int:
    tmpl = ctx.cfg["url"]
    this = _dtm.date.today().year
    for y in range(this, this - 5, -1):
        try:
            if c.head(tmpl.format(year=y, table=ctx.cfg["tables"][0])):
                return y
        except c.FetchError:  # www2 answers 401/403 for directories that do not exist yet
            continue
    raise c.FetchError("no ACS 5-year table-based files found in the last 5 years")


@adapter("acs5")
def run_acs(ctx: Context) -> dict[str, Any]:
    st, co = ctx.county["state_fips"], ctx.county["county_fips"]
    geo_ids = {f"0500000US{st}{co}": "county"} | {f"860Z200US{z}": f"zcta-{z}" for z in ctx.county["zips"]}
    tmpl = ctx.cfg["url"]
    year = _latest_acs_year(ctx) if not ctx.offline else int(ctx.cfg.get("offline_year", 2024))
    urls = [tmpl.format(year=year, table=t) for t in ctx.cfg["tables"]]
    heads = [] if ctx.offline else [[u, c.head(u)] for u in urls]
    if any(h is None for _, h in heads):
        raise c.FetchError("some ACS tables missing: " + ", ".join(u for u, h in heads if h is None))
    version = _version_key([year, heads, sorted(geo_ids)])
    if not ctx.offline:
        prev = unchanged_digest("census", version, ACS_PARSER)
        if prev:
            return {"status": "unchanged", "rows": prev["rows"], "data_through": prev["data_through"]}
    geos: dict[str, dict[str, Any]] = {g: {} for g in geo_ids.values()}
    for t, u in zip(ctx.cfg["tables"], urls):
        data = c.fetch(u, timeout=180) if not ctx.offline else ctx.get(u, f"-{t}.dat")
        if not ctx.offline:
            c.cache_raw(ctx.source_id, data, f"-{t}.dat")
        parsed = mc.acs_rows(data, list(geo_ids))
        for gid, label in geo_ids.items():
            if gid not in parsed:
                raise ValueError(f"{gid} missing from {t}")
            geos[label].update(parsed[gid])
    meta = {
        "dataset": "census", "parser_version": ACS_PARSER, "source_id": ctx.source_id,
        "source_title": f"American Community Survey 5-year estimates, {year - 4}-{year}",
        "source_url": "https://www.census.gov/programs-surveys/acs/data/summary-file.html",
        "vintage": year, "period": f"{year - 4}-{year}", "data_through": f"{year}-12-31",
        "rows": sum(len(v) for v in geos.values()), "tables": ctx.cfg["tables"],
        "geographies": {"county": f"Madison County, Virginia (FIPS {st}{co})",
                        **{f"zcta-{z}": f"ZCTA {z} (Census approximation of ZIP {z}, 2020 boundaries)" for z in ctx.county["zips"]}},
        "note": ("ACS figures are survey estimates with 90% margins of error, pooled over five years. "
                 "They are not counts. Decennial census figures are enumerations."),
    }
    changed, _ = publish("census", {"meta": meta, "geos": geos}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"], "data_through": meta["data_through"]}


# ---------------------------------------------------------------- Building permits
BPS_PARSER = "bps-v1"


@adapter("census_bps")
def run_bps(ctx: Context) -> dict[str, Any]:
    st, co = ctx.county["state_fips"], ctx.county["county_fips"]
    this = _dtm.date.today().year
    years = list(range(2000, this + 1))
    urls = {y: ctx.cfg["url"].format(year=y) for y in years}
    heads = {y: c.head(u) for y, u in urls.items()} if not ctx.offline else {}
    present = [y for y in years if heads.get(y)] if heads else years
    version = _version_key([[y, heads.get(y)] for y in present])
    prev = unchanged_digest("permits", version, BPS_PARSER)
    if prev:
        return {"status": "unchanged", "rows": prev["rows"], "data_through": prev["data_through"]}
    rows = []
    for y in present:
        raw = c.fetch(urls[y], timeout=90)
        c.cache_raw(ctx.source_id, raw, f"-{y}.txt")
        r = mc.bps_county(raw.decode("latin-1"), st, co)
        rows.append(r if r else {"year": y, "missing": True})
    good = [r for r in rows if not r.get("missing")]
    if len(good) < 10:
        raise ValueError(f"only {len(good)} BPS years parsed")
    meta = {
        "dataset": "permits", "parser_version": BPS_PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": "https://www.census.gov/construction/bps/",
        "data_from": f"{good[0]['year']}", "data_through": f"{good[-1]['year']}-12-31", "rows": len(good),
        "geography": "Madison County, Virginia (permit-issuing places in the county)",
        "note": ("New privately owned housing units authorized by building permits. Counts are permits, not "
                 "completions. When a jurisdiction does not report, the Census Bureau imputes; those years are flagged."),
    }
    changed, _ = publish("permits", {"meta": meta, "years": rows}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": len(good), "data_through": meta["data_through"]}


# ---------------------------------------------------------------- Decennial (PL 94-171)
DEC_PARSER = "decennial-v1"


@adapter("decennial")
def run_decennial(ctx: Context) -> dict[str, Any]:
    st, co = ctx.county["state_fips"], ctx.county["county_fips"]
    years = {2010: ctx.cfg["url_2010"], 2020: ctx.cfg["url_2020"]}
    heads = [] if ctx.offline else [[y, u, c.head(u)] for y, u in years.items()]
    version = _version_key(heads)
    if not ctx.offline:
        prev = unchanged_digest("decennial", version, DEC_PARSER)
        if prev:
            return {"status": "unchanged", "rows": prev["rows"], "data_through": prev["data_through"]}
    counts = {}
    for y, u in years.items():
        data = ctx.get(u, f"-{y}.zip", timeout=300)
        counts[str(y)] = mc.pl_county(data, y, st, co)
    for y, v in counts.items():
        if v["P1_001"] != v["P2_001"] or v["P1_001"] < 1000:
            raise ValueError(f"{y} totals inconsistent")
    meta = {
        "dataset": "decennial", "parser_version": DEC_PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": ctx.cfg["landing_page"],
        "data_through": "2020-04-01", "rows": len(counts), "geography": f"Madison County, Virginia (FIPS {st}{co})",
        "note": ("Decennial census counts are enumerations as of April 1. Race is self-reported. In 2020 the Census "
                 "Bureau changed how write-in race responses were coded, which moved some people into 'two or more "
                 "races'; 2010 and 2020 'alone' counts are not strictly comparable."),
        "labels": {"P1_001": "Total population", "P1_003": "White alone", "P1_004": "Black or African American alone",
                   "P1_005": "American Indian and Alaska Native alone", "P1_006": "Asian alone",
                   "P1_007": "Native Hawaiian and Other Pacific Islander alone", "P1_008": "Some other race alone",
                   "P1_009": "Two or more races", "P2_002": "Hispanic or Latino (any race)",
                   "P2_005": "White alone, not Hispanic", "P2_006": "Black or African American alone, not Hispanic"},
    }
    changed, _ = publish("decennial", {"meta": meta, "counts": counts}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": len(counts), "data_through": "2020-04-01"}
