"""Adapter: Madison County verified reassessment sales (PDF, or XLSX if the county supplies it).

Parsing produces parcel rows; `build_transactions` groups rows into transactions by
(county FIPS, instrument year, instrument number) so a bundled sale's price counts once.
"""
from __future__ import annotations

import datetime as dt
import io
import re
from collections import Counter
from dataclasses import dataclass, field
from typing import Any, Iterable

EXPECTED_HEADER = ["MRECNO", "MAP-#", "PRICE", "MONTH", "DAY", "YEAR", "INST. YR.", "INST. #",
                   "ACREAGE", "TOTAL PRIOR VAL", "PROPOSED TOTAL", "MULTI SALE PROPOSED TTL"]


class SchemaError(ValueError):
    pass


@dataclass
class SaleRow:
    line: int
    map_id: str
    price: int | None
    month: int | None
    day: int | None
    year: int | None
    inst_year: int | None   # 4-digit
    inst_no: str | None
    acreage: float | None
    problems: list[str] = field(default_factory=list)


def _money(s: Any) -> int | None:
    if s is None:
        return None
    t = re.sub(r"[$,\s]", "", str(s))
    if not t:
        return None
    try:
        return int(round(float(t)))
    except ValueError:
        return None


def _int(s: Any) -> int | None:
    t = str(s or "").strip()
    if not t:
        return None
    try:
        return int(float(t))
    except ValueError:
        return None


def _float(s: Any) -> float | None:
    t = str(s or "").replace(",", "").strip()
    if not t:
        return None
    try:
        return float(t)
    except ValueError:
        return None


def normalize_map_id(s: str) -> str:
    return re.sub(r"\s+", "", str(s or "")).upper().strip("-")


def _norm_header(cells: Iterable[Any]) -> list[str]:
    return [re.sub(r"\s+", " ", str(c or "")).strip().upper() for c in cells]


def rows_from_cells(table_rows: Iterable[list[Any]]) -> list[SaleRow]:
    """Convert raw cell rows (from PDF tables or XLSX) into SaleRows. Validates header."""
    out: list[SaleRow] = []
    header_seen = False
    for i, cells in enumerate(table_rows):
        norm = _norm_header(cells)
        if norm and norm[0] == "MRECNO":
            if norm[: len(EXPECTED_HEADER)] != EXPECTED_HEADER:
                raise SchemaError(f"unexpected header: {norm}")
            header_seen = True
            continue
        if not header_seen or not any(norm):
            continue
        cells = list(cells) + [None] * (12 - len(cells))
        map_id = normalize_map_id(cells[1])
        if not map_id:
            continue
        iy = _int(cells[6])
        if iy is not None and iy < 100:
            iy += 2000
        inst_no = str(cells[7]).strip() if cells[7] not in (None, "") else None
        if inst_no is not None:
            inst_no = inst_no.lstrip("0") or "0"
        row = SaleRow(line=i, map_id=map_id, price=_money(cells[2]), month=_int(cells[3]),
                      day=_int(cells[4]), year=_int(cells[5]), inst_year=iy, inst_no=inst_no,
                      acreage=_float(cells[8]))
        out.append(row)
    if not header_seen:
        raise SchemaError("header row not found")
    return out


def parse_pdf(data: bytes) -> tuple[list[SaleRow], dict[str, Any]]:
    import pdfplumber

    cells: list[list[Any]] = []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        meta = dict(pdf.metadata or {})
        for page in pdf.pages:
            for table in page.extract_tables():
                cells.extend(table)
    created = meta.get("CreationDate", "")
    m = re.match(r"D:(\d{4})(\d{2})(\d{2})", str(created))
    info = {"source_date": f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if m else None,
            "source_title": str(meta.get("Title", ""))}
    return rows_from_cells(cells), info


def parse_xlsx(data: bytes) -> tuple[list[SaleRow], dict[str, Any]]:
    import openpyxl

    wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    cells: list[list[Any]] = []
    for ws in wb.worksheets:
        cells.extend([list(r) for r in ws.iter_rows(values_only=True)])
    return rows_from_cells(cells), {"source_date": None, "source_title": "manual XLSX import"}


def _safe_date(y: int | None, m: int | None, d: int | None) -> str | None:
    try:
        return dt.date(y, m, d).isoformat() if y and m and d else None
    except ValueError:
        return None


def build_transactions(rows: list[SaleRow], fips: str) -> list[dict[str, Any]]:
    groups: dict[str, list[SaleRow]] = {}
    order: list[str] = []
    for r in rows:
        if r.inst_year and r.inst_no:
            key = f"{fips}-{r.inst_year}-{r.inst_no}"
        else:
            key = f"{fips}-noinst-{r.line}"
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(r)

    txs: list[dict[str, Any]] = []
    for key in order:
        members = groups[key]
        flags: list[str] = []
        has_inst = "-noinst-" not in key
        if not has_inst:
            flags.append("missing_instrument")

        prices = Counter(r.price for r in members if r.price is not None)
        if len(prices) > 1:
            flags.append("price_mismatch")
        price = prices.most_common(1)[0][0] if prices else None
        if price is None or price <= 0:
            flags.append("missing_price")

        dates = Counter(_safe_date(r.year, r.month, r.day) for r in members)
        if None in dates:
            flags.append("invalid_date")
            dates.pop(None)
        if len(dates) > 1:
            flags.append("date_mismatch")
        date = sorted(dates, key=lambda d: (-dates[d], d))[0] if dates else None
        if date and has_inst and int(date[:4]) != members[0].inst_year:
            flags.append("instrument_year_differs")

        parcels: list[dict[str, Any]] = []
        seen: set[str] = set()
        for r in members:
            if r.map_id in seen:
                if "duplicate_parcel" not in flags:
                    flags.append("duplicate_parcel")
                continue
            seen.add(r.map_id)
            acre = r.acreage if (r.acreage is not None and r.acreage > 0) else None
            parcels.append({"map_id": r.map_id, "acreage": acre})
        known = [p["acreage"] for p in parcels if p["acreage"] is not None]
        acreage_complete = len(known) == len(parcels)
        if not acreage_complete:
            flags.append("acreage_incomplete")
        total = round(sum(known), 3) if known else None

        txs.append({
            "id": key,
            "date": date,
            "year": int(date[:4]) if date else None,
            "price": price,
            "instrument": {"year": members[0].inst_year, "number": members[0].inst_no} if has_inst else None,
            "parcels": parcels,
            "parcel_count": len(parcels),
            "total_acreage": total,
            "acreage_complete": acreage_complete,
            "land_use": "unknown",     # no verified classification in this source
            "flags": sorted(flags),
            "uncertain": bool({"missing_instrument", "price_mismatch", "date_mismatch",
                               "invalid_date", "missing_price"} & set(flags)),
        })
    txs.sort(key=lambda t: (t["date"] or "", t["id"]))
    return txs


def validate(rows: list[SaleRow], txs: list[dict[str, Any]], *, min_rows: int) -> list[str]:
    """Return blocking errors. Non-blocking oddities stay as per-transaction flags."""
    errors: list[str] = []
    if len(rows) < min_rows:
        errors.append(f"only {len(rows)} rows (< {min_rows})")
    bad_price = sum(1 for t in txs if "missing_price" in t["flags"])
    if bad_price > max(2, len(txs) * 0.02):
        errors.append(f"{bad_price} transactions without price")
    bad_date = sum(1 for t in txs if t["date"] is None)
    if bad_date > max(2, len(txs) * 0.02):
        errors.append(f"{bad_date} transactions without valid date")
    years = [t["year"] for t in txs if t["year"]]
    if years and (min(years) < 1990 or max(years) > dt.date.today().year + 1):
        errors.append(f"date range out of bounds {min(years)}-{max(years)}")
    mism = sum(1 for t in txs if "price_mismatch" in t["flags"])
    if mism > max(3, len(txs) * 0.05):
        errors.append(f"{mism} instrument groups with inconsistent prices")
    return errors


def summarize(txs: list[dict[str, Any]], rows: list[SaleRow]) -> dict[str, Any]:
    dates = [t["date"] for t in txs if t["date"]]
    by_year = Counter(t["year"] for t in txs if t["year"])
    return {
        "row_count": len(rows),
        "transaction_count": len(txs),
        "multi_parcel_transactions": sum(1 for t in txs if t["parcel_count"] > 1),
        "uncertain_transactions": sum(1 for t in txs if t["uncertain"]),
        "date_min": min(dates) if dates else None,
        "date_max": max(dates) if dates else None,
        "transactions_by_year": {str(k): v for k, v in sorted(by_year.items())},
        "flag_counts": dict(sorted(Counter(f for t in txs for f in t["flags"]).items())),
    }
