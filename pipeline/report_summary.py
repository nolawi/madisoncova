"""Print a compact, human-readable summary of the last refresh report (for commit/MR text)."""
import json
import sys

from . import common as c
from .refresh import format_summary

if __name__ == "__main__":
    p = c.REPORTS / "last-run.json"
    if not p.exists():
        sys.exit("no report")
    print(format_summary(json.loads(p.read_text())))
