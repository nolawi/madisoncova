"""How much of each parcel is gently sloped.

Source:   USGS 3D Elevation Program, 1/3 arc-second tile n39w079, pipeline/sources.yaml `usgs_3dep`; also reads parcels.geojson.
Schedule: checked weekly; downloads (about 70 MB) only when the tile or the parcel outlines changed. Run after parcels.
Output:   data/published/slope.json (percent of each parcel under `gentle_under` percent slope).
"""
from __future__ import annotations

import json
from email.utils import parsedate_to_datetime
from typing import Any

from .. import common as c
from ..parsers import slope as slope_mod
from .base import Context, publish, unchanged, unchanged_digest

PARSER = "slope-v1"


def run(ctx: Context) -> dict[str, Any]:
    url, limit = ctx.cfg["url"], ctx.cfg["gentle_under"]
    outlines = (c.PUBLISHED / "parcels.geojson").read_bytes()
    if ctx.offline:
        raise c.FetchError(f"offline and no cached copy for {ctx.source_id}")
    tile = c.head(url)
    if not tile or not tile["etag"]:
        raise c.FetchError(f"no answer for {url}")
    digest = c.sha256_bytes(f"{tile['etag']}|{limit}|".encode() + outlines)
    prev = unchanged_digest("slope", digest, PARSER)
    if prev:
        return unchanged(prev)

    def read(offset: int, length: int) -> bytes:
        data = c.fetch(url, headers={"Range": f"bytes={offset}-{offset + length - 1}"}, max_bytes=length)
        if len(data) != length:
            raise c.FetchError(f"{url}: asked for {length} bytes, got {len(data)}")
        return data

    features = json.loads(outlines)["features"]
    boxes = [_bounds(f["geometry"]) for f in features]
    county = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
    layout = slope_mod.read_layout(read(0, slope_mod.HEAD_BYTES))
    z, west, north = slope_mod.window(read, layout, county)
    shares = slope_mod.gentle_share(slope_mod.percent_slope(z, north, layout.step), west, north, layout.step, features, limit)
    if len(shares) < int(ctx.cfg.get("min_rows", 1)):
        raise ValueError(f"only {len(shares)} parcels with a slope (< {ctx.cfg.get('min_rows')})")
    published = parsedate_to_datetime(tile["last_modified"]).date().isoformat()
    meta = {
        "dataset": "slope", "parser_version": PARSER, "source_id": ctx.source_id, "source_title": ctx.cfg["title"],
        "source_url": ctx.cfg["landing_page"], "source_date": published, "data_through": published,
        "rows": len(shares), "county_fips": ctx.county["fips"], "gentle_under": limit,
        "method": f"share of 10-meter cells inside the parcel outline with a slope under {limit}% (map indication)",
    }
    changed, _ = publish("slope", {"meta": meta, "parcels": shares}, source_ids=[ctx.source_id, "vgin_parcels"], source_digest=digest)
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"], "data_through": published}


def _bounds(geometry: dict[str, Any]) -> tuple[float, float, float, float]:
    from shapely.geometry import shape

    return shape(geometry).bounds
