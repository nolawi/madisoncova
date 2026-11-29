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


def _polys(geom: dict[str, Any]) -> list[Any]:
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return list(geom["coordinates"])
    return []


def build(features: list[dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Return (geojson with one feature per map_id, index {map_id: [lon, lat]}).

    VGIN splits some parcels into several features with the same tax map ID; they are merged
    into one MultiPolygon so acreage and flood overlap cover the whole parcel."""
    parts: dict[str, list[Any]] = {}
    for f in features:
        props = f.get("properties") or {}
        mid = vgin_to_map_id(props.get("PTM_ID") or props.get("PARCELID"))
        if not mid or not f.get("geometry"):
            continue
        parts.setdefault(mid, []).extend(_polys(f["geometry"]))
    out = []
    index: dict[str, list[float]] = {}
    for mid in sorted(parts):
        polys = sorted(parts[mid], key=lambda p: json.dumps(p))
        geom = {"type": "Polygon", "coordinates": polys[0]} if len(polys) == 1 else {"type": "MultiPolygon", "coordinates": polys}
        out.append({"type": "Feature", "properties": {"id": mid}, "geometry": geom})
        c = feature_centroid(geom)
        if c:
            index[mid] = [c[0], c[1]]
    return {"type": "FeatureCollection", "features": out}, index


def join_report(index: dict[str, Any], map_ids: list[str]) -> dict[str, Any]:
    ids = sorted(set(map_ids))
    matched = [m for m in ids if m in index]
    return {"parcels": len(ids), "matched": len(matched),
            "rate": round(len(matched) / len(ids), 4) if ids else 0.0,
            "unmatched": [m for m in ids if m not in index]}


# ---------------------------------------------------------------- geometry helpers (no GIS deps)
import math

R_EARTH = 6378137.0
SQM_PER_ACRE = 4046.8564224


def _rings(geom: dict[str, Any]) -> list[list[list[list[float]]]]:
    """Return polygons as [ [outer, hole, ...], ... ]."""
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    return []


def ring_area_m2(ring: list[list[float]]) -> float:
    """Spherical polygon area (same formula as d3/turf), adequate for county-scale parcels."""
    if len(ring) < 4:
        return 0.0
    total = 0.0
    for i in range(len(ring) - 1):
        lon1, lat1 = map(math.radians, ring[i])
        lon2, lat2 = map(math.radians, ring[i + 1])
        total += (lon2 - lon1) * (2 + math.sin(lat1) + math.sin(lat2))
    return abs(total * R_EARTH * R_EARTH / 2.0)


def mapped_acres(geom: dict[str, Any]) -> float:
    area = 0.0
    for poly in _rings(geom):
        area += ring_area_m2(poly[0]) - sum(ring_area_m2(h) for h in poly[1:])
    return round(area / SQM_PER_ACRE, 2)


def bbox(geom: dict[str, Any]) -> tuple[float, float, float, float]:
    xs, ys = [], []
    for poly in _rings(geom):
        for x, y in poly[0]:
            xs.append(x)
            ys.append(y)
    return (min(xs), min(ys), max(xs), max(ys))


def _in_ring(x: float, y: float, ring: list[list[float]]) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-300) + xi:
            inside = not inside
        j = i
    return inside


def point_in(geom: dict[str, Any], x: float, y: float) -> bool:
    for poly in _rings(geom):
        if _in_ring(x, y, poly[0]) and not any(_in_ring(x, y, h) for h in poly[1:]):
            return True
    return False


def _segs(geom):
    for poly in _rings(geom):
        for ring in poly:
            for a, b in zip(ring, ring[1:]):
                yield a, b


def _cross(p, q, r, s) -> bool:
    def o(a, b, c):
        v = (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1])
        return 0 if abs(v) < 1e-18 else (1 if v > 0 else 2)
    return o(p, q, r) != o(p, q, s) and o(r, s, p) != o(r, s, q)


def overlaps(a: dict[str, Any], b: dict[str, Any], ba=None, bb=None) -> bool:
    """True if polygons a and b share area (vertex containment or edge crossing)."""
    ba = ba or bbox(a)
    bb = bb or bbox(b)
    if ba[2] < bb[0] or bb[2] < ba[0] or ba[3] < bb[1] or bb[3] < ba[1]:
        return False
    for poly in _rings(a):
        for x, y in poly[0][:-1]:
            if point_in(b, x, y):
                return True
    for poly in _rings(b):
        for x, y in poly[0][:-1]:
            if point_in(a, x, y):
                return True
    segs_b = list(_segs(b))
    for p, q in _segs(a):
        for r, s in segs_b:
            if _cross(p, q, r, s):
                return True
    return False


def flood_index(parcels_fc: dict[str, Any], flood_fc: dict[str, Any], min_share: float = 0.001) -> dict[str, dict[str, Any]]:
    """Map parcel id -> {"zones": [...], "share": fraction of mapped outline in FEMA SFHA}.

    Uses shapely (STRtree). Shares below `min_share` are treated as boundary noise from
    generalized outlines and ignored."""
    from shapely import STRtree
    from shapely.geometry import shape
    from shapely.ops import unary_union
    from shapely.validation import make_valid

    fl = [(make_valid(shape(f["geometry"])), f["properties"].get("zone") or "?")
          for f in flood_fc["features"] if f.get("geometry")]
    tree = STRtree([g for g, _ in fl])
    out: dict[str, dict[str, Any]] = {}
    for f in parcels_fc["features"]:
        pg = make_valid(shape(f["geometry"]))
        if pg.area == 0:
            continue
        hits = tree.query(pg, predicate="intersects")
        if len(hits) == 0:
            continue
        inter = unary_union([pg.intersection(fl[i][0]) for i in hits])
        share = inter.area / pg.area
        if share < min_share:
            continue
        zones = sorted({fl[i][1] for i in hits if pg.intersection(fl[i][0]).area / pg.area >= min_share})
        out[f["properties"]["id"]] = {"zones": zones, "share": round(min(share, 1.0), 3)}
    return dict(sorted(out.items()))
