"""Build the map context layers (county line, park boundary, roads, streams, communities).

These change rarely, so they are built on demand instead of in the weekly refresh:

    python3 -m pipeline.context_layers --tiger-dir path/to/tiger --gnis path/to/DomesticNames_VA.txt \
        --zcta path/to/cb_2020_us_zcta520_500k.zip

Counties come from pipeline/sources.yaml `region` (#229): the home county (Madison) is drawn whole; each edge
county (Rappahannock) only around its focus ZIPs (22740, Sperryville), clipped to the county.

Inputs (all public domain, U.S. federal works):
- Census TIGER/Line 2024: tl_2024_us_county.zip, tl_2024_51_arealm.zip (Shenandoah National Park,
  MTFCC K2181), and tl_2024_<fips>_roads.zip, _linearwater.zip, _areawater.zip for every region county
  from https://www2.census.gov/geo/tiger/TIGER2024/
- Census 2020 ZCTA cartographic boundaries, 1:500,000 (edge counties' focus ZIPs), as in pipeline/areas.py
- USGS GNIS Domestic Names for Virginia (populated places) from
  https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/DomesticNames/DomesticNames_VA_Text.zip

Outputs: data/published/context.geojson and data/published/communities.json. communities.json lists the home
county's places only (focus-area tagging and drive times use it); edge-county places are map labels only.
The geojson's `bbox` is the home county (the maps' default start view, #233); `region_bbox` covers every county drawn.
"""
from __future__ import annotations

import argparse
import csv
import json
import io
import zipfile
from pathlib import Path
from typing import Any

from shapely.geometry import Point, mapping, shape
from shapely.ops import unary_union

from .common import ROOT, home_county, load_config, now_iso, region_counties, write_if_changed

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


def _county_shapes(tiger: Path, fips: list[str]) -> dict[str, Any]:
    out = {}
    for sr in _reader(tiger / "tl_2024_us_county.zip").iterShapeRecords():
        if sr.record["GEOID"] in fips:
            out[sr.record["GEOID"]] = shape(sr.shape.__geo_interface__)
    missing = sorted(set(fips) - set(out))
    if missing:
        raise RuntimeError(f"counties {missing} not found in TIGER county file")
    return out


def _zcta_shapes(zcta_zip: Path, zips: set[str]) -> dict[str, Any]:
    out = {}
    for sr in _reader(zcta_zip).iterShapeRecords():
        if sr.record["ZCTA5CE20"] in zips:
            out[sr.record["ZCTA5CE20"]] = shape(sr.shape.__geo_interface__)
    missing = sorted(zips - set(out))
    if missing:
        raise RuntimeError(f"ZCTAs {missing} not found in {zcta_zip.name}")
    return out


def _views(cfg: dict[str, Any], counties: dict[str, Any], zcta_zip: Path | None) -> dict[str, Any]:
    """The area drawn for each county: the home county whole, an edge county only where its focus ZIPs are."""
    home = home_county(cfg)["fips"]
    views = {home: counties[home]}
    edges = {f: x for f, x in region_counties(cfg).items() if f != home}
    if edges:
        if zcta_zip is None:
            raise SystemExit("--zcta is needed to draw edge counties " + ", ".join(sorted(edges)))
        zctas = _zcta_shapes(zcta_zip, {z for x in edges.values() for z in x["zips"]})
        for f, x in edges.items():
            views[f] = unary_union([zctas[z] for z in x["zips"]]).intersection(counties[f])
    return views


def _county_labels(names: dict[str, str], counties: dict[str, Any], views: dict[str, Any], home: str) -> list[dict[str, Any]]:
    """A pair of names facing each other across each stretch of line the home county shares with an edge county,
    so a visitor can tell which side is which. Each name sits about 1.5 miles inside its own county."""
    feats = []
    for f in sorted(views):
        if f == home:
            continue
        shared = counties[home].boundary.intersection(views[f].buffer(0.0005))
        if shared.is_empty:
            continue
        mid = shared.interpolate(0.5, normalized=True) if shared.geom_type == "LineString" else \
            max(getattr(shared, "geoms", [shared]), key=lambda g: g.length).interpolate(0.5, normalized=True)
        for fips in (home, f):
            inner = counties[fips].buffer(-0.022).intersection(views[fips])
            pt = inner.boundary.interpolate(inner.boundary.project(mid))
            feats.append({"type": "Feature", "properties": {"layer": "county-label", "name": names[fips], "county": fips},
                          "geometry": {"type": "Point", "coordinates": [round(pt.x, 5), round(pt.y, 5)]}})
    return feats


def build(tiger: Path, gnis_txt: Path, zcta_zip: Path | None = None, cfg: dict[str, Any] | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    cfg = cfg or load_config()
    region = region_counties(cfg)
    home = home_county(cfg)["fips"]
    counties = _county_shapes(tiger, list(region))
    views = _views(cfg, counties, zcta_zip)
    names = {f: x["name"].split(",")[0] for f, x in region.items()}
    county = counties[home]
    # Keep a little context past each county's drawn area.
    clip = {f: v.buffer(0.03 if f == home else 0.01) for f, v in views.items()}
    view = unary_union(list(clip.values()))
    feats: list[dict[str, Any]] = []
    feats.append(_feature(county.boundary, {"layer": "county", "name": names[home]}, 0.0002))
    for f in sorted(views):
        if f != home:  # the edge county's own line, without the stretch it shares with the home county
            line = counties[f].boundary.intersection(clip[f]).difference(county.buffer(0.0005))
            feats.append(_feature(line, {"layer": "county", "name": names[f], "county": f}, 0.0002))
    feats.extend(_county_labels(names, counties, views, home))

    for sr in _reader(tiger / "tl_2024_51_arealm.zip").iterShapeRecords():
        if sr.record["MTFCC"] == "K2181" and "Shenandoah" in sr.record["FULLNAME"]:
            park = shape(sr.shape.__geo_interface__).buffer(0).intersection(view)
            feats.append(_feature(park, {"layer": "park", "name": "Shenandoah National Park"}, 0.0003))

    # Home county first, then each edge county clipped to its view, so the home county's output is unchanged.
    order = [home] + sorted(f for f in views if f != home)
    water = []
    for f in order:
        for sr in _reader(tiger / f"tl_2024_{f}_areawater.zip").iterShapeRecords():
            g = shape(sr.shape.__geo_interface__).buffer(0)
            water.append(g if f == home else g.intersection(clip[f]))
    water = [w for w in water if not w.is_empty]
    if water:
        feats.append(_feature(unary_union(water), {"layer": "water"}, 0.0001))

    streams: dict[str, list] = {}
    edge_streams: dict[tuple[str, str], list] = {}
    for f in order:
        for sr in _reader(tiger / f"tl_2024_{f}_linearwater.zip").iterShapeRecords():
            name = sr.record["FULLNAME"].strip()
            if not name:
                continue
            g = shape(sr.shape.__geo_interface__)
            if f == home:
                streams.setdefault(name, []).append(g)
            elif not (g := g.intersection(clip[f])).is_empty:
                edge_streams.setdefault((f, name), []).append(g)
    def stream(name: str, parts: list, extra: dict[str, Any]):
        river = name.endswith(" Riv")
        label = name.replace(" Riv", " River").replace(" Br", " Branch")
        return _feature(unary_union(parts), {"layer": "stream", "name": label, "rank": 1 if river else 2, **extra}, 0.0002)
    for name, parts in sorted(streams.items()):
        feats.append(stream(name, parts, {}))
    for (f, name), parts in sorted(edge_streams.items()):
        feats.append(stream(name, parts, {"county": f}))

    for f in order:
        roads: dict[tuple[str, str], list] = {}
        for sr in _reader(tiger / f"tl_2024_{f}_roads.zip").iterShapeRecords():
            cls = ROAD_CLASSES.get(sr.record["MTFCC"])
            if not cls:
                continue
            g = shape(sr.shape.__geo_interface__)
            if f != home and (g := g.intersection(clip[f])).is_empty:
                continue
            roads.setdefault((cls, sr.record["FULLNAME"].strip()), []).append(g)
        for (cls, name), parts in sorted(roads.items()):
            props = {"layer": "road", "class": cls, "name": short_road_name(name), **({} if f == home else {"county": f})}
            feats.append(_feature(unary_union(parts), props, 0.0001))

    communities, edge_places = [], []
    home_name = names[home].replace(" County", "")
    edge_names = {names[f].replace(" County", ""): f for f in views if f != home}
    with open(gnis_txt, encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh, delimiter="|"):
            if row["state_name"] != "Virginia" or row["feature_class"] not in ("Populated Place", "Civil"):
                continue
            lat, lon = float(row["prim_lat_dec"]), float(row["prim_long_dec"])
            if row["feature_class"] == "Civil" and "Town" not in row["feature_name"]:
                continue  # magisterial districts and the county itself are not places
            rec = {"gnis_id": int(row["feature_id"]), "name": row["feature_name"].replace("Town of ", ""),
                   "class": row["feature_class"], "lat": round(lat, 5), "lon": round(lon, 5), "quad": row["map_name"]}
            if row["county_name"] == home_name:
                communities.append(rec)
            elif (f := edge_names.get(row["county_name"])) and views[f].contains(Point(lon, lat)):
                edge_places.append({**rec, "county": f})
    def dedupe(places):
        # A town appears twice (civil + populated place): keep the populated place point.
        names_ = {c["name"] for c in places if c["class"] == "Populated Place"}
        return sorted([c for c in places if c["class"] == "Populated Place" or c["name"] not in names_], key=lambda c: c["name"])
    communities, edge_places = dedupe(communities), dedupe(edge_places)
    for c in [*communities, *edge_places]:
        if "(historical)" in c["name"]:
            continue  # old name of a place already on the map
        props = {"layer": "community", "name": c["name"], **({"county": c["county"]} if "county" in c else {})}
        feats.append({"type": "Feature", "properties": props,
                      "geometry": {"type": "Point", "coordinates": [c["lon"], c["lat"]]}})

    region_box = unary_union(list(views.values())).bounds
    fc = {"type": "FeatureCollection", "bbox": [round(x, 5) for x in county.bounds],
          "region_bbox": [round(x, 5) for x in region_box], "features": [x for x in feats if x]}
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
    ap.add_argument("--zcta", type=Path, help="cb_2020_us_zcta520_500k.zip (needed when the region has edge counties)")
    a = ap.parse_args()
    fc, comm = build(a.tiger_dir, a.gnis, a.zcta)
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
