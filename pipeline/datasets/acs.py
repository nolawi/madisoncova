"""American Community Survey 5-year estimates for the county, its ZCTAs and the edge counties.

Source:   Census table-based summary files, pipeline/sources.yaml `acs5`.
Schedule: checked monthly; the Census Bureau releases each December.
Output:   data/published/census.json.
"""
from __future__ import annotations

import datetime
from typing import Any

from .. import common as c
from ..parsers import market_census as mc
from .base import Context, publish, unchanged, unchanged_digest, version_key


PARSER = "acs-v1"


def _latest_acs_year(ctx: Context) -> int:
    tmpl = ctx.cfg["url"]
    this = datetime.date.today().year
    for y in range(this, this - 5, -1):
        try:
            if c.head(tmpl.format(year=y, table=ctx.cfg["tables"][0])):
                return y
        except c.FetchError:  # www2 answers 401/403 for directories that do not exist yet
            continue
    raise c.FetchError("no ACS 5-year table-based files found in the last 5 years")


def run(ctx: Context) -> dict[str, Any]:
    st, co = ctx.county["state_fips"], ctx.county["county_fips"]
    # Every focus ZIP in the region (#236): ZCTA 22740 (Sperryville) beside 22727.
    cfg = c.load_config()
    zips = c.focus_zips(cfg)
    edges = {f: x["name"] for f, x in c.region_counties(cfg).items() if x["role"] == "edge"}
    geo_ids = {f"0500000US{st}{co}": "county"} | {f"860Z200US{z}": f"zcta-{z}" for z in zips} \
        | {f"0500000US{f}": f"county-{f}" for f in edges}
    tmpl = ctx.cfg["url"]
    year = _latest_acs_year(ctx) if not ctx.offline else int(ctx.cfg.get("offline_year", 2024))
    urls = [tmpl.format(year=year, table=t) for t in ctx.cfg["tables"]]
    heads = [] if ctx.offline else [[u, c.head(u)] for u in urls]
    if any(h is None for _, h in heads):
        raise c.FetchError("some ACS tables missing: " + ", ".join(u for u, h in heads if h is None))
    version = version_key([year, heads, sorted(geo_ids)])
    if not ctx.offline:
        prev = unchanged_digest("census", version, PARSER)
        if prev:
            return unchanged(prev)
    geos: dict[str, dict[str, Any]] = {g: {} for g in geo_ids.values()}
    for t, u in zip(ctx.cfg["tables"], urls):
        data = c.fetch(u, timeout=180) if not ctx.offline else ctx.get(u, f"-{t}.dat")
        if not ctx.offline:
            c.cache_raw(ctx.source_id, data, f"-{t}.dat")
        parsed = mc.acs_rows(data, list(geo_ids))
        for gid, label in geo_ids.items():
            if gid not in parsed:
                raise ValueError(f"{gid} missing from {t}")
            geos[label].update(parsed[gid])
    meta = {
        "dataset": "census", "parser_version": PARSER, "source_id": ctx.source_id,
        "source_title": f"American Community Survey 5-year estimates, {year - 4}-{year}",
        "source_url": "https://www.census.gov/programs-surveys/acs/data/summary-file.html",
        "vintage": year, "period": f"{year - 4}-{year}", "data_through": f"{year}-12-31",
        "rows": sum(len(v) for v in geos.values()), "tables": ctx.cfg["tables"],
        "geographies": {"county": f"Madison County, Virginia (FIPS {st}{co})",
                        **{f"zcta-{z}": f"ZCTA {z} (Census approximation of ZIP {z}, 2020 boundaries)" for z in zips},
                        **{f"county-{f}": f"{name} (FIPS {f})" for f, name in edges.items()}},
        "note": ("ACS figures are survey estimates with 90% margins of error, pooled over five years. "
                 "They are not counts. Decennial census figures are enumerations."),
    }
    changed, _ = publish("census", {"meta": meta, "geos": geos}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"], "data_through": meta["data_through"]}
