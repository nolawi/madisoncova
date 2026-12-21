"""Parcel outlines (VGIN), joined to sales and flood zones.

Source:   Virginia Parcels feature service (VGIN), pipeline/sources.yaml `vgin_parcels`; also reads published sales and flood.
Schedule: checked weekly; VGIN updates quarterly. Run after sales and flood (refresh.py follows sources.yaml order).
Output:   data/published/parcels.json (per-parcel centroid, mapped acres, flood share) and parcels.geojson.
"""
from __future__ import annotations

import datetime
import json
from typing import Any

from .. import common as c
from ..parsers import parcels as parcel_mod
from .base import Context, arcgis_pages, cached_or_fetch, publish, unchanged, unchanged_digest, write_geojson


PARSER = "parcels-v3"


def counties_for(source_id: str, cfg: dict[str, Any]) -> list[str]:
    """FIPS of the region counties whose parcels come from this source (sources.yaml `region.counties.*.parcels`)."""
    return [fips for fips, county in c.region_counties(cfg).items() if county.get("parcels") == source_id]


def run(ctx: Context) -> dict[str, Any]:
    fips = ctx.county["fips"]
    # Only the home county for now: an edge county's parcels need county-prefixed IDs first (#231). Rappahannock
    # (Sperryville) is not in VGIN at all, so its `parcels` is null.
    extra = [f for f in counties_for(ctx.source_id, c.load_config()) if f != fips]
    if extra:
        raise ValueError(f"parcels for edge counties {extra} are not supported yet (#231)")
    data = cached_or_fetch(ctx, ".geojson", lambda: arcgis_pages(ctx.cfg["url"], {
        "where": f"FIPS='{fips}'", "outFields": "PTM_ID,PARCELID,LASTUPDATE", "outSR": "4326",
        "maxAllowableOffset": "0.00003", "geometryPrecision": "5", "orderByFields": "OBJECTID"}))
    # The sales join is part of this dataset, so a sales change also invalidates it.
    sales_meta = (c.read_json(c.PUBLISHED / "sales.json") or {}).get("meta", {})
    sales_key = f"{sales_meta.get('source_sha256')}:{sales_meta.get('parser_version')}".encode()
    flood_meta = (c.read_json(c.PUBLISHED / "flood.json") or {}).get("meta", {})
    flood_key = f"{flood_meta.get('source_sha256')}:{flood_meta.get('parser_version')}".encode()
    digest = c.sha256_bytes(data + b"|" + sales_key + b"|" + flood_key)
    prev = unchanged_digest("parcels", digest, PARSER)
    if prev:
        return unchanged(prev)
    fc = json.loads(data)
    feats = fc["features"]
    if len(feats) < int(ctx.cfg.get("min_rows", 1)):
        raise ValueError(f"only {len(feats)} parcels (< {ctx.cfg.get('min_rows')})")
    updates = [f["properties"].get("LASTUPDATE") for f in feats if f["properties"].get("LASTUPDATE")]
    last_update = datetime.datetime.fromtimestamp(max(updates) / 1000, datetime.timezone.utc).date().isoformat() if updates else None
    geo, index = parcel_mod.build(feats)
    sales = c.read_json(c.PUBLISHED / "sales.json") or {"transactions": []}
    sale_ids = [p["map_id"] for t in sales["transactions"] for p in t["parcels"]]
    join = parcel_mod.join_report(index, sale_ids)
    xs = [pt[0] for pt in index.values()]
    ys = [pt[1] for pt in index.values()]
    meta = {
        "dataset": "parcels", "parser_version": PARSER, "source_id": ctx.source_id,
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
    changed = write_geojson("parcels", geo) or changed
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"],
            "data_through": last_update, "changes": {"sales_join_rate": join["rate"]}}
