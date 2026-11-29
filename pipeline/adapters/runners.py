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

PARCEL_PARSER = "parcels-v1"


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
    digest = c.sha256_bytes(data + b"|" + sales_key)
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
    changed, _ = publish("parcels", {"meta": meta, "centroids": index}, source_ids=[ctx.source_id], source_digest=digest)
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
