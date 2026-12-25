"""Print a compact, human-readable summary of the last refresh report (for commit/MR text).

With --odd, print nothing and exit 3 when the run found odd source values (pipeline/odd_values.py), 0 when it did not.
"""
import json
import sys

from . import common as c
from .refresh import format_summary


def main(argv: list[str]) -> int:
    p = c.REPORTS / "last-run.json"
    if not p.exists():
        sys.exit("no report")
    report = json.loads(p.read_text())
    if "--odd" in argv:
        return 3 if report.get("odd") else 0
    print(format_summary(report))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
