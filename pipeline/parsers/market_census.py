"""Parsers for Zillow ZHVI CSVs, ACS table-based summary files and Census BPS county files."""
from __future__ import annotations

import csv
import io
import re
from typing import Any

# ---------------------------------------------------------------- Zillow ZHVI

def zhvi_rows(data: bytes, match: dict[str, str]) -> list[dict[str, Any]]:
    """Return matching rows from a ZHVI CSV as {meta..., points: [[YYYY-MM, value], ...]}."""
    text = io.StringIO(data.decode("utf-8"))
    reader = csv.reader(text)
    header = next(reader)
    date_cols = [(i, h) for i, h in enumerate(header) if re.match(r"\d{4}-\d{2}-\d{2}$", h)]
    if not date_cols or "RegionName" not in header:
        raise ValueError("unexpected ZHVI header")
    idx = {h: i for i, h in enumerate(header)}
    for k in match:
        if k not in idx:
            raise ValueError(f"ZHVI header lacks {k}")
    out = []
    for row in reader:
        if all(row[idx[k]].strip().zfill(len(v)) == v for k, v in match.items()):
            pts = []
            for i, h in date_cols:
                v = row[i].strip()
                if v:
                    pts.append([h[:7], round(float(v))])
            out.append({"region": row[idx["RegionName"]], "region_type": row[idx.get("RegionType", 0)],
                        "metro": row[idx["Metro"]] if "Metro" in idx else None,
                        "county": row[idx["CountyName"]] if "CountyName" in idx else None,
                        "city": row[idx["City"]] if "City" in idx else None,
                        "points": pts})
    return out


def trailing(points: list[list[Any]]) -> dict[str, Any]:
    """Explicit-period changes from a monthly series."""
    if not points:
        return {}
    last_m, last_v = points[-1]
    by = {m: v for m, v in points}

    def back(months: int):
        y, m = map(int, last_m.split("-"))
        m -= months
        while m <= 0:
            m += 12
            y -= 1
        key = f"{y:04d}-{m:02d}"
        return key, by.get(key)

    res: dict[str, Any] = {"latest_month": last_m, "latest_value": last_v}
    for label, n in (("1y", 12), ("3y", 36), ("5y", 60), ("10y", 120)):
        k, v = back(n)
        if v:
            res[f"change_{label}"] = {"from": k, "from_value": v, "pct": round((last_v / v - 1) * 100, 1)}
    return res


# ---------------------------------------------------------------- ACS summary files
MOE_CODES = {
    "-555555555": "controlled",      # estimate is controlled; no sampling error
    "-666666666": "unavailable",
    "-888888888": "not applicable",
    "-999999999": "unavailable",
    "-222222222": "unavailable",
    "-333333333": "unavailable",
}


def acs_rows(data: bytes, geo_ids: list[str]) -> dict[str, dict[str, Any]]:
    """Parse a pipe-delimited ACS table file; return {geo_id: {var: {"e":..,"m":..}}}."""
    lines = data.decode("utf-8").splitlines()
    header = lines[0].split("|")
    if header[0] != "GEO_ID":
        raise ValueError("unexpected ACS header")
    want = set(geo_ids)
    out: dict[str, dict[str, Any]] = {}
    for line in lines[1:]:
        gid, _, rest = line.partition("|")
        if gid not in want:
            continue
        vals = [gid] + rest.split("|")
        rec: dict[str, Any] = {}
        for h, v in zip(header[1:], vals[1:]):
            m = re.match(r"(B\w+?)_([EM])(\d+)$", h)
            if not m:
                continue
            var = f"{m.group(1)}_{m.group(3)}"
            slot = rec.setdefault(var, {})
            if m.group(2) == "E":
                slot["e"] = None if v in MOE_CODES or v == "" else float(v)
            else:
                if v in MOE_CODES:
                    slot["m"] = None
                    slot["m_note"] = MOE_CODES[v]
                else:
                    slot["m"] = float(v) if v else None
        out[gid] = rec
    return out


# ---------------------------------------------------------------- Census BPS
def bps_county(text: str, state: str, county: str) -> dict[str, Any] | None:
    """Parse a BPS annual county file (coYYYYa.txt). Returns units by structure type."""
    lines = text.splitlines()
    for line in lines[3:]:
        f = [x.strip() for x in line.split(",")]
        if len(f) < 18:
            continue
        if f[1] == state and f[2] == county:
            n = lambda i: int(float(f[i] or 0))  # noqa: E731
            total = n(7) + n(10) + n(13) + n(16)
            reported = n(19) + n(22) + n(25) + n(28) if len(f) >= 29 else None
            return {"year": int(f[0][:4]), "units_1": n(7), "units_2": n(10), "units_3_4": n(13),
                    "units_5plus": n(16), "units_total": total,
                    "value_total": n(8) + n(11) + n(14) + n(17),
                    "units_reported": reported,
                    "imputed": reported is not None and reported < total}
    return None


def bps_single_family(text: str, state: str, counties: list[str]) -> dict[str, Any]:
    """Single-family houses and their declared value from a BPS annual county file, for comparing places.

    Returns {county_fips: row} for each listed county found, plus "state": the sum of every county row in the
    state. Each row: units_1, value_1 and reported_1 (single-family units the place itself reported; the Census
    Bureau imputes the rest).
    """
    out: dict[str, Any] = {}
    tot = {"units_1": 0, "value_1": 0, "reported_1": 0}
    seen = False
    for line in text.splitlines()[3:]:
        f = [x.strip() for x in line.split(",")]
        if len(f) < 18 or f[1] != state:
            continue
        n = lambda i: int(float(f[i] or 0))  # noqa: E731
        seen = True
        row = {"units_1": n(7), "value_1": n(8), "reported_1": n(19) if len(f) >= 29 else n(7)}
        for k in tot:
            tot[k] += row[k]
        if f[2] in counties:
            out[f[2]] = row
    if seen:
        out["state"] = tot
    return out


# ---------------------------------------------------------------- Decennial PL 94-171 (no API key)
PL_FIELDS = {  # positions in segment 1 after FILEID,STUSAB,CHARITER,CIFSN,LOGRECNO (index 5 = P0010001)
    "P1_001": 5, "P1_002": 6, "P1_003": 7, "P1_004": 8, "P1_005": 9, "P1_006": 10, "P1_007": 11, "P1_008": 12,
    "P1_009": 13,
    "P2_001": 76, "P2_002": 77, "P2_003": 78, "P2_005": 80, "P2_006": 81,
}


def pl_county(zip_bytes: bytes, year: int, state: str, county: str) -> dict[str, int]:
    """Extract county P1/P2 counts from a state PL 94-171 zip (2010 fixed-width geo, 2020 pipe geo)."""
    import zipfile
    z = zipfile.ZipFile(io.BytesIO(zip_bytes))
    names = z.namelist()
    geo = next(n for n in names if "geo" in n and n.endswith(".pl"))
    seg1 = next(n for n in names if re.search(r"0{4}1\d{4}\.pl$", n))
    logrec = None
    with z.open(geo) as fh:
        for raw in fh:
            line = raw.decode("latin-1")
            if year >= 2020:
                p = line.split("|")
                if p[2] == "050" and p[12] == state and p[14] == county:
                    logrec = p[7]
                    break
            else:
                if line[8:11] == "050" and line[27:29] == state and line[29:32] == county:
                    logrec = line[18:25]
                    break
    if logrec is None:
        raise ValueError(f"county {state}{county} not found in {geo}")
    sep = "|" if year >= 2020 else ","
    with z.open(seg1) as fh:
        for raw in fh:
            p = raw.decode("latin-1").rstrip("\r\n").split(sep)
            if p[4] == logrec:
                if len(p) != 149:
                    raise ValueError(f"unexpected segment width {len(p)}")
                return {k: int(p[i]) for k, i in PL_FIELDS.items()}
    raise ValueError("logical record not found in segment 1")
