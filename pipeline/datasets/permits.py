"""Census Building Permits Survey, county annual totals since 2000 and the current year so far.

Source:   Census BPS county files, pipeline/sources.yaml `census_bps`.
Schedule: checked monthly; a year-to-date file comes out each month, the annual file each spring.
Output:   data/published/permits.json: Madison's years, and `compare`: single-family houses and their declared
          value per year for the neighboring counties and Virginia (all localities), from the same files.
          `ytd`: single-family houses so far in the year after the last annual file, beside the same months a
          year earlier. Kept apart so a part year is never read as a full one.
"""
from __future__ import annotations

import datetime
from typing import Any

from .. import common as c
from ..parsers import building_permits as bp
from .base import Context, publish, unchanged, unchanged_digest, version_key


PARSER = "bps-v3"


def latest_ytd(url: str, year: int, today: datetime.date) -> tuple[int, bytes] | None:
    """The newest usable year-to-date file of `year`: (month, its bytes), or None before the first one.

    Before a month is released the server can answer with an HTML "Request Rejected" page and status 200, so a file
    counts only when it starts like a BPS file; otherwise the month before it is used.
    """
    for month in range(12 if today.year > year else today.month, 0, -1):
        u = ytd_url(url, year, month)
        if c.head(u) and (raw := c.fetch(u, timeout=90)).startswith(b"Survey,"):
            return month, raw
    return None


def ytd_url(url: str, year: int, month: int) -> str:
    return url.format(yy=f"{year % 100:02d}", mm=f"{month:02d}")


def ytd_counties(now: str, before: str, state: str, keys: list[str]) -> dict[str, Any]:
    """Houses so far this year and in the same months a year earlier, by county, from two year-to-date files."""
    a, b = bp.single_family(now, state, keys), bp.single_family(before, state, keys)
    return {f"{state}{k}": {"units_1": a[k]["units_1"], "reported_1": a[k]["reported_1"],
                            "before_1": b[k]["units_1"], "before_reported_1": b[k]["reported_1"]}
            for k in keys if k in a and k in b}


def run(ctx: Context) -> dict[str, Any]:
    st, co = ctx.county["state_fips"], ctx.county["county_fips"]
    today = datetime.date.today()
    years = list(range(2000, today.year + 1))
    urls = {y: ctx.cfg["url"].format(year=y) for y in years}
    heads = {y: c.head(u) for y, u in urls.items()} if not ctx.offline else {}
    present = [y for y in years if heads.get(y)] if heads else years
    neighbors = list(ctx.cfg.get("neighbors", []))
    names = ctx.cfg.get("names", {})
    ytd_year = present[-1] + 1
    newest = latest_ytd(ctx.cfg["ytd_url"], ytd_year, today) if heads else None
    version = version_key([[y, heads.get(y)] for y in present] + [neighbors, newest and [newest[0], c.sha256_bytes(newest[1])]])
    prev = unchanged_digest("permits", version, PARSER)
    if prev:
        return unchanged(prev)
    rows = []
    keys = [co, *neighbors]
    compare: dict[str, Any] = {f"{st}{k}": {"name": names.get(f"{st}{k}", f"{st}{k}"), "years": []} for k in keys}
    compare[st] = {"name": names.get(st, "Virginia"), "years": []}
    for y in present:
        raw = c.fetch(urls[y], timeout=90)
        c.cache_raw(ctx.source_id, raw, f"-{y}.txt")
        text = raw.decode("latin-1")
        r = bp.county_units(text, st, co)
        rows.append(r if r else {"year": y, "missing": True})
        sf = bp.single_family(text, st, keys)
        for k in keys:
            if k in sf:
                compare[f"{st}{k}"]["years"].append({"year": y, **sf[k]})
        if "state" in sf:
            compare[st]["years"].append({"year": y, **sf["state"]})
    ytd = None
    if newest:
        month, now = newest
        before = c.fetch(ytd_url(ctx.cfg["ytd_url"], ytd_year - 1, month), timeout=90)
        c.cache_raw(ctx.source_id, now, f"-{ytd_year}-{month:02d}y.txt")
        c.cache_raw(ctx.source_id, before, f"-{ytd_year - 1}-{month:02d}y.txt")
        counties = ytd_counties(now.decode("latin-1"), before.decode("latin-1"), st, keys)
        if f"{st}{co}" not in counties:
            raise ValueError(f"no home county in the {ytd_year}-{month:02d} year-to-date files")
        ytd = {"year": ytd_year, "through": f"{ytd_year}-{month:02d}", "counties": counties}
    good = [r for r in rows if not r.get("missing")]
    if len(good) < 10:
        raise ValueError(f"only {len(good)} BPS years parsed")
    meta = {
        "dataset": "permits", "parser_version": PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": "https://www.census.gov/construction/bps/",
        "data_from": f"{good[0]['year']}", "data_through": f"{good[-1]['year']}-12-31", "rows": len(good),
        "geography": "Madison County, Virginia (permit-issuing places in the county)",
        "note": ("New privately owned housing units authorized by building permits. Counts are permits, not "
                 "completions. When a jurisdiction does not report, the Census Bureau imputes; those years are flagged. "
                 "`compare` holds single-family houses (units_1), their declared value (value_1) and the units the "
                 "place itself reported (reported_1) for neighboring counties and Virginia (sum of all localities)."),
    }
    changed, _ = publish("permits", {"meta": meta, "years": rows, "compare": compare, "ytd": ytd}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": len(good), "data_through": meta["data_through"]}
