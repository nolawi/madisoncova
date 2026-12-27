"""Shared place records (docs/CONTENT.md): validate data/manual/places/*.yaml and publish places.json.

    python3 -m pipeline.places          # validate and write data/published/places.json
    python3 -m pipeline.places --check  # validate only; exit 1 if places.json is out of date

Every record has a stable `id` (never reused or renamed) so Log Cabin Scout and other sites can link to it.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from typing import Any

import yaml

from .common import MANUAL, PUBLISHED, stable_dumps, write_if_changed

PLACES_DIR = MANUAL / "places"
OUT = PUBLISHED / "places.json"

TYPES = {
    "historic-home", "farm", "barn", "mill", "church", "school", "civic", "district", "archaeological",
    "landmark", "log-structure", "community", "park", "winery", "vineyard", "brewery", "development",
}
ACCESS = {"public", "private", "restricted", "mixed"}
PRECISION = {"exact", "approximate", "community", "parcel", "withheld"}
STATUS = {"verified", "needs-check"}
DEV_STATUS = {"proposed", "under-review", "approved", "denied", "withdrawn", "on-hold", "under-construction", "built", "open", "adopted", "in-progress", "study"}
ID_RE = re.compile(r"^mcva-[a-z0-9]+(-[a-z0-9]+)*$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
# Rough county box with a margin; points outside are almost certainly typos.
BOX = (-78.50, 38.20, -78.05, 38.65)


class PlaceError(ValueError):
    pass


def load_communities() -> dict[str, dict[str, Any]]:
    p = PUBLISHED / "communities.json"
    if not p.exists():
        return {}
    return {c["name"]: c for c in json.loads(p.read_text())["communities"]}


_PARCELS: dict[str, tuple[float, float]] | None = None


def parcel_centroids() -> dict[str, tuple[float, float]]:
    """Tax map ID -> centroid (lon, lat) from the published VGIN parcel layer."""
    global _PARCELS
    if _PARCELS is None:
        from .parsers.parcels import feature_centroid

        _PARCELS = {}
        p = PUBLISHED / "parcels.geojson"
        if p.exists():
            for f in json.loads(p.read_text())["features"]:
                c = feature_centroid(f["geometry"])
                if c:
                    _PARCELS[f["properties"]["id"]] = c
    return _PARCELS


def _need(rec: dict[str, Any], key: str, where: str) -> Any:
    if rec.get(key) in (None, "", []):
        raise PlaceError(f"{where}: missing {key}")
    return rec[key]


def validate_place(rec: dict[str, Any], communities: dict[str, dict[str, Any]], where: str) -> dict[str, Any]:
    pid = _need(rec, "id", where)
    where = f"{where} {pid}"
    if not ID_RE.match(pid):
        raise PlaceError(f"{where}: id must look like mcva-some-name")
    _need(rec, "name", where)
    if rec.get("type") not in TYPES:
        raise PlaceError(f"{where}: unknown type {rec.get('type')!r}")
    if rec.get("access") not in ACCESS:
        raise PlaceError(f"{where}: access must be one of {sorted(ACCESS)}")
    if rec.get("status") not in STATUS:
        raise PlaceError(f"{where}: status must be one of {sorted(STATUS)}")
    _need(rec, "summary", where)
    srcs = _need(rec, "sources", where)
    for s in srcs:
        for k in ("title", "url", "accessed", "reuse"):
            if not s.get(k):
                raise PlaceError(f"{where}: every source needs {k}")
        if not str(s["url"]).startswith("https://"):
            raise PlaceError(f"{where}: source url must be https")
        if not DATE_RE.match(str(s["accessed"])):
            raise PlaceError(f"{where}: source accessed must be YYYY-MM-DD")

    loc = dict(_need(rec, "location", where))
    prec = loc.get("precision")
    if prec not in PRECISION:
        raise PlaceError(f"{where}: location.precision must be one of {sorted(PRECISION)}")
    if rec["type"] == "archaeological" and prec != "withheld":
        raise PlaceError(f"{where}: archaeological sites are never located")
    if rec["access"] in ("private", "restricted") and prec == "exact":
        raise PlaceError(f"{where}: private or restricted places cannot have an exact point")
    if prec == "community":
        name = _need(loc, "community", where)
        c = communities.get(name)
        if not c:
            raise PlaceError(f"{where}: community {name!r} is not in communities.json")
        loc.update(lat=c["lat"], lon=c["lon"])
    elif prec == "parcel":
        # Land-use cases are public records filed by tax map number; the point is the parcel's centroid.
        if rec["type"] != "development":
            raise PlaceError(f"{where}: parcel precision is only for land-use cases")
        ids = _need(loc, "tax_map", where)
        pts = [parcel_centroids().get(i) for i in ids]
        if not all(pts):
            raise PlaceError(f"{where}: tax map {ids} not found in parcels.geojson")
        loc.update(lon=round(sum(p[0] for p in pts) / len(pts), 5), lat=round(sum(p[1] for p in pts) / len(pts), 5),
                   source="Centroid of the VGIN parcel outline")
    elif prec in ("exact", "approximate"):
        if not isinstance(loc.get("lat"), (int, float)) or not isinstance(loc.get("lon"), (int, float)):
            raise PlaceError(f"{where}: exact or approximate location needs lat and lon")
        if not loc.get("source"):
            raise PlaceError(f"{where}: a located place must say where its coordinates came from")
        if rec["access"] == "private":
            # Private places are only ever shown about a kilometre off.
            loc.update(lat=round(loc["lat"], 2), lon=round(loc["lon"], 2))
    else:
        loc.pop("lat", None)
        loc.pop("lon", None)
    if "lat" in loc:
        x0, y0, x1, y1 = BOX
        if not (x0 <= loc["lon"] <= x1 and y0 <= loc["lat"] <= y1):
            raise PlaceError(f"{where}: point {loc['lat']},{loc['lon']} is outside Madison County")

    if rec["type"] == "development":
        dev = _need(rec, "development", where)
        if dev.get("status") not in DEV_STATUS:
            raise PlaceError(f"{where}: development.status must be one of {sorted(DEV_STATUS)}")
        if not DATE_RE.match(str(dev.get("last_checked", ""))):
            raise PlaceError(f"{where}: development.last_checked must be YYYY-MM-DD")
        for step in dev.get("timeline", []):
            if not DATE_RE.match(str(step.get("date", ""))) or not step.get("event"):
                raise PlaceError(f"{where}: each timeline step needs date and event")
    out = {k: v for k, v in rec.items() if k != "location"}
    out["location"] = loc
    return out


def build() -> dict[str, Any]:
    communities = load_communities()
    collections: dict[str, Any] = {}
    places: list[dict[str, Any]] = []
    seen: set[str] = set()
    for f in sorted(PLACES_DIR.glob("*.yaml")):
        doc = yaml.safe_load(f.read_text(encoding="utf-8")) or {}
        meta = doc.get("meta") or {}
        coll = meta.get("collection") or f.stem
        collections[coll] = {k: v for k, v in meta.items() if k != "collection"}
        for rec in doc.get("places") or []:
            p = validate_place(rec, communities, f.name)
            if p["id"] in seen:
                raise PlaceError(f"{f.name}: duplicate id {p['id']}")
            seen.add(p["id"])
            p["collections"] = sorted({coll, *(p.get("collections") or [])})
            places.append(p)
    places.sort(key=lambda p: p["id"])
    return {"meta": {"dataset": "places", "schema": "docs/CONTENT.md", "collections": collections}, "places": places}


def update() -> dict[str, Any]:
    """Weekly refresh: a place set at a parcel's center moves when the parcel layer changes."""
    data = build()
    return {"status": "updated" if write_if_changed(OUT, data) else "unchanged", "rows": len(data["places"])}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args(argv)
    data = build()
    text = stable_dumps(data)
    if a.check:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            print("data/published/places.json is out of date: run python3 -m pipeline.places", file=sys.stderr)
            return 1
        print(f"places ok: {len(data['places'])}")
        return 0
    OUT.write_text(text, encoding="utf-8")
    print(f"places: {len(data['places'])} records in {len(data['meta']['collections'])} collections")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
