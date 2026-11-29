"""FEMA flood hazard zones.

Source:   FEMA National Flood Hazard Layer (zones and FIRM panels), pipeline/sources.yaml `fema_nfhl`.
Schedule: checked monthly; FEMA revises maps irregularly.
Output:   data/published/flood.json (metadata) and flood.geojson (special flood hazard areas).
"""
from __future__ import annotations

import datetime
import json
from typing import Any

from .. import common as c
from .base import Context, arcgis_pages, cached_or_fetch, publish, unchanged, unchanged_digest, write_geojson


PARSER = "flood-v2"


def run(ctx: Context) -> dict[str, Any]:
    fips = ctx.county["fips"]
    base = ctx.cfg["url"]
    panels_url = base.rsplit("/", 1)[0] + "/3"

    def fetch_both() -> bytes:
        zones = arcgis_pages(base, {
            "where": f"DFIRM_ID LIKE '{fips}%' AND SFHA_TF='T'", "outFields": "FLD_ZONE,ZONE_SUBTY,SFHA_TF,DFIRM_ID",
            "outSR": "4326", "maxAllowableOffset": "0.00005", "geometryPrecision": "5", "orderByFields": "OBJECTID"})
        panels = arcgis_pages(panels_url, {
            "where": f"DFIRM_ID LIKE '{fips}%'", "outFields": "FIRM_PAN,EFF_DATE", "returnGeometry": "false",
            "orderByFields": "OBJECTID"})
        return json.dumps({"zones": json.loads(zones), "panels": json.loads(panels)}, sort_keys=True).encode()

    data = cached_or_fetch(ctx, ".json", fetch_both)
    digest = c.sha256_bytes(data)
    prev = unchanged_digest("flood", digest, PARSER)
    if prev:
        return unchanged(prev)
    d = json.loads(data)
    zones = d["zones"]["features"]
    if not zones:
        raise ValueError("no flood zones returned for county")
    effs = []
    for p in d["panels"]["features"]:
        v = p["properties"].get("EFF_DATE")
        if isinstance(v, (int, float)):
            day = datetime.datetime.fromtimestamp(v / 1000, datetime.timezone.utc).date()
            if day <= datetime.date.today():  # NFHL uses 9999-09-09 as a placeholder
                effs.append(day.isoformat())
    eff = max(effs) if effs else None
    geo = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": z["geometry"],
         "properties": {"zone": z["properties"].get("FLD_ZONE"), "subtype": z["properties"].get("ZONE_SUBTY")}}
        for z in zones if z.get("geometry")]}
    meta = {
        "dataset": "flood", "parser_version": PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": ctx.cfg["url"], "source_date": eff,
        "data_through": eff, "rows": len(geo["features"]), "county_fips": fips,
        "panel_count": len(d["panels"]["features"]),
        "zones": sorted({f["properties"]["zone"] for f in geo["features"] if f["properties"]["zone"]}),
        "attribution": "Flood hazard areas: FEMA National Flood Hazard Layer. Map indication only; check the effective FIRM and a survey for determinations.",
    }
    changed, _ = publish("flood", {"meta": meta}, source_ids=[ctx.source_id], source_digest=digest)
    changed = write_geojson("flood", geo) or changed
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"], "data_through": eff}
