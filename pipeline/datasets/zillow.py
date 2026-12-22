"""Zillow Home Value Index (ZHVI) for the county and its neighbors, the ZIP, and nearby metro areas.

Source:   Zillow Research CSVs, pipeline/sources.yaml `zillow_zhvi_county`, `zillow_zhvi_zip`, `zillow_zhvi_metro`.
Schedule: checked weekly (a HEAD request; the file is downloaded only when it changed); Zillow updates monthly.
Output:   data/published/market_county.json, market_zip.json, market_metro.json.
"""
from __future__ import annotations

from typing import Any

from .. import common as c
from ..parsers import market_census as mc
from .base import Context, publish, unchanged, unchanged_digest, version_key


PARSER = "market-v2"


def _zhvi(ctx: Context, dataset: str, match_list: list[dict[str, str]], geography: str) -> dict[str, Any]:
    url = ctx.cfg["url"]
    if ctx.offline:
        data = ctx.get(url, ".csv")
        version = c.sha256_bytes(data)
    else:
        h = c.head(url)
        if h is None:
            raise c.FetchError(f"{url} not found")
        version = version_key([url, h["etag"], h["last_modified"], h["length"]])
        prev = unchanged_digest(dataset, version, PARSER)
        have = (c.read_json(c.PUBLISHED / f"{dataset}.json") or {}).get("series", {})
        # A ZIP or county newly added to the config needs the file again even when Zillow has not changed it.
        if prev and all("-".join(m.values()) in have for m in match_list):
            return unchanged(prev)
        data = c.fetch(url, timeout=300)
    series = {}
    for match in match_list:
        rows = mc.zhvi_rows(data, match)
        key = "-".join(match.values())
        if not rows:
            series[key] = {"available": False, "points": [], "reason": "region not in provider file"}
            continue
        r = rows[0]
        series[key] = {"available": True, **{k: v for k, v in r.items() if k != "points"},
                       "points": r["points"], "trailing": mc.trailing(r["points"])}
    avail = [s for s in series.values() if s["available"]]
    through = max((s["points"][-1][0] for s in avail), default=None)
    meta = {
        "dataset": dataset, "parser_version": PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": ctx.cfg["definitions"], "download_url": url,
        "data_through": through, "rows": sum(len(s["points"]) for s in avail), "geography": geography,
        "definition": ("Zillow Home Value Index (ZHVI): a smoothed, seasonally adjusted measure of the typical "
                       "home value for homes in the 35th to 65th percentile range, all home types. It is a "
                       "modeled estimate of value, not a count or average of recorded sale prices."),
        "attribution": "Data: Zillow Home Value Index (ZHVI), Zillow Research, zillow.com/research/data.",
    }
    changed, _ = publish(dataset, {"meta": meta, "series": series}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": meta["rows"], "data_through": through}


def run_county(ctx: Context) -> dict[str, Any]:
    return _zhvi(ctx, "market_county", [ctx.cfg["match"], *ctx.cfg.get("neighbors", [])], "county")


def run_zip(ctx: Context) -> dict[str, Any]:
    # Every focus ZIP in the region (#236), so 22740 (Sperryville) has the same series as 22727.
    return _zhvi(ctx, "market_zip", [{"RegionName": z} for z in c.focus_zips(c.load_config())], "zip")


def run_metro(ctx: Context) -> dict[str, Any]:
    return _zhvi(ctx, "market_metro", [{"RegionName": m} for m in ctx.cfg["metros"]], "metro")
