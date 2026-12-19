"""Monthly reminders for facts restated by hand from listing sites, so they go stale. No scraping: a person re-checks.

- estates (issue #81): the examples in src/content/build.yaml. Writes .cache/reports/listing-check.md.
- land: the 3 to 20 acre lots for sale in src/content/land-for-sale.yaml. Writes .cache/reports/land-for-sale.md.

Exits 3 when `checked` is more than MAX_DAYS old; the weekly refresh workflow then opens one issue for it
(skipped if one is already open).

    python3 scripts/listing_check.py [--land] [YYYY-MM-DD]
"""
import datetime
import sys
from pathlib import Path

import yaml

MAX_DAYS = 30


def as_day(v) -> datetime.date:
    return v if isinstance(v, datetime.date) else datetime.date.fromisoformat(str(v))


def estates(doc: dict, checked: datetime.date, age: int) -> list[str]:
    return [
        f"The estate examples in `src/content/build.yaml` were last checked {checked} ({age} days ago).",
        "",
        "For each one, open the Zillow page and update `status`, `price` and `date` if they changed, then set `checked` to today:",
        "",
        *[f"- [ ] {e['address']}: {e['status']} at ${e['price']:,} ({e['zillow']})" for e in doc["examples"]],
        "",
        "Restate facts only, never photos or descriptions (see docs/CONTENT.md).",
    ]


def land(doc: dict, checked: datetime.date, age: int) -> list[str]:
    lo, hi = doc["min"], doc["max"]
    current = doc.get("listings") or []
    return [
        f"The land for sale list in `src/content/land-for-sale.yaml` was last refreshed {checked} ({age} days ago).",
        "",
        f"1. Search each link for land of {lo} to {hi} acres toward the Blue Ridge (ZIP 22727 outside the Town of Madison, toward Ruth, Criglersville and Syria):",
        *[f"   - {s['label']}: {s['url']}" for s in doc["searches"]],
        "2. Remove lots that sold or came off the market, and update prices that changed:",
        *([f"   - [ ] {x['address']}: ${x['price']:,}, {x['acres']} acres ({x['url']})" for x in current] or ["   - (none listed now)"]),
        "3. Add new lots with their tax map `parcel` ID; the build fails if a lot is outside the area or the acreage range.",
        "4. Set `checked` to today.",
        "",
        "Restate facts only, never photos or descriptions (see docs/CONTENT.md).",
    ]


KINDS = {
    "estates": ("src/content/build.yaml", "listing-check.md", estates),
    "land": ("src/content/land-for-sale.yaml", "land-for-sale.md", land),
}


def main(argv: list[str]) -> int:
    kind = "land" if "--land" in argv else "estates"
    args = [a for a in argv if a != "--land"]
    file, report, body = KINDS[kind]
    doc = yaml.safe_load(Path(file).read_text(encoding="utf-8"))
    today = datetime.date.fromisoformat(args[0]) if args else datetime.date.today()
    checked = as_day(doc["checked"])
    age = (today - checked).days
    if age <= MAX_DAYS:
        print(f"listing-check {kind}: checked {checked}, {age} days ago: ok")
        return 0
    out = Path(".cache/reports")
    out.mkdir(parents=True, exist_ok=True)
    (out / report).write_text("\n".join(body(doc, checked, age)) + "\n", encoding="utf-8")
    print(f"listing-check {kind}: checked {checked}, {age} days ago: review needed")
    return 3


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
