"""Census Building Permits Survey, county annual totals since 2000.

Source:   Census BPS county files, pipeline/sources.yaml `census_bps`.
Schedule: checked monthly; annual files update each spring.
Output:   data/published/permits.json.
"""
from __future__ import annotations

import datetime
from typing import Any

from .. import common as c
from ..parsers import market_census as mc
from .base import Context, publish, unchanged, unchanged_digest, version_key


PARSER = "bps-v1"


def run(ctx: Context) -> dict[str, Any]:
    st, co = ctx.county["state_fips"], ctx.county["county_fips"]
    this = datetime.date.today().year
    years = list(range(2000, this + 1))
    urls = {y: ctx.cfg["url"].format(year=y) for y in years}
    heads = {y: c.head(u) for y, u in urls.items()} if not ctx.offline else {}
    present = [y for y in years if heads.get(y)] if heads else years
    version = version_key([[y, heads.get(y)] for y in present])
    prev = unchanged_digest("permits", version, PARSER)
    if prev:
        return unchanged(prev)
    rows = []
    for y in present:
        raw = c.fetch(urls[y], timeout=90)
        c.cache_raw(ctx.source_id, raw, f"-{y}.txt")
        r = mc.bps_county(raw.decode("latin-1"), st, co)
        rows.append(r if r else {"year": y, "missing": True})
    good = [r for r in rows if not r.get("missing")]
    if len(good) < 10:
        raise ValueError(f"only {len(good)} BPS years parsed")
    meta = {
        "dataset": "permits", "parser_version": PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": "https://www.census.gov/construction/bps/",
        "data_from": f"{good[0]['year']}", "data_through": f"{good[-1]['year']}-12-31", "rows": len(good),
        "geography": "Madison County, Virginia (permit-issuing places in the county)",
        "note": ("New privately owned housing units authorized by building permits. Counts are permits, not "
                 "completions. When a jurisdiction does not report, the Census Bureau imputes; those years are flagged."),
    }
    changed, _ = publish("permits", {"meta": meta, "years": rows}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": len(good), "data_through": meta["data_through"]}
