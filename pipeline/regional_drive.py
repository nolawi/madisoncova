"""Build regional drive estimates from the 2024 TIGER/Line county roads.

Run python3 -m pipeline.regional_drive --roads-dir DIRECTORY after downloading the
county ZIP files listed in the tiger_regional_roads entry of pipeline/sources.yaml.
"""
from __future__ import annotations

import argparse
from pathlib import Path

from . import areas, common as c
from .drive_times import Router, SPEEDS, build_graph, dijkstra, read_roads

# Apply the local model's speeds to public roads and include highway ramps.
REGIONAL_SPEEDS = {key: SPEEDS[key] for key in ("S1100", "S1200", "S1400")} | {"S1630": 25}
SOURCE_ID = "tiger_regional_roads"


def build(directory: Path) -> dict:
    config = c.load_config()["sources"][SOURCE_ID]
    vintage = config["vintage"]
    county_files = [directory / f"tl_{vintage}_{fips}_roads.zip" for fips in config["counties"]]
    graph = build_graph(line for filename in county_files for line in read_roads(filename, REGIONAL_SPEEDS))
    center = areas.load_definitions()["center"]
    communities = c.read_json(c.PUBLISHED / "communities.json")["communities"]
    blue_ridge = next(point for point in communities if point["name"] == "Criglersville")
    origins = [center, blue_ridge]
    router = Router(graph, (center["lon"], center["lat"]))
    rows = [{"name": point["name"], "park": point.get("park", False), "minutes": []}
            for point in config["destinations"]]
    for origin in origins:
        if origin is not center:
            router.times.clear()
            router.times = dijkstra(graph, router.nearest(origin["lon"], origin["lat"]))
        for row, point in zip(rows, config["destinations"], strict=True):
            route = router.route(point["lon"], point["lat"])
            if not route or route["min"] <= 0:
                raise ValueError(f"No connected route from {origin['name']} to {point['name']}")
            row["minutes"].append(route["min"])
    return {
        "meta": {"dataset": "regional_drive", "source_id": SOURCE_ID, "vintage": vintage,
                 "source_url": config["landing_page"], "rows": len(rows)},
        "origins": [origin["name"] for origin in origins],
        "routes": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--roads-dir", type=Path, required=True)
    args = parser.parse_args()
    output = build(args.roads_dir)
    target = c.PUBLISHED / "regional_drive.json"
    previous = c.read_json(target) or {}
    output["meta"]["imported_at"] = previous.get("meta", {}).get("imported_at")
    if previous != output:
        output["meta"]["imported_at"] = c.now_iso()
        c.write_if_changed(target, output)
    print(f"regional_drive rows={output['meta']['rows']}")


if __name__ == "__main__":
    main()
