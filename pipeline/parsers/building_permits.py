"""Parser for Census Building Permits Survey (BPS) county files.

Each row is one county: buildings, units and value for four structure types, then the same twelve columns again for
what the county itself reported. The Census Bureau imputes the difference.
"""
from __future__ import annotations

from collections.abc import Iterator
from typing import Any

HEADER_LINES = 3
# Column of each structure type's units; its declared value is the next column.
UNITS = {"units_1": 7, "units_2": 10, "units_3_4": 13, "units_5plus": 16}
REPORTED = 12  # columns from a figure to the same figure as reported
REPORTED_WIDTH = 29  # rows shorter than this carry no reported columns


def _rows(text: str, state: str) -> Iterator[list[str]]:
    """The state's county rows, as stripped cells."""
    for line in text.splitlines()[HEADER_LINES:]:
        f = [x.strip() for x in line.split(",")]
        if len(f) >= 18 and f[1] == state:
            yield f


def _n(f: list[str], i: int) -> int:
    return int(float(f[i] or 0))


def county_units(text: str, state: str, county: str) -> dict[str, Any] | None:
    """One county's units by structure type and total declared value, or None when it is not in the file."""
    for f in _rows(text, state):
        if f[2] != county:
            continue
        units = {k: _n(f, i) for k, i in UNITS.items()}
        total = sum(units.values())
        reported = sum(_n(f, i + REPORTED) for i in UNITS.values()) if len(f) >= REPORTED_WIDTH else None
        return {"year": int(f[0][:4]), **units, "units_total": total,
                "value_total": sum(_n(f, i + 1) for i in UNITS.values()),
                "units_reported": reported,
                "imputed": reported is not None and reported < total}
    return None


def single_family(text: str, state: str, counties: list[str]) -> dict[str, Any]:
    """Single-family houses and their declared value, for comparing places.

    Returns {county_fips: row} for each listed county found, plus "state": the sum of every county row in the
    state. Each row: units_1, value_1 and reported_1 (single-family units the place itself reported).
    """
    col = UNITS["units_1"]
    out: dict[str, Any] = {}
    tot = {"units_1": 0, "value_1": 0, "reported_1": 0}
    for f in _rows(text, state):
        row = {"units_1": _n(f, col), "value_1": _n(f, col + 1),
               "reported_1": _n(f, col + REPORTED if len(f) >= REPORTED_WIDTH else col)}
        for k in tot:
            tot[k] += row[k]
        if f[2] in counties:
            out[f[2]] = row
        out["state"] = tot
    return out
