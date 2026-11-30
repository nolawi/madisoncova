"""Monthly reminder (issue #81): the estate listing facts in src/content/build.yaml are restated by hand from
Zillow, so they go stale. Writes a review note and exits 3 when `checked` is more than MAX_DAYS old; the weekly
refresh workflow then opens one review issue (skipped if one is already open). No scraping: a person re-checks.

    python3 scripts/listing_check.py [YYYY-MM-DD]
"""
import datetime
import sys
from pathlib import Path

import yaml

MAX_DAYS = 30


def main(argv: list[str]) -> int:
    build = yaml.safe_load(Path("src/content/build.yaml").read_text(encoding="utf-8"))
    today = datetime.date.fromisoformat(argv[0]) if argv else datetime.date.today()
    checked = build["checked"] if isinstance(build["checked"], datetime.date) else datetime.date.fromisoformat(str(build["checked"]))
    age = (today - checked).days
    if age <= MAX_DAYS:
        print(f"listing-check: checked {checked}, {age} days ago: ok")
        return 0
    lines = [
        f"The estate examples in `src/content/build.yaml` were last checked {checked} ({age} days ago).",
        "",
        "For each one, open the Zillow page and update `status`, `price` and `date` if they changed, then set `checked` to today:",
        "",
        *[f"- [ ] {e['address']}: {e['status']} at ${e['price']:,} ({e['zillow']})" for e in build["examples"]],
        "",
        "Restate facts only, never photos or descriptions (see docs/CONTENT.md).",
    ]
    out = Path(".cache/reports")
    out.mkdir(parents=True, exist_ok=True)
    (out / "listing-check.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"listing-check: checked {checked}, {age} days ago: review needed")
    return 3


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
