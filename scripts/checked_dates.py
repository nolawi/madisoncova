"""Weekly note (issue #113): hand-entered facts in src/content/ and data/manual/ carry a `checked` (or a
development's `last_checked`) date. Lists the ones older than the limits below in .cache/reports/checked-dates.md,
which scripts/open_refresh_pr.sh adds to the weekly refresh PR so the owner knows what to re-check. Never fails:
tests/checked.test.ts fails CI on a missing, bad or future date. Limits match src/lib/site/checked.ts.

    python3 scripts/checked_dates.py [YYYY-MM-DD]
"""
import datetime
import re
import sys
from pathlib import Path

import yaml

KEYS = {"checked", "last_checked"}
STALE_AFTER = {"listing": 45, "other": 180}
LISTING_FILES = {"src/content/build.yaml", "src/content/land-for-sale.yaml"}
REPORT = Path(".cache/reports/checked-dates.md")


def find(doc, at=""):
    """(key path, value) for every checked date in a parsed YAML document."""
    if isinstance(doc, list):
        for i, v in enumerate(doc):
            yield from find(v, f"{at}.{i}" if at else str(i))
    elif isinstance(doc, dict):
        for k, v in doc.items():
            p = f"{at}.{k}" if at else str(k)
            if k in KEYS:
                yield p, v
            else:
                yield from find(v, p)


def stale(today: datetime.date) -> list[str]:
    out = []
    files = sorted([*Path("src/content").rglob("*.yaml"), *Path("data/manual").rglob("*.yaml")])
    for f in files:
        name = f.as_posix()
        limit = STALE_AFTER["listing" if name in LISTING_FILES else "other"]
        text = f.read_text(encoding="utf-8")
        if not re.search(r"^\s*(last_)?checked:", text, re.M):
            continue  # also skips files PyYAML cannot read (sections.yaml's flow lists with '?')
        for path, value in find(yaml.safe_load(text)):
            try:
                day = value if isinstance(value, datetime.date) else datetime.date.fromisoformat(str(value))
            except ValueError:
                continue  # tests/checked.test.ts fails CI on these
            age = (today - day).days
            if age > limit:
                out.append(f"- `{name}`: `{path}` is {day}, {age} days old (re-check every {limit} days)")
    return out


def main(argv: list[str]) -> int:
    today = datetime.date.fromisoformat(argv[0]) if argv else datetime.date.today()
    rows = stale(today)
    REPORT.unlink(missing_ok=True)
    if not rows:
        print("checked-dates: nothing stale")
        return 0
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text("\n".join([
        "### Hand-entered facts to re-check",
        "",
        "Compare each with its source, update it if it changed, then set its date to today (docs/CONTENT.md).",
        "",
        *rows,
    ]) + "\n", encoding="utf-8")
    print(f"checked-dates: {len(rows)} stale")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
