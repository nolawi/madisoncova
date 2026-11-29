"""County verified sales.

Source:   Madison County verified sale data (PDF, or the county's XLSX via --manual), pipeline/sources.yaml `county_verified_sales`.
Schedule: checked weekly; the county publishes once per reassessment cycle.
Output:   data/published/sales.json (one record per sale, grouped by deed instrument).
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from .. import common as c
from ..parsers import county_sales
from .base import Context, publish, unchanged, unchanged_digest


PARSER = "sales-v2"


def run(ctx: Context) -> dict[str, Any]:
    if ctx.manual_path:
        data = Path(ctx.manual_path).read_bytes()
        suffix = Path(ctx.manual_path).suffix.lower()
        c.cache_raw(ctx.source_id, data, suffix)
    else:
        data = ctx.get(ctx.cfg["url"], ".pdf", timeout=90)
        suffix = ".pdf"
    digest = c.sha256_bytes(data)
    prev = unchanged_digest("sales", digest, PARSER)
    if prev:
        return unchanged(prev)

    if suffix in (".xlsx", ".xlsm"):
        rows, info = county_sales.parse_xlsx(data)
    else:
        if not data.startswith(b"%PDF"):
            raise county_sales.SchemaError("payload is not a PDF")
        rows, info = county_sales.parse_pdf(data)
    fips = ctx.county["fips"]
    txs = county_sales.build_transactions(rows, fips)
    errors = county_sales.validate(rows, txs, min_rows=int(ctx.cfg.get("min_rows", 1)))
    if errors:
        raise county_sales.SchemaError("; ".join(errors))
    summary = county_sales.summarize(txs, rows)
    meta = {
        "dataset": "sales",
        "parser_version": PARSER,
        "source_id": ctx.source_id,
        "source_title": ctx.cfg["title"],
        "source_url": ctx.cfg["url"],
        "landing_page": ctx.cfg.get("landing_page"),
        "source_date": info.get("source_date"),
        "county_fips": fips,
        "geography": "Madison County, Virginia (county boundary)",
        "label": "Historical verified reassessment sales",
        "rows": summary["row_count"],
        "data_from": summary["date_min"],
        "data_through": summary["date_max"],
        "summary": summary,
        "coverage_note": (
            "Sales the county reassessor verified for the 2025 general reassessment. This is a "
            "screened subset of recorded deeds, not every transfer, and coverage is uneven by month."),
    }
    changed, prev_meta = publish("sales", {"meta": meta, "transactions": txs},
                                 source_ids=[ctx.source_id], source_digest=digest)
    changes = {}
    if prev_meta:
        changes = {"transactions": summary["transaction_count"] - prev_meta.get("summary", {}).get("transaction_count", 0)}
    return {"status": "updated" if changed else "unchanged", "rows": summary["row_count"],
            "data_through": summary["date_max"], "changes": changes}
