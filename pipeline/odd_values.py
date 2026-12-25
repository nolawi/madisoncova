"""Source figures that parse fine but look wrong, so a person reads them before the weekly refresh merges (#107).

refresh.py compares the published snapshots before and after a run. Only what is new is listed: an odd figure that was
already published (Madison's 2011 permit values, for one) does not come back every week. Nothing fails here; the
refresh PR carries the list and waits for a person instead of merging itself (scripts/open_refresh_pr.sh).
"""
from __future__ import annotations

from typing import Any

from . import common as c

COST_PER_HOME = (50_000, 1_500_000)  # declared construction value per new home, in dollars
COST_JUMP = 3                        # times the year before, up or down: a value booked in the wrong year
HOME_VALUE_JUMP = 0.10               # Zillow's index, month over month (the largest since 2000 is under 9%)
PARCEL_CHANGE = 0.02                 # parcels in the county, against the last snapshot

MARKET = ("market_county", "market_zip", "market_metro")
DATASETS = ("permits", *MARKET, "parcels")


def snapshot() -> dict[str, Any]:
    """The published datasets these checks read; None for one that is not published yet."""
    return {name: c.read_json(c.PUBLISHED / f"{name}.json") for name in DATASETS}


def _permit_costs(permits: dict[str, Any]) -> set[str]:
    places = [("Madison, all homes", [(y["year"], y.get("value_total"), y.get("units_total")) for y in permits["years"]])]
    places += [(f"{p['name']}, single-family", [(y["year"], y["value_1"], y["units_1"]) for y in p["years"]])
               for p in permits.get("compare", {}).values()]
    low, high = COST_PER_HOME
    out = set()
    for name, years in places:
        before = None
        for year, value, units in years:
            cost = value / units if units else None
            if cost is None:
                continue
            if not low <= cost <= high:
                out.add(f"Building permits, {name}: ${cost:,.0f} per new home in {year} (expected ${low:,} to ${high:,})")
            elif before and not 1 / COST_JUMP <= cost / before <= COST_JUMP:
                out.add(f"Building permits, {name}: ${cost:,.0f} per new home in {year}, from ${before:,.0f} the year before")
            before = cost
    return out


def _home_values(market: dict[str, Any]) -> set[str]:
    out = set()
    for key, series in market["series"].items():
        points = series["points"]
        for (_, a), (month, b) in zip(points, points[1:]):
            if a and abs(b / a - 1) > HOME_VALUE_JUMP:
                out.add(f"Zillow home value, {series.get('region', key)}: {b / a - 1:+.1%} in one month, {month} (${a:,} to ${b:,})")
    return out


def odd_values(before: dict[str, Any], after: dict[str, Any]) -> list[str]:
    """One line per odd figure in `after` that was not already in `before`."""
    def scan(data: dict[str, Any]) -> set[str]:
        found = _permit_costs(data["permits"]) if data.get("permits") else set()
        for name in MARKET:
            if data.get(name):
                found |= _home_values(data[name])
        return found

    out = sorted(scan(after) - scan(before))
    old, new = (((d.get("parcels") or {}).get("meta") or {}).get("rows") for d in (before, after))
    if old and new is not None and abs(new / old - 1) > PARCEL_CHANGE:
        out.append(f"Parcels: {new:,} in the county, {new / old - 1:+.1%} from {old:,} in the last snapshot")
    return out
