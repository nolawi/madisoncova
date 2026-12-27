"""Estimated drive time to the Town of Madison, over the Census TIGER road network.

There is no reusable routing service reachable from the build, so this is an estimate: the shortest time over
TIGER/Line roads in the county at a fixed typical speed per road class (SPEEDS), from the town center. Every
parcel center and community is joined to its nearest road point; the walk from that point is ignored.
The weekly refresh rebuilds it when the parcel layer changes (`update`). By hand, after a new TIGER year:

    python3 -m pipeline.drive_times --roads tl_2024_51113_roads.zip

Inputs:  the roads file (public domain), data/manual/areas.yaml (center), data/published/parcels.json,
         communities.json and areas.json (to total the west-of-town acres by drive time).
Output:  data/published/drive.json: minutes and road miles per community and per parcel, and totals of parcels
         and acres per area and drive-time band.
"""
from __future__ import annotations

import argparse
import heapq
import math
import sys
import tempfile
from collections import defaultdict
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from shapely.geometry import Point
from shapely.strtree import STRtree

from . import areas as A
from . import common as c
from .geo import read_shapefile

ROADS_URL = "https://www2.census.gov/geo/tiger/TIGER2024/ROADS/tl_2024_51113_roads.zip"
# Typical speeds (mph) by TIGER road class, set below posted limits on purpose (curves, stops, slow traffic). S1200 secondary highways (US 29, VA 231), S1400 local roads (most
# state routes in the county), S1740 private and driveway roads. 4WD trails, ramps and walkways are left out.
SPEEDS = {"S1100": 50, "S1200": 45, "S1400": 30, "S1730": 15, "S1740": 15}
# Upper edges of the drive-time bands, minutes.
MINUTE_BANDS = [10, 15, 20]
PARSER = "drive-v1"


def minute_band(m: float, edges: list[int] = MINUTE_BANDS) -> str:
    lows = [0, *edges]
    for lo, hi in zip(lows, edges):
        if m < hi:
            return f"{lo}-{hi}"
    return f"{edges[-1]}+"


def build_graph(lines: Iterable[tuple[list[tuple[float, float]], float]]) -> dict[tuple[float, float], list[tuple[tuple[float, float], float, float]]]:
    """Undirected graph keyed by rounded vertex: neighbor, minutes, miles."""
    g: dict = defaultdict(list)
    for pts, mph in lines:
        prev = None
        for lon, lat in pts:
            node = (round(lon, 6), round(lat, 6))
            if prev is not None and prev != node:
                mi = A.miles(node[0], node[1], prev[0], prev[1])
                minutes = mi / mph * 60
                g[prev].append((node, minutes, mi))
                g[node].append((prev, minutes, mi))
            prev = node
    return g


def dijkstra(g, start) -> dict[tuple[float, float], tuple[float, float]]:
    """Shortest minutes (and the road miles on that route) from start to every reachable node."""
    best = {start: (0.0, 0.0)}
    heap = [(0.0, 0.0, start)]
    while heap:
        t, d, n = heapq.heappop(heap)
        if t > best[n][0]:
            continue
        for m, dt, dd in g[n]:
            nt = t + dt
            if m not in best or nt < best[m][0]:
                best[m] = (nt, d + dd)
                heapq.heappush(heap, (nt, d + dd, m))
    return best


class Router:
    def __init__(self, g, center: tuple[float, float]):
        self.nodes = list(g)
        self.tree = STRtree([Point(n) for n in self.nodes])
        start = self.nearest(*center)
        self.times = dijkstra(g, start)

    def nearest(self, lon: float, lat: float) -> tuple[float, float]:
        return self.nodes[int(self.tree.nearest(Point(lon, lat)))]

    def route(self, lon: float, lat: float) -> dict[str, float] | None:
        r = self.times.get(self.nearest(lon, lat))
        return {"min": round(r[0], 1), "mi": round(r[1], 1)} if r else None


def read_roads(zpath: Path, speeds: dict[str, int] = SPEEDS) -> list[tuple[list[tuple[float, float]], float]]:
    out = []
    for sr in read_shapefile(zpath).iterShapeRecords():
        mph = speeds.get(sr.record["MTFCC"])
        if mph:
            ends = [*sr.shape.parts, len(sr.shape.points)]
            out.extend(([tuple(p) for p in sr.shape.points[start:end]], mph)
                       for start, end in zip(ends, ends[1:]))
    return out


def summarize(parcels: dict[str, dict], tags: dict[str, dict], times: dict[str, dict]) -> dict[str, Any]:
    labels = [minute_band(0), *[minute_band(e) for e in MINUTE_BANDS]]
    out = {a: {b: {"parcels": 0, "acres": 0.0} for b in labels} for a in ("town", "west", "east", "other")}
    for pid, t in times.items():
        ar = tags.get(pid, {}).get("ar")
        if not ar:
            continue
        cell = out[ar][minute_band(t["min"])]
        cell["parcels"] += 1
        cell["acres"] += parcels[pid].get("a") or 0.0
    for a in out.values():
        for cell in a.values():
            cell["acres"] = round(cell["acres"])
    return out


def build(roads_zip: Path) -> dict[str, Any]:
    defs = A.load_definitions()
    center = (defs["center"]["lon"], defs["center"]["lat"])
    lines = read_roads(roads_zip)
    router = Router(build_graph(lines), center)
    parcels = c.read_json(c.PUBLISHED / "parcels.json")["parcels"]
    areas = c.read_json(c.PUBLISHED / "areas.json") or {"parcels": {}}
    communities = (c.read_json(c.PUBLISHED / "communities.json") or {}).get("communities", [])
    ptimes = {pid: r for pid, p in sorted(parcels.items()) if p.get("c") and (r := router.route(*p["c"]))}
    ctimes = {x["name"]: r for x in communities if (r := router.route(x["lon"], x["lat"]))}
    meta = {
        "dataset": "drive", "parser_version": PARSER, "center": defs["center"],
        "source": {"name": "U.S. Census Bureau, TIGER/Line 2024 roads, Madison County", "url": ROADS_URL},
        "speeds_mph": SPEEDS, "bands": [minute_band(0), *[minute_band(e) for e in MINUTE_BANDS]],
        "method": "Estimated: shortest time over TIGER roads in the county at a typical speed per road class, from the town center to the nearest road point. Not live traffic or a routing service.",
        "rows": len(ptimes), "parcels_without_route": len(parcels) - len(ptimes),
    }
    return {"meta": meta, "communities": ctimes, "parcels": ptimes,
            "summary": summarize(parcels, areas["parcels"], ptimes)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="pipeline.drive_times")
    ap.add_argument("--roads", type=Path, required=True, help="TIGER roads shapefile zip for county 51113")
    args = ap.parse_args(argv)
    out, _ = publish(args.roads)
    print(f"drive rows={out['meta']['rows']} unrouted={out['meta']['parcels_without_route']}")
    return 0


def publish(roads_zip: Path) -> tuple[dict[str, Any], bool]:
    """Build drive.json and write it when it changed."""
    out = build(roads_zip)
    path = c.PUBLISHED / "drive.json"
    prev = c.read_json(path)
    out["meta"]["imported_at"] = (prev or {}).get("meta", {}).get("imported_at")
    if prev is None or c.stable_dumps(out) != c.stable_dumps(prev):
        out["meta"]["imported_at"] = c.now_iso()
        return out, c.write_if_changed(path, out)
    return out, False


def update(parcels_changed: bool) -> dict[str, Any]:
    """Weekly refresh: route every parcel again when the parcel layer changed, or when drive.json is behind it."""
    parcels = c.read_json(c.PUBLISHED / "parcels.json")["parcels"]
    meta = (c.read_json(c.PUBLISHED / "drive.json") or {}).get("meta", {})
    if not parcels_changed and meta.get("rows", 0) + meta.get("parcels_without_route", 0) == len(parcels):
        return {"status": "unchanged", "rows": meta["rows"]}
    with tempfile.TemporaryDirectory() as tmp:
        roads = Path(tmp) / "roads.zip"
        roads.write_bytes(c.fetch(ROADS_URL))
        out, changed = publish(roads)
    return {"status": "updated" if changed else "unchanged", "rows": out["meta"]["rows"]}


if __name__ == "__main__":
    sys.exit(main())
