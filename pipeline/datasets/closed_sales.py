"""Homes sold and median sale price per month for the home county and its edge counties (Redfin Data Center).

Source:   Redfin's monthly county file, pipeline/sources.yaml `redfin_market_tracker`. One national CSV (about
          230 MB), so only those counties' rows are kept and the raw file is not cached.
Schedule: checked weekly (a HEAD request; the file is downloaded only when it changed); Redfin updates monthly.
Output:   data/published/closed_sales.json: one row per month from `from_month`; `neighbors` holds
          the same rows for each edge county, by FIPS.
Terms:    non-commercial use only, with attribution to Redfin. If the site ever becomes commercial, disable it.
"""
from __future__ import annotations

import csv
import io
from typing import Any

from .. import common as c
from .base import Context, publish, unchanged, unchanged_digest, version_key


PARSER = "closed-sales-v2"
SOLD, MEDIAN = "HOMES SOLD", "MEDIAN SALE PRICE NSA ($)"


def _number(value: str) -> int | None:
    return None if value in ("", "NA") else round(float(value))


def parse(data: bytes, region: str, from_month: str) -> list[dict[str, Any]]:
    """Monthly rows for one county, oldest first. Fails on a missing column, a gap or a repeated month."""
    reader = csv.DictReader(io.TextIOWrapper(io.BytesIO(data), encoding="utf-8-sig", newline=""))
    missing = {"FREQUENCY", "PERIOD BEGIN", "REGION TYPE", "REGION NAME", SOLD, MEDIAN} - set(reader.fieldnames or [])
    if missing:
        raise ValueError(f"Redfin file lacks {sorted(missing)}")
    out = []
    for r in reader:
        month = r["PERIOD BEGIN"][:7]
        if (r["REGION NAME"], r["REGION TYPE"], r["FREQUENCY"]) != (region, "County", "Monthly") or month < from_month:
            continue
        sold = _number(r[SOLD])
        if sold is None:
            raise ValueError(f"no homes sold figure for {month}")
        out.append({"month": month, "sold": sold, "median": _number(r[MEDIAN])})
    if not out:
        raise ValueError(f"no monthly rows for {region}")
    out.sort(key=lambda r: r["month"])
    index = [int(r["month"][:4]) * 12 + int(r["month"][5:]) for r in out]
    if index != list(range(index[0], index[0] + len(index))):
        raise ValueError("months are repeated or have gaps")
    return out


def run(ctx: Context) -> dict[str, Any]:
    url = ctx.cfg["url"]
    names: dict[str, str] = ctx.cfg.get("neighbors", {})
    if ctx.offline:
        data = ctx.get(url, ".csv")
        version = c.sha256_bytes(data)
    else:
        h = c.head(url)
        if h is None:
            raise c.FetchError(f"{url} not found")
        version = version_key([url, h["etag"], h["last_modified"], h["length"], ctx.cfg["match"], ctx.cfg["from_month"], names])
        prev = unchanged_digest("closed_sales", version, PARSER)
        if prev:
            return unchanged(prev)
        data = c.fetch(url, timeout=300, max_bytes=600 * 1024 * 1024)
    months = parse(data, ctx.cfg["match"], ctx.cfg["from_month"])
    neighbors = {fips: {"name": name, "months": parse(data, name, ctx.cfg["from_month"])} for fips, name in names.items()}
    meta = {
        "dataset": "closed_sales", "parser_version": PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": ctx.cfg["landing_page"], "download_url": url,
        "data_from": months[0]["month"], "data_through": months[-1]["month"], "rows": len(months), "geography": "county",
        "attribution": "Data: Redfin, a national real estate brokerage (redfin.com/news/data-center). Non-commercial use only.",
    }
    changed, _ = publish("closed_sales", {"meta": meta, "months": months, "neighbors": neighbors}, source_ids=[ctx.source_id], source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": len(months), "data_through": meta["data_through"]}
