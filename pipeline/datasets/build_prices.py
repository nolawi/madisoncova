"""Price index of new single-family houses under construction (Census), to put permit values in today's dollars.

Source:   Census Bureau, Constant Quality Price Indexes of New Single-Family Houses Under Construction,
          pipeline/sources.yaml `census_price_uc` (one XLSX, monthly since 1964).
Schedule: checked monthly; the Census Bureau updates it with each month's new residential sales release.
Output:   data/published/build_prices.json: the yearly average of the Fisher (deflator) index for every full
          calendar year, 2005 = 100. The site divides declared construction values by it (#98).
"""
from __future__ import annotations

import datetime
import io
from typing import Any

from .. import common as c
from .base import Context, publish, unchanged, unchanged_digest, version_key


PARSER = "price-uc-v1"


def parse(xlsx: bytes) -> list[dict[str, Any]]:
    """Yearly averages of the monthly Fisher and Laspeyres indexes, full calendar years only."""
    import openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(xlsx), read_only=True, data_only=True)
    ws = wb["Vertical"] if "Vertical" in wb.sheetnames else wb.worksheets[0]
    months: dict[int, list[tuple[float, float]]] = {}
    header_seen = False
    for r in ws.iter_rows(values_only=True):
        if not header_seen:
            header_seen = any(isinstance(v, str) and "Fisher" in v for v in r if v)
            continue
        when = r[0]
        if not isinstance(when, datetime.datetime):
            if header_seen and months and isinstance(when, str) and when.strip().lower().startswith("annual"):
                break  # the monthly block ends where the annual block starts
            continue
        lasp, fisher = r[2], r[3]
        if isinstance(lasp, (int, float)) and isinstance(fisher, (int, float)):
            months.setdefault(when.year, []).append((float(lasp), float(fisher)))
    out = []
    for y, ms in sorted(months.items()):
        if len(ms) == 12:
            out.append({"year": y, "laspeyres": round(sum(m[0] for m in ms) / 12, 2),
                        "fisher": round(sum(m[1] for m in ms) / 12, 2)})
    if len(out) < 20:
        raise ValueError(f"only {len(out)} full years in the price index file")
    return out


def run(ctx: Context) -> dict[str, Any]:
    url = ctx.cfg["url"]
    h = c.head(url) if not ctx.offline else None
    version = version_key([url, h])
    prev = unchanged_digest("build_prices", version, PARSER) if h else None
    if prev:
        return unchanged(prev)
    raw = ctx.get(url, ".xlsx", timeout=90)
    if not h:
        version = c.sha256_bytes(raw)
    years = parse(raw)
    meta = {
        "dataset": "build_prices", "parser_version": PARSER, "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"], "source_url": ctx.cfg["landing_page"],
        "data_from": str(years[0]["year"]), "data_through": f"{years[-1]['year']}-12-31", "rows": len(years),
        "base": "2005 = 100",
        "note": ("Yearly average of the monthly constant-quality price index of new single-family houses under "
                 "construction, United States. Fisher is the index the Census Bureau uses as a deflator for "
                 "construction spending. Full calendar years only; recent months may be revised."),
    }
    changed, _ = publish("build_prices", {"meta": meta, "years": years}, source_ids=[ctx.source_id],
                         source_digest=version)
    return {"status": "updated" if changed else "unchanged", "rows": len(years), "data_through": meta["data_through"]}
