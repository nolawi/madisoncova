"""How the soil survey rates each parcel's soil for a conventional septic drainfield.

Source:   USDA NRCS soil survey (SSURGO) through Soil Data Access, pipeline/sources.yaml `usda_soils`; also reads parcels.geojson.
Schedule: checked weekly; downloads (about 30 MB) only when the survey or the parcel outlines changed. Run after parcels.
Output:   data/published/soils.json (percent of each parcel per rating, in the order of meta.ratings).
"""
from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from .. import common as c
from ..parsers import soils as soils_mod
from .base import Context, publish, unchanged, unchanged_digest

PARSER = "soils-v1"
PAGE = 5000

SAVED = "SELECT saverest FROM sacatalog WHERE areasymbol='{area}'"
COMPONENTS = """SELECT mu.mukey, co.comppct_r AS [percent], ci.interphrc AS rating
FROM legend l JOIN mapunit mu ON mu.lkey = l.lkey JOIN component co ON co.mukey = mu.mukey
LEFT JOIN cointerp ci ON ci.cokey = co.cokey AND ci.mrulename = '{rule}' AND ci.ruledepth = 0
WHERE l.areasymbol = '{area}'"""
# Outlines are simplified to about 3 meters, finer than the survey's own accuracy.
POLYGONS = """SELECT TOP {page} mupolygonkey, mukey, mupolygongeo.Reduce(0.00003).STAsText() AS wkt
FROM mupolygon WHERE areasymbol = '{area}' AND mupolygonkey > {after} ORDER BY mupolygonkey"""


def run(ctx: Context) -> dict[str, Any]:
    area, rule = ctx.cfg["survey_area"], ctx.cfg["rule"]
    if ctx.offline:
        raise c.FetchError(f"offline and no cached copy for {ctx.source_id}")

    def ask(query: str, **values: Any) -> list[dict[str, Any]]:
        body = json.dumps({"format": "JSON+COLUMNNAME", "query": query.format(area=area, rule=rule, **values)}).encode()
        return soils_mod.rows(c.fetch(ctx.cfg["url"], method="POST", data=body, headers={"Content-Type": "application/json"}, timeout=120))

    saved = ask(SAVED)
    if not saved:
        raise ValueError(f"no soil survey {area}")
    published = datetime.strptime(saved[0]["saverest"].split()[0], "%m/%d/%Y").date().isoformat()
    outlines = (c.PUBLISHED / "parcels.geojson").read_bytes()
    digest = c.sha256_bytes(f"{area}|{saved[0]['saverest']}|{rule}|".encode() + outlines)
    prev = unchanged_digest("soils", digest, PARSER)
    if prev:
        return unchanged(prev)

    ratings = soils_mod.unit_ratings(ask(COMPONENTS))
    polygons: list[dict[str, Any]] = []
    while page := ask(POLYGONS, page=PAGE, after=polygons[-1]["mupolygonkey"] if polygons else 0):
        polygons += page
    if not polygons:
        raise ValueError(f"no soil outlines for {area}")
    shares = soils_mod.septic_share(polygons, ratings, json.loads(outlines)["features"])
    if len(shares) < int(ctx.cfg.get("min_rows", 1)):
        raise ValueError(f"only {len(shares)} parcels with a soil rating (< {ctx.cfg.get('min_rows')})")
    meta = {
        "dataset": "soils", "parser_version": PARSER, "source_id": ctx.source_id, "source_title": ctx.cfg["title"],
        "source_url": ctx.cfg["landing_page"], "source_date": published, "data_through": published,
        "rows": len(shares), "county_fips": ctx.county["fips"], "ratings": list(soils_mod.RATINGS),
        "method": "share of the parcel in soil map units with each rating for septic tank absorption fields; "
                  "each unit takes the rating covering most of it (map indication)",
    }
    changed, _ = publish("soils", {"meta": meta, "parcels": shares}, source_ids=[ctx.source_id, "vgin_parcels"], source_digest=digest)
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"], "data_through": published}
