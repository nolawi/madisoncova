"""Focus-area tagging (issue #76): which area and distance band every parcel, verified sale and community is in.

Definitions:  data/manual/areas.yaml (ZIP, center point, areas, bands).
Outlines:     data/published/areas.geojson (ZIP 22727, the Town of Madison limits and, derived from those two and
              the center, the `west` area's shape for the maps, #102; plus each `nearby` area over the county line,
              #234: its ZIP clipped to its county; plus the `ridge` shape the maps tint as one region, the `ridge` block in
              areas.yaml). They change only with a new Census vintage, so they are built by hand:

    python3 -m pipeline.areas --zcta cb_2020_us_zcta520_500k.zip --place tl_2024_51_place.zip \
        --county tl_2024_us_county.zip --arealm tl_2024_51_arealm.zip

Tagging:      reads data/published/parcels.json, sales.json and communities.json and writes
              data/published/areas.json. It runs at the end of every refresh (pipeline/refresh.py) and on its own:

    python3 -m pipeline.areas

Output per parcel, sale and community: `ar` (town, west, east, other), `b` (band label) and `mi` (miles from the
center). A sale is placed by its largest mapped parcel. `summary` totals parcels, acres and sales per area and band.
"""
from __future__ import annotations

import argparse
import io
import math
import sys
import zipfile
from pathlib import Path
from typing import Any

import yaml
from shapely import make_valid, set_precision
from shapely.geometry import Point, Polygon, box, mapping, shape
from shapely.ops import unary_union
from shapely.prepared import prep

from . import common as c

PARSER = "areas-v1"
BIG_ACRES = 100
EARTH_MILES = 3958.8


def load_definitions(path: Path | None = None) -> dict[str, Any]:
    with open(path or c.MANUAL / "areas.yaml", encoding="utf-8") as fh:
        d = yaml.safe_load(fh)
    ids = [a["id"] for a in d["areas"]]
    if ids != ["town", "west", "east", "other"]:
        raise ValueError(f"areas.yaml: areas must be town, west, east, other in that order, got {ids}")
    for n in d.get("nearby") or []:
        if not (n.get("id") and n.get("name") and str(n.get("zip", "")).isdigit() and len(str(n.get("county", ""))) == 5):
            raise ValueError(f"areas.yaml: each nearby area needs id, name, zip and a 5-digit county FIPS, got {n}")
    r = d.get("ridge")
    if r is not None and not (r.get("name") and r.get("counties") and all(len(str(f)) == 5 for f in r["counties"])):
        raise ValueError(f"areas.yaml: ridge needs a name and a list of 5-digit county FIPS, got {r}")
    edges = d["bands"]
    if not edges or any(b <= a for a, b in zip(edges, edges[1:])) or edges[0] <= 0:
        raise ValueError(f"areas.yaml: bands must be increasing positive miles, got {edges}")
    return d


def miles(lon: float, lat: float, lon0: float, lat0: float) -> float:
    """Great-circle distance in miles."""
    p1, p2 = math.radians(lat0), math.radians(lat)
    dp, dl = p2 - p1, math.radians(lon - lon0)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_MILES * math.asin(math.sqrt(h))


def band_labels(edges: list[float]) -> list[str]:
    fmt = lambda x: f"{x:g}"
    lows = [0, *edges]
    return [f"{fmt(lo)}-{fmt(hi)}" for lo, hi in zip(lows, edges)] + [f"{fmt(edges[-1])}+"]


def band(mi: float, edges: list[float]) -> str:
    labels = band_labels(edges)
    for edge, label in zip(edges, labels):
        if mi < edge:
            return label
    return labels[-1]


class Tagger:
    """Places a point in an area and band, given the ZIP and town outlines."""

    def __init__(self, defs: dict[str, Any], zip_geom, town_geom):
        self.defs = defs
        self.lon0, self.lat0 = defs["center"]["lon"], defs["center"]["lat"]
        self.zip = prep(zip_geom)
        self.town = prep(town_geom)

    def area(self, lon: float, lat: float) -> str:
        pt = Point(lon, lat)
        if self.town.contains(pt):
            return "town"
        if not self.zip.contains(pt):
            return "other"
        return "west" if lon < self.lon0 else "east"

    def tag(self, lon: float, lat: float) -> dict[str, Any]:
        mi = miles(lon, lat, self.lon0, self.lat0)
        return {"ar": self.area(lon, lat), "b": band(mi, self.defs["bands"]), "mi": round(mi, 1)}


def outlines_from(fc: dict[str, Any]) -> tuple[Any, Any]:
    by = {f["properties"]["layer"]: shape(f["geometry"]) for f in fc["features"]}
    if "zip" not in by or "town" not in by:
        raise ValueError("areas.geojson needs a 'zip' and a 'town' feature")
    return by["zip"], by["town"]


def west_outline(zip_geom, town_geom, lon0: float):
    """The `west` area as a shape (#102), by the same rule as Tagger.area: in the ZIP, outside the town, west of lon0."""
    minx, miny, _maxx, maxy = zip_geom.bounds
    half = box(min(minx, lon0) - 1, miny - 1, lon0, maxy + 1)
    return zip_geom.intersection(half).difference(town_geom)


def with_west(fc: dict[str, Any], defs: dict[str, Any]) -> dict[str, Any]:
    """The outlines with the `west` feature (re)built from the ZIP, the town and the center in areas.yaml."""
    zip_geom, town_geom = outlines_from(fc)
    west = west_outline(zip_geom, town_geom, defs["center"]["lon"])
    name = next((a["name"] for a in defs["areas"] if a["id"] == "west" and a.get("name")), "west")
    feat = {"type": "Feature", "properties": {"layer": "west", "name": name}, "geometry": _round(mapping(west))}
    return {**fc, "features": [f for f in fc["features"] if f["properties"].get("layer") != "west"] + [feat]}


def summarize(defs: dict[str, Any], parcels: dict[str, dict], parcel_acres: dict[str, float | None],
              sales: dict[str, dict]) -> dict[str, Any]:
    """Totals per area and per area x band: parcels, acres, parcels and acres of 100+ acre holdings, sales."""
    labels = band_labels(defs["bands"])
    blank = lambda: {"parcels": 0, "acres": 0.0, "parcels_100ac": 0, "acres_100ac": 0.0, "sales": 0}
    out = {a["id"]: {"all": blank(), "bands": {b: blank() for b in labels}} for a in defs["areas"]}
    for pid, t in parcels.items():
        a = parcel_acres.get(pid) or 0.0
        for cell in (out[t["ar"]]["all"], out[t["ar"]]["bands"][t["b"]]):
            cell["parcels"] += 1
            cell["acres"] += a
            if a >= BIG_ACRES:
                cell["parcels_100ac"] += 1
                cell["acres_100ac"] += a
    for t in sales.values():
        out[t["ar"]]["all"]["sales"] += 1
        out[t["ar"]]["bands"][t["b"]]["sales"] += 1
    for area in out.values():
        for cell in (area["all"], *area["bands"].values()):
            cell["acres"] = round(cell["acres"])
            cell["acres_100ac"] = round(cell["acres_100ac"])
    return out


def tag_all(defs: dict[str, Any], tagger: Tagger, parcels: dict[str, dict], transactions: list[dict],
            communities: list[dict]) -> dict[str, Any]:
    ptags = {pid: tagger.tag(*p["c"]) for pid, p in sorted(parcels.items()) if p.get("c")}
    acres = {pid: p.get("a") for pid, p in parcels.items()}
    stags: dict[str, dict] = {}
    unplaced = []
    for t in transactions:
        located = [p for p in t["parcels"] if p["map_id"] in ptags]
        if not located:
            unplaced.append(t["id"])
            continue
        main = max(located, key=lambda p: (acres.get(p["map_id"]) or 0, p["map_id"]))
        stags[t["id"]] = {**ptags[main["map_id"]], "p": main["map_id"]}
    ctags = {x["name"]: tagger.tag(x["lon"], x["lat"]) for x in communities}
    return {"parcels": ptags, "sales": stags, "communities": ctags, "unplaced_sales": unplaced,
            "summary": summarize(defs, ptags, acres, stags)}


def tag(published: Path | None = None, definitions: Path | None = None) -> dict[str, Any]:
    """Re-tag from the published snapshots and write areas.json when anything changed."""
    published = published or c.PUBLISHED
    defs = load_definitions(definitions or c.MANUAL / "areas.yaml")
    fc = c.read_json(published / "areas.geojson")
    parcels = c.read_json(published / "parcels.json")
    if not fc or not parcels:
        return {"status": "skipped", "note": "areas.geojson or parcels.json not built yet"}
    sales = c.read_json(published / "sales.json") or {"meta": {}, "transactions": []}
    communities = (c.read_json(published / "communities.json") or {}).get("communities", [])
    zip_geom, town_geom = outlines_from(fc)
    # The maps' `west` shape follows the outlines and the center, so it is rebuilt here whenever either changes.
    shaped = with_west(fc, defs)
    if c.stable_dumps(shaped) != c.stable_dumps(fc):
        c.write_if_changed(published / "areas.geojson", shaped)
    body = tag_all(defs, Tagger(defs, zip_geom, town_geom), parcels["parcels"], sales["transactions"], communities)
    meta = {
        "dataset": "areas", "parser_version": PARSER, "zip": defs["zip"], "center": defs["center"],
        "areas": defs["areas"], "bands": band_labels(defs["bands"]), "big_acres": BIG_ACRES,
        "rows": len(body["parcels"]), "parcels_through": parcels["meta"].get("data_through"),
        "sales_through": sales["meta"].get("data_through"), "note": defs.get("note"),
        "sources": [defs["outlines"]["zcta"], defs["outlines"]["place"]],
        "method": "Parcel center points from VGIN outlines; straight-line miles; a sale is placed by its largest mapped parcel.",
    }
    path = published / "areas.json"
    prev = c.read_json(path)
    candidate = {"meta": {**meta, "imported_at": (prev or {}).get("meta", {}).get("imported_at")}, **body}
    if prev is not None and c.stable_dumps(candidate) == c.stable_dumps(prev):
        return {"status": "unchanged", "rows": meta["rows"]}
    candidate["meta"]["imported_at"] = c.now_iso()
    c.write_if_changed(path, candidate)
    return {"status": "updated", "rows": meta["rows"], "changes": {k: v["all"]["parcels"] for k, v in body["summary"].items()}}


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


def polygons_only(geom):
    """The polygons of a clipped shape: where two outlines share an edge, the clip also leaves stray points, lines and slivers."""
    if geom.geom_type == "Polygon":
        return geom
    return unary_union([g for g in geom.geoms if g.geom_type in ("Polygon", "MultiPolygon") and g.area > 1e-6])


def nearby_outlines(zctas: dict[str, Any], counties: dict[str, Any], defs: dict[str, Any]) -> list[dict[str, Any]]:
    """One feature per `nearby` area (#234): its ZIP's outline clipped to its county."""
    feats = []
    for n in defs.get("nearby") or []:
        geom = polygons_only(zctas[n["zip"]].intersection(counties[n["county"]])).simplify(0.0003)
        feats.append({"type": "Feature", "properties": {"layer": "nearby", "id": n["id"], "name": n["name"], "zip": n["zip"], "county": n["county"]},
                      "geometry": _round(mapping(geom))})
    return feats


ACRES_PER_SQ_MILE = 640


def acres_of(geom) -> int:
    """Rough acres of a lon/lat shape (local equal-area scaling at its middle latitude; fine at county scale)."""
    lat = math.radians((geom.bounds[1] + geom.bounds[3]) / 2)
    deg_lat = 2 * math.pi * EARTH_MILES / 360
    return round(geom.area * deg_lat * deg_lat * math.cos(lat) * ACRES_PER_SQ_MILE)


def ridge_outline(parts: list[Any], park, counties: dict[str, Any]):
    """The one region the maps tint (the `ridge` block in areas.yaml): the area toward the Blue Ridge, every area over
    the county line, and all the land between them and the national park, across the listed counties' lines.
    "Between" is the convex hull of those areas and the stretch of park beside them; the park itself is left out."""
    core = unary_union(parts)
    w, s, e, n = core.bounds
    beside = park.intersection(box(w - 0.5, s, e, n))
    between = unary_union([core, beside]).convex_hull.intersection(unary_union(list(counties.values()))).difference(park)
    return unary_union([core, between]).buffer(0)


def fill_slivers(geom, min_area: float = 1e-5):
    """The polygon without its sliver holes (under about 25 acres): gaps where a ZIP outline and the park edge, drawn at
    different scales, nearly touch. Left in, they round to broken rings in the published file."""
    if geom.geom_type != "Polygon":
        return geom
    return Polygon(geom.exterior, [r for r in geom.interiors if Polygon(r).area >= min_area])


def ridge_feature(fc: dict[str, Any], defs: dict[str, Any], park, counties: dict[str, Any]) -> dict[str, Any]:
    """The `ridge` feature, with its acres outside the park (park land is not for sale)."""
    by = {f["properties"]["layer"]: f for f in fc["features"]}
    parts = [shape(by["west"]["geometry"])] + [shape(f["geometry"]) for f in fc["features"] if f["properties"]["layer"] == "nearby"]
    geom = fill_slivers(ridge_outline(parts, park, counties)).simplify(0.0003)
    # Snap to the 5 decimals the file keeps, repairing any place where simplifying made the outline cross itself.
    geom = fill_slivers(polygons_only(set_precision(make_valid(geom), 1e-5)))
    r = defs["ridge"]
    return {"type": "Feature", "properties": {"layer": "ridge", "name": r["name"], "acres": acres_of(geom.difference(park)), "counties": list(r["counties"])},
            "geometry": _round(mapping(geom))}


def build_outlines(zcta_zip: Path, place_zip: Path, defs: dict[str, Any], county_zip: Path | None = None,
                   arealm_zip: Path | None = None) -> dict[str, Any]:
    nearby = defs.get("nearby") or []
    ridge = defs.get("ridge")
    if (nearby or ridge) and county_zip is None:
        raise SystemExit("areas.yaml lists nearby areas or a ridge: give --county tl_2024_us_county.zip too")
    if ridge and arealm_zip is None:
        raise SystemExit("areas.yaml lists a ridge: give --arealm tl_2024_51_arealm.zip too (Shenandoah National Park)")
    want = {defs["zip"], *(n["zip"] for n in nearby)}
    zctas = {sr.record["ZCTA5CE20"]: shape(sr.shape.__geo_interface__) for sr in _reader(zcta_zip).iterShapeRecords()
             if sr.record["ZCTA5CE20"] in want}
    zgeom = zctas.get(defs["zip"])
    tgeom = next((shape(sr.shape.__geo_interface__) for sr in _reader(place_zip).iterShapeRecords()
                  if sr.record["GEOID"] == "5148488"), None)
    if zgeom is None or tgeom is None:
        raise RuntimeError("ZIP or town outline not found in the given files")
    feats = [
        {"type": "Feature", "properties": {"layer": "zip", "name": f"ZIP {defs['zip']}"}, "geometry": _round(mapping(zgeom.simplify(0.0003)))},
        {"type": "Feature", "properties": {"layer": "town", "name": "Town of Madison"}, "geometry": _round(mapping(tgeom.simplify(0.00005)))},
    ]
    fips = {n["county"] for n in nearby} | {str(f) for f in (ridge or {}).get("counties", [])}
    counties = {sr.record["GEOID"]: shape(sr.shape.__geo_interface__) for sr in _reader(county_zip).iterShapeRecords()
                if sr.record["GEOID"] in fips} if fips else {}
    missing = sorted({n["zip"] for n in nearby} - set(zctas)) + sorted(fips - set(counties))
    if missing:
        raise RuntimeError(f"nearby or ridge outlines not found in the given files: {missing}")
    feats += nearby_outlines(zctas, counties, defs)
    fc = with_west({"type": "FeatureCollection", "features": feats}, defs)
    if ridge:
        park = next((shape(sr.shape.__geo_interface__).buffer(0) for sr in _reader(arealm_zip).iterShapeRecords()
                     if sr.record["MTFCC"] == "K2181" and "Shenandoah" in sr.record["FULLNAME"]), None)
        if park is None:
            raise RuntimeError("Shenandoah National Park not found in the arealm file")
        feat = ridge_feature(fc, defs, park, {f: counties[str(f)] for f in ridge["counties"]})
        # Before `west`, which tag() moves to the end whenever it rebuilds it.
        fc = {**fc, "features": fc["features"][:-1] + [feat, fc["features"][-1]]}
    return fc


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="pipeline.areas")
    ap.add_argument("--zcta", type=Path, help="Census ZCTA shapefile zip (rebuilds areas.geojson)")
    ap.add_argument("--place", type=Path, help="TIGER Virginia places shapefile zip (rebuilds areas.geojson)")
    ap.add_argument("--county", type=Path, help="TIGER US counties shapefile zip (clips the nearby areas, #234, and the ridge)")
    ap.add_argument("--arealm", type=Path, help="TIGER Virginia arealm shapefile zip (the national park, for the ridge)")
    args = ap.parse_args(argv)
    if bool(args.zcta) != bool(args.place):
        ap.error("give both --zcta and --place, or neither")
    if args.zcta:
        fc = build_outlines(args.zcta, args.place, load_definitions(), args.county, args.arealm)
        c.write_if_changed(c.PUBLISHED / "areas.geojson", fc)
    res = tag()
    print(f"areas {res['status']} rows={res.get('rows')} {res.get('changes') or res.get('note') or ''}")
    return 0 if res["status"] in ("updated", "unchanged") else 1


if __name__ == "__main__":
    sys.exit(main())
