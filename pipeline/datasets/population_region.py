"""Census Bureau population estimates for every county in the region, by one method, so they can be compared.

Source:   Census county totals file, pipeline/sources.yaml `census_popest`.
Schedule: checked monthly; a new vintage each spring (raise `vintage` in sources.yaml).
Output:   data/published/population_region.json: the 2020 base and each July 1 estimate per county.
"""
from __future__ import annotations

import csv
import io
from typing import Any

from .. import common as c
from .base import Context, publish, unchanged, unchanged_digest

PARSER = "popest-v1"


def parse(data: bytes, fips: list[str], vintage: int) -> dict[str, Any]:
    """{fips: {base, points}} from the national county file. Fails on a missing column or county."""
    reader = csv.DictReader(io.StringIO(data.decode("latin-1")))
    years = range(2020, vintage + 1)
    need = {"STATE", "COUNTY", "ESTIMATESBASE2020", *(f"POPESTIMATE{y}" for y in years)}
    if missing := need - set(reader.fieldnames or []):
        raise ValueError(f"Census population file lacks {sorted(missing)}")
    out = {}
    for r in reader:
        key = r["STATE"].zfill(2) + r["COUNTY"].zfill(3)
        if key in fips:
            out[key] = {"base": int(r["ESTIMATESBASE2020"]),
                        "points": [{"year": y, "population": int(r[f"POPESTIMATE{y}"])} for y in years]}
    if absent := set(fips) - set(out):
        raise ValueError(f"no population row for {sorted(absent)}")
    return out


def run(ctx: Context) -> dict[str, Any]:
    vintage = int(ctx.cfg["vintage"])
    counties = c.region_counties(c.load_config())
    raw = ctx.get(ctx.cfg["url"].format(year=vintage), ".csv")
    digest = c.sha256_bytes(raw + ",".join(sorted(counties)).encode())
    if prev := unchanged_digest("population_region", digest, PARSER):
        return unchanged(prev)
    rows = parse(raw, list(counties), vintage)
    meta = {"dataset": "population_region", "parser_version": PARSER, "source_id": ctx.source_id,
            "source_title": ctx.cfg["title"], "source_url": ctx.cfg["landing_page"],
            "data_from": "2020-04-01", "data_through": f"{vintage}-07-01", "rows": len(rows), "geography": "county",
            "note": "Estimates, restated each year. `base` is the April 1, 2020 estimates base."}
    changed, _ = publish("population_region", {"meta": meta, "counties": rows}, source_ids=[ctx.source_id], source_digest=digest)
    return {"status": "updated" if changed else "unchanged", "rows": len(rows), "data_through": meta["data_through"]}
