"""Adapter: VGIN Virginia Parcels for Madison County (FIPS 51113) and parcel ID joins.

VGIN stores Madison's tax map ID as a fixed-width PIN followed by a compact key, e.g.
  '57        36A5736A'   -> 57-36A
  '27A  1    102710'     -> 27A-1-10
  '21         5A215A'    -> 21-5A
The trailing token is <parcel><map digits><parcel>; we recover <parcel> from it.
"""
from __future__ import annotations

import json
import re
from typing import Any


def vgin_to_map_id(ptm: str | None) -> str | None:
    if not ptm or not ptm.strip():
        return None
    tokens = ptm.split()
    if len(tokens) == 1:
        return tokens[0].upper()
    head, last = tokens[:-1], tokens[-1]
    digits = re.match(r"\d+", head[0])
    md = digits.group(0) if digits else ""
    parcel = None
    # last == p + md + p  (p may be empty-ish); search for a split that satisfies it
    for n in range(1, len(last)):
        p = last[:n]
        if last == p + md + p:
            parcel = p
            break
    if parcel is None:
        # Fallback: strip the compact key suffix starting with the map digits if present.
        idx = last.find(md, 1) if md else -1
        parcel = last[:idx] if idx > 0 else last
    return "-".join([t.upper() for t in head] + [parcel.upper()])


def ring_centroid(coords: list[list[float]]) -> tuple[float, float]:
    a = cx = cy = 0.0
    for (x0, y0), (x1, y1) in zip(coords, coords[1:]):
        f = x0 * y1 - x1 * y0
        a += f
        cx += (x0 + x1) * f
        cy += (y0 + y1) * f
    if abs(a) < 1e-14:
        xs, ys = zip(*coords)
        return (sum(xs) / len(xs), sum(ys) / len(ys))
    return (cx / (3 * a), cy / (3 * a))


def feature_centroid(geom: dict[str, Any]) -> tuple[float, float] | None:
    if not geom:
        return None
    if geom["type"] == "Polygon":
        rings = [geom["coordinates"][0]]
    elif geom["type"] == "MultiPolygon":
        rings = [p[0] for p in geom["coordinates"]]
    else:
        return None
    biggest = max(rings, key=len)
    x, y = ring_centroid(biggest)
    return (round(x, 5), round(y, 5))


def build(features: list[dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Return (geojson with map_id props, index {map_id: [lon, lat]})."""
    out = []
    index: dict[str, list[float]] = {}
    for f in features:
        props = f.get("properties") or {}
        mid = vgin_to_map_id(props.get("PTM_ID") or props.get("PARCELID"))
        if not mid or not f.get("geometry"):
            continue
        out.append({"type": "Feature", "properties": {"id": mid}, "geometry": f["geometry"]})
        c = feature_centroid(f["geometry"])
        if c and mid not in index:
            index[mid] = [c[0], c[1]]
    out.sort(key=lambda f: f["properties"]["id"])
    return {"type": "FeatureCollection", "features": out}, dict(sorted(index.items()))


def join_report(index: dict[str, Any], map_ids: list[str]) -> dict[str, Any]:
    ids = sorted(set(map_ids))
    matched = [m for m in ids if m in index]
    return {"parcels": len(ids), "matched": len(matched),
            "rate": round(len(matched) / len(ids), 4) if ids else 0.0,
            "unmatched": [m for m in ids if m not in index]}
