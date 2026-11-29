"""Decennial census race and Hispanic origin counts (PL 94-171), 2010 and 2020.

Source:   Census redistricting files, pipeline/sources.yaml `decennial`.
Schedule: checked quarterly with a HEAD request; new data every ten years.
Output:   data/published/decennial.json.
"""
from __future__ import annotations

from typing import Any

from .. import common as c
from ..parsers import market_census as mc
from .base import Context, publish, unchanged, unchanged_digest, version_key


PARSER = "decennial-v1"


def run(ctx: Context) -> dict[str, Any]:
    st, co = ctx.county["state_fips"], ctx.county["county_fips"]
    years = {2010: ctx.cfg["url_2010"], 2020: ctx.cfg["url_2020"]}
    heads = [] if ctx.offline else [[y, u, c.head(u)] for y, u in years.items()]
    version = version_key(heads)
    if not ctx.offline:
        prev = unchanged_digest("decennial", version, PARSER)
        if prev:
            return unchanged(prev)
    counts = {}
    for y, u in years.items():
        data = ctx.get(u, f"-{y}.zip", timeout=300)
        counts[str(y)] = mc.pl_county(data, y, st, co)
    for y, v in counts.items():
        if v["P1_001"] != v["P2_001"] or v["P1_001"] < 1000:
            raise ValueError(f"{y} totals inconsistent")
    meta = {
        "dataset": "decennial", "parser_version": PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": ctx.cfg["landing_page"],
        "data_through": "2020-04-01", "rows": len(counts), "geography": f"Madison County, Virginia (FIPS {st}{co})",
        "note": ("Decennial census counts are enumerations as of April 1. Race is self-reported. In 2020 the Census "
                 "Bureau changed how write-in race responses were coded, which moved some people into 'two or more "
                 "races'; 2010 and 2020 'alone' counts are not strictly comparable."),
        "labels": {"P1_001": "Total population", "P1_003": "White alone", "P1_004": "Black or African American alone",
                   "P1_005": "American Indian and Alaska Native alone", "P1_006": "Asian alone",
                   "P1_007": "Native Hawaiian and Other Pacific Islander alone", "P1_008": "Some other race alone",
                   "P1_009": "Two or more races", "P2_002": "Hispanic or Latino (any race)",
                   "P2_005": "White alone, not Hispanic", "P2_006": "Black or African American alone, not Hispanic"},
    }
    changed, _ = publish("decennial", {"meta": meta, "counts": counts}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": len(counts), "data_through": "2020-04-01"}
