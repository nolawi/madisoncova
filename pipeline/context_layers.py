"""Build the map context layers (county line, park boundary, roads, streams, communities).

These change rarely, so they are built on demand instead of in the weekly refresh:

    python3 -m pipeline.context_layers --tiger-dir path/to/tiger --gnis path/to/DomesticNames_VA.txt

Inputs (all public domain, U.S. federal works):
- Census TIGER/Line 2024: tl_2024_us_county.zip, tl_2024_51_arealm.zip (Shenandoah National Park,
  MTFCC K2181), tl_2024_51113_roads.zip, tl_2024_51113_linearwater.zip, tl_2024_51113_areawater.zip
  from https://www2.census.gov/geo/tiger/TIGER2024/
- USGS GNIS Domestic Names for Virginia (populated places in Madison County) from
  https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/DomesticNames/DomesticNames_VA_Text.zip

Outputs: data/published/context.geojson and data/published/communities.json.
"""
from __future__ import annotations

import argparse
import csv
import json
import io
import zipfile
from pathlib import Path
from typing import Any

from shapely.geometry import mapping, shape
from shapely.ops import unary_union

from .common import ROOT, now_iso, write_if_changed

COUNTY_GEOID = "51113"
TIGER_URL = "https://www2.census.gov/geo/tiger/TIGER2024/"
GNIS_URL = "https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/DomesticNames/DomesticNames_VA_Text.zip"
# Road classes kept (MTFCC): S1100 primary, S1200 secondary, S1400 local named roads.
ROAD_CLASSES = {"S1100": "primary", "S1200": "secondary", "S1400": "local"}


def _reader(zpath: Path):
    import shapefile  # pyshp

    zf = zipfile.ZipFile(zpath)
    stem = [n[:-4] for n in zf.namelist() if n.endswith(".shp")][0]
    return shapefile.Reader(shp=io.BytesIO(zf.read(stem + ".shp")), dbf=io.BytesIO(zf.read(stem + ".dbf")),
                            shx=io.BytesIO(zf.read(stem + ".shx")))


def _round(obj: Any, nd: int = 5) -> Any:
    if isinstance(obj, float):
        return round(obj, nd)
    if isinstance(obj, (list, tuple)):
        return [_round(x, nd) for x in obj]
    if isinstance(obj, dict):
        return {k: _round(v, nd) for k, v in obj.items()}
    return obj


def _feature(geom, props: dict[str, Any], tol: float) -> dict[str, Any] | None:
    g = geom.simplify(tol, preserve_topology=True) if tol else geom
    if g.is_empty:
        return None
    return {"type": "Feature", "properties": props, "geometry": _round(mapping(g))}


def short_road_name(name: str) -> str:
    """'State Rte 231' -> 'VA 231', 'US Hwy 29 Bus' -> 'US 29 Bus'. Other names are kept."""
    for a, b in (("State Rte ", "VA "), ("US Hwy ", "US "), ("Co Rd ", "Rte ")):
        if name.startswith(a):
            return b + name[len(a):]
    return name


def build(tiger: Path, gnis_txt: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    county = None
    for sr in _reader(tiger / "tl_2024_us_county.zip").iterShapeRecords():
        if sr.record["GEOID"] == COUNTY_GEOID:
            county = shape(sr.shape.__geo_interface__)
            break
    if county is None:
        raise RuntimeError("county 51113 not found in TIGER county file")
    view = county.buffer(0.03)  # keep a little context past the county line
    feats: list[dict[str, Any]] = []
    f = _feature(county.boundary, {"layer": "county", "name": "Madison County"}, 0.0002)
    feats.append(f)

    for sr in _reader(tiger / "tl_2024_51_arealm.zip").iterShapeRecords():
        if sr.record["MTFCC"] == "K2181" and "Shenandoah" in sr.record["FULLNAME"]:
            park = shape(sr.shape.__geo_interface__).buffer(0).intersection(view)
            feats.append(_feature(park, {"layer": "park", "name": "Shenandoah National Park"}, 0.0003))

    water = [shape(sr.shape.__geo_interface__).buffer(0) for sr in _reader(tiger / "tl_2024_51113_areawater.zip").iterShapeRecords()]
    if water:
        feats.append(_feature(unary_union(water), {"layer": "water"}, 0.0001))

    streams: dict[str, list] = {}
    for sr in _reader(tiger / "tl_2024_51113_linearwater.zip").iterShapeRecords():
        name = sr.record["FULLNAME"].strip()
        if name:
            streams.setdefault(name, []).append(shape(sr.shape.__geo_interface__))
    for name, parts in sorted(streams.items()):
        river = name.endswith(" Riv")
        label = name.replace(" Riv", " River").replace(" Br", " Branch")
        feats.append(_feature(unary_union(parts), {"layer": "stream", "name": label, "rank": 1 if river else 2}, 0.0002))

    roads: dict[tuple[str, str], list] = {}
    for sr in _reader(tiger / "tl_2024_51113_roads.zip").iterShapeRecords():
        cls = ROAD_CLASSES.get(sr.record["MTFCC"])
        if cls:
            roads.setdefault((cls, sr.record["FULLNAME"].strip()), []).append(shape(sr.shape.__geo_interface__))
    for (cls, name), parts in sorted(roads.items()):
        feats.append(_feature(unary_union(parts), {"layer": "road", "class": cls, "name": short_road_name(name)}, 0.0001))

    communities = []
    with open(gnis_txt, encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh, delimiter="|"):
            if row["county_name"] == "Madison" and row["state_name"] == "Virginia" and row["feature_class"] in ("Populated Place", "Civil"):
                lat, lon = float(row["prim_lat_dec"]), float(row["prim_long_dec"])
                if row["feature_class"] == "Civil" and "Town" not in row["feature_name"]:
                    continue  # magisterial districts and the county itself are not places
                communities.append({"gnis_id": int(row["feature_id"]), "name": row["feature_name"].replace("Town of ", ""),
                                    "class": row["feature_class"], "lat": round(lat, 5), "lon": round(lon, 5),
                                    "quad": row["map_name"]})
    # The Town of Madison appears twice (civil + populated place): keep the populated place point.
    names = {c["name"] for c in communities if c["class"] == "Populated Place"}
    communities = sorted([c for c in communities if c["class"] == "Populated Place" or c["name"] not in names],
                         key=lambda c: c["name"])
    for c in communities:
        if "(historical)" in c["name"]:
            continue  # old name of a place already on the map
        feats.append({"type": "Feature", "properties": {"layer": "community", "name": c["name"]},
                      "geometry": {"type": "Point", "coordinates": [c["lon"], c["lat"]]}})

    fc = {"type": "FeatureCollection", "features": [x for x in feats if x]}
    meta = {
        "dataset": "context",
        "built": now_iso(),
        "sources": [
            {"title": "U.S. Census Bureau TIGER/Line Shapefiles 2024 (county, area landmarks, roads, water)", "url": TIGER_URL, "reuse": "public domain (U.S. federal work)"},
            {"title": "USGS Geographic Names Information System, Domestic Names (Virginia)", "url": GNIS_URL, "reuse": "public domain (U.S. federal work)"},
        ],
        "note": "Simplified for display. Not a survey or a legal boundary.",
        "bbox": [round(x, 5) for x in county.bounds],
    }
    return fc, {"meta": meta, "communities": communities}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tiger-dir", type=Path, required=True)
    ap.add_argument("--gnis", type=Path, required=True, help="DomesticNames_VA.txt (pipe-delimited)")
    a = ap.parse_args()
    fc, comm = build(a.tiger_dir, a.gnis)
    out = ROOT / "data" / "published"
    # The geojson carries no timestamp so an unchanged rebuild is byte-identical.
    text = json.dumps(fc, separators=(",", ":"), sort_keys=True) + "\n"
    target = out / "context.geojson"
    if not target.exists() or target.read_text() != text:
        target.write_text(text)
    old = comm["meta"]["built"]
    prev = (out / "communities.json")
    if prev.exists():
        p = json.loads(prev.read_text())
        if p.get("communities") == comm["communities"]:
            comm["meta"]["built"] = p["meta"].get("built", old)
    write_if_changed(out / "communities.json", comm)
    print(f"context features={len(fc['features'])} communities={len(comm['communities'])}")


if __name__ == "__main__":
    main()
