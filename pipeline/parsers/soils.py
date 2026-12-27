"""USDA soil survey (SSURGO) tables: the septic rating of each soil map unit, and the share of each parcel per rating."""
from __future__ import annotations

import json
from collections import defaultdict
from typing import Any, Iterable

# Order of the figures published for each parcel. What is left of 100 has no rating (rock land, water).
RATINGS = ("Very limited", "Somewhat limited", "Not limited")
UNRATED = len(RATINGS)


def rows(body: bytes) -> list[dict[str, Any]]:
    """The rows of a Soil Data Access answer (JSON+COLUMNNAME: the column names come first). An empty result is `{}`."""
    try:
        table = json.loads(body).get("Table", [])
    except (ValueError, AttributeError) as exc:
        raise ValueError(f"not a Soil Data Access answer: {body[:80]!r}") from exc
    return [dict(zip(table[0], r)) for r in table[1:]] if table else []


def unit_ratings(components: Iterable[dict[str, Any]]) -> dict[str, int]:
    """Map unit -> index in RATINGS (or UNRATED): the rating that covers most of the unit; the stricter one on a tie."""
    cover: dict[str, list[int]] = defaultdict(lambda: [0] * (UNRATED + 1))
    for r in components:
        name = r["rating"]
        if name and name not in RATINGS and name != "Not rated":
            raise ValueError(f"unknown septic rating {name!r}")
        cover[r["mukey"]][RATINGS.index(name) if name in RATINGS else UNRATED] += int(r["percent"] or 0)
    return {unit: shares.index(max(shares)) for unit, shares in cover.items()}


def whole_percents(parts: list[float]) -> list[int]:
    """Whole percents that add up to 100, rounding up the parts with the largest remainders."""
    exact = [100 * p / sum(parts) for p in parts]
    out = [int(x) for x in exact]
    for i in sorted(range(len(parts)), key=lambda i: out[i] - exact[i])[:100 - sum(out)]:
        out[i] += 1
    return out


def septic_share(polygons: list[dict[str, Any]], ratings: dict[str, int], features: list[dict[str, Any]]) -> dict[str, list[int]]:
    """Parcel ID -> percent of its surveyed area in each of RATINGS. Parcels mostly outside the survey are left out."""
    import shapely
    from shapely.geometry import shape

    soils = shapely.make_valid(shapely.from_wkt([p["wkt"] for p in polygons]))
    kind = [ratings.get(p["mukey"], UNRATED) for p in polygons]
    tree = shapely.STRtree(soils)
    out: dict[str, list[int]] = {}
    for f in features:
        outline = shapely.make_valid(shape(f["geometry"]))
        near = tree.query(outline, predicate="intersects")
        area = [0.0] * (UNRATED + 1)
        for i, a in zip(near, shapely.area(shapely.intersection(soils[near], outline))):
            area[kind[i]] += float(a)
        if sum(area) <= outline.area / 2:   # the simplified outlines leave slivers, so a full match is not expected
            continue
        out[f["properties"]["id"]] = whole_percents(area)[:UNRATED]
    return out
