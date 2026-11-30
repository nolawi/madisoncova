"""Households with a broadband subscription (ACS table B28002), Madison County, its neighbors and Virginia.

Source:   Census table-based summary files, pipeline/sources.yaml `acs5_broadband` (one file per ACS vintage).
Schedule: checked monthly; the Census Bureau releases each December.
Output:   data/published/broadband.json (one entry per 5-year period from 2017-2021 on).
"""
from __future__ import annotations

import datetime
from typing import Any

from .. import common as c
from ..parsers import market_census as mc
from .base import Context, publish, unchanged, unchanged_digest, version_key


PARSER = "broadband-v1"
# Table-based summary files start with the 2021 vintage (2017-2021).
FIRST_VINTAGE = 2021


def _geo_ids(ctx: Context) -> dict[str, str]:
    """GEO_ID -> state+county FIPS (or the state FIPS for Virginia)."""
    st, co = ctx.county["state_fips"], ctx.county["county_fips"]
    ids = {f"0500000US{st}{co}": f"{st}{co}", f"0400000US{st}": st}
    for n in ctx.cfg["neighbors"]:
        ids[f"0500000US{st}{n}"] = f"{st}{n}"
    return ids


def run(ctx: Context) -> dict[str, Any]:
    geo_ids = _geo_ids(ctx)
    tmpl = ctx.cfg["url"]
    this = datetime.date.today().year
    years = list(range(FIRST_VINTAGE, this + 1))
    if ctx.offline:
        heads: dict[int, Any] = {}
        present = list(range(FIRST_VINTAGE, int(ctx.cfg.get("offline_year", 2024)) + 1))
    else:
        heads = {}
        for y in years:
            try:
                heads[y] = c.head(tmpl.format(year=y))
            except c.FetchError:  # www2 answers 401/403 for years not yet released
                heads[y] = None
        present = [y for y in years if heads.get(y)]
    if not present:
        raise c.FetchError("no ACS B28002 files found")
    version = version_key([[y, heads.get(y)] for y in present] + [sorted(geo_ids)])
    if not ctx.offline:
        prev = unchanged_digest("broadband", version, PARSER)
        if prev:
            return unchanged(prev)
    periods = []
    for y in present:
        url = tmpl.format(year=y)
        data = c.fetch(url, timeout=180) if not ctx.offline else ctx.get(url, f"-{y}.dat")
        if not ctx.offline:
            c.cache_raw(ctx.source_id, data, f"-{y}.dat")
        parsed = mc.acs_rows(data, list(geo_ids))
        geos = {}
        for gid, fips in geo_ids.items():
            if gid not in parsed:
                raise ValueError(f"{gid} missing from B28002 {y}")
            r = parsed[gid]
            total, bb = r["B28002_001"], r["B28002_004"]
            geos[fips] = {"households": total, "broadband": bb,
                          "share": round(bb["e"] / total["e"], 4) if total.get("e") and bb.get("e") is not None else None}
        periods.append({"vintage": y, "period": f"{y - 4}-{y}", "geos": geos})
    st = ctx.county["state_fips"]
    meta = {
        "dataset": "broadband", "parser_version": PARSER, "source_id": ctx.source_id,
        "source_title": f"American Community Survey 5-year estimates, table B28002, {present[0] - 4}-{present[-1]}",
        "source_url": "https://www.census.gov/programs-surveys/acs/data/summary-file.html",
        "data_from": f"{present[0] - 4}", "data_through": f"{present[-1]}-12-31", "rows": len(periods) * len(geo_ids),
        "focus": f"{st}{ctx.county['county_fips']}", "state": st,
        "names": {f"{st}{ctx.county['county_fips']}": "Madison", st: "Virginia", **ctx.cfg["names"]},
        "note": ("Households with a broadband subscription of any type (cable, fiber, DSL, satellite, fixed wireless or "
                 "a cellular data plan), from ACS table B28002. Survey estimates pooled over five years, with 90% "
                 "margins of error; neighboring 5-year periods share years, so changes between them are smaller than "
                 "year-to-year change. This counts subscriptions, not where service is available."),
    }
    changed, _ = publish("broadband", {"meta": meta, "periods": periods}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"], "data_through": meta["data_through"]}
