"""Check one lot for sale in an edge county against the state parcel layer and FEMA's flood map.

Edge counties (pipeline/sources.yaml `region`) are not loaded into the site's parcel data (#231), but VGIN has some of
them (Greene). When adding a lot there to src/content/land-for-sale.yaml, look up the tax map IDs from the listing:

    python3 -m pipeline.lot_check 51079 19A-34-44 19A-34-45

It prints the lot's `at` and `record` lines, ready to paste: the middle of the parcels, their mapped acres and the share in a
FEMA special flood hazard area. Listing map pins can be miles off, so prefer these to the listing's own pin.
"""
from __future__ import annotations

import json
import re
import sys
from typing import Any

from shapely.geometry import shape
from shapely.ops import unary_union

from . import common as c
from .datasets.base import arcgis_pages
from .parsers import parcels as pp


def summarize(parcels: list[dict[str, Any]], flood: list[dict[str, Any]]) -> dict[str, Any]:
    """`at`, mapped acres and flood zones of GeoJSON parcel features, given the flood hazard features near them."""
    geom = unary_union([shape(f["geometry"]).buffer(0) for f in parcels])
    whole = {"type": "Feature", "properties": {"id": "lot"}, "geometry": geom.__geo_interface__}
    zones = [{**f, "properties": {"zone": f["properties"].get("FLD_ZONE")}} for f in flood]
    hit = pp.flood_index({"features": [whole]}, {"features": zones}).get("lot")
    mid = geom.representative_point()
    return {"at": [round(mid.x, 4), round(mid.y, 4)], "acres": round(sum(pp.mapped_acres(f["geometry"]) for f in parcels), 2),
            **({"flood": hit} if hit else {})}


def check(fips: str, ids: list[str]) -> dict[str, Any]:
    if not re.fullmatch(r"\d{5}", fips) or not all(re.fullmatch(r"[0-9A-Z]+(-[0-9A-Z]+)+", i) for i in ids):
        raise SystemExit("give a 5-digit county FIPS and tax map IDs like 57-7-5")
    src = c.load_config()["sources"]
    want = ",".join(f"'{i}'" for i in ids)
    got = json.loads(arcgis_pages(src["vgin_parcels"]["url"], {"where": f"FIPS='{fips}' AND PTM_ID IN ({want})", "outFields": "PTM_ID", "outSR": "4326"}))["features"]
    missing = sorted(set(ids) - {f["properties"]["PTM_ID"] for f in got})
    if missing:
        raise SystemExit(f"not in VGIN for {fips}: {', '.join(missing)}")
    w, s, e, n = unary_union([shape(f["geometry"]) for f in got]).bounds
    flood = json.loads(arcgis_pages(src["fema_nfhl"]["url"], {"where": "SFHA_TF='T'", "outFields": "FLD_ZONE", "outSR": "4326", "inSR": "4326",
                                                              "geometry": f"{w},{s},{e},{n}", "geometryType": "esriGeometryEnvelope"}))["features"]
    return summarize(got, flood)


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) < 2:
        raise SystemExit("usage: python3 -m pipeline.lot_check <county fips> <tax map id> [<tax map id> ...]")
    r = check(args[0], args[1:])
    flood = f", flood: {{ zones: [{', '.join(r['flood']['zones'])}], share: {r['flood']['share']} }}" if "flood" in r else ""
    print(f"at: [{r['at'][0]}, {r['at'][1]}]\nrecord: {{ parcels: [{', '.join(args[1:])}], acres: {r['acres']}{flood} }}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
