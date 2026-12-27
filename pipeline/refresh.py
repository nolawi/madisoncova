"""Deterministic refresh entry point.

    python3 -m pipeline.refresh                 # all enabled sources
    python3 -m pipeline.refresh --only county_verified_sales
    python3 -m pipeline.refresh --manual county_verified_sales=path/to/file.xlsx
    python3 -m pipeline.refresh --offline       # reuse cached raw copies only

Writes published snapshots only when content changes, keeps the last good snapshot on
failure, and emits a compact report to .cache/reports/last-run.json (and stdout).
Exit codes: 0 all healthy, 2 partial failure (some sources stale), 1 fatal.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
import traceback
from typing import Any, Callable

from . import areas
from . import common as c
from . import drive_times
from . import odd_values as odd
from . import places
from .datasets import REGISTRY, Context


def update_readme_refresh_date(timestamp: str) -> None:
    readme = c.ROOT / "README.md"
    original = readme.read_bytes()
    date = dt.date.fromisoformat(timestamp[:10])
    updated, count = re.subn(
        rb"(<!-- data-refresh:start -->\r?\n)Data last refreshed: [^\r\n]*(\r?\n<!-- data-refresh:end -->)",
        lambda match: match[1] + f"Data last refreshed: {date:%B %Y}".encode("utf-8") + match[2],
        original,
    )
    if count != 1:
        raise ValueError("README.md needs exactly one data refresh marker block")
    if updated != original:
        readme.write_bytes(updated)


def run(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="pipeline.refresh")
    ap.add_argument("--only", action="append", default=[], help="source id (repeatable)")
    ap.add_argument("--manual", action="append", default=[], help="source_id=path for a manual file import")
    ap.add_argument("--offline", action="store_true", help="use cached raw copies, no network")
    args = ap.parse_args(argv)

    cfg = c.load_config()
    manual = dict(m.split("=", 1) for m in args.manual)
    status_path = c.STATE / "status.json"

    with c.run_lock():
        before = odd.snapshot()
        state: dict[str, Any] = c.read_json(status_path, {}) or {}
        report: dict[str, Any] = {"started": c.now_iso(), "sources": {}}
        for sid, scfg in cfg["sources"].items():
            if args.only and sid not in args.only:
                continue
            adapter: Callable | None = REGISTRY.get(sid)
            entry = state.get(sid, {})
            if adapter is None or scfg.get("enabled", True) is False:
                res = {"status": "disabled", "note": scfg.get("notes", "no adapter")}
            else:
                ctx = Context(source_id=sid, cfg=scfg, county=c.home_county(cfg),
                                       offline=args.offline, manual_path=manual.get(sid))
                try:
                    res = adapter(ctx)
                except Exception as exc:  # keep last good snapshot, report stale
                    res = {"status": "failed", "error": f"{type(exc).__name__}: {exc}"}
                    if "-v" in sys.argv:
                        traceback.print_exc()
            entry["last_checked"] = report["started"]
            if res["status"] in ("updated", "unchanged"):
                entry["last_success"] = report["started"]
                entry["stale"] = False
                entry.pop("last_error", None)
            elif res["status"] == "failed":
                entry["stale"] = True
                entry["last_error"] = res["error"]
            for k in ("data_through", "rows"):
                if k in res:
                    entry[k] = res[k]
            state[sid] = entry
            report["sources"][sid] = {**res, "last_success": entry.get("last_success"),
                                      "stale": entry.get("stale", False)}
        # Derived from the published snapshots, not a source: which area and band each parcel and sale is in, the places
        # set at a parcel's center, and each parcel's drive time to town. They must match the parcel layer just published.
        parcels_changed = report["sources"].get("vgin_parcels", {}).get("status") == "updated"
        report["derived"] = {}
        for name, build in (("focus_areas", areas.tag), ("places", places.update),
                            ("drive_times", lambda: drive_times.update(parcels_changed))):
            try:
                report["derived"][name] = build()
            except Exception as exc:  # keep the last snapshot
                report["derived"][name] = {"status": "failed", "error": f"{type(exc).__name__}: {exc}"}
        report["odd"] = odd.odd_values(before, odd.snapshot())
        report["finished"] = c.now_iso()
        report["changed"] = sorted(s for s, r in report["sources"].items() if r["status"] == "updated")
        report["failed"] = sorted(s for s, r in [*report["sources"].items(), *report["derived"].items()] if r["status"] == "failed")
        c.STATE.mkdir(parents=True, exist_ok=True)
        c.REPORTS.mkdir(parents=True, exist_ok=True)
        status_path.write_text(c.stable_dumps(state), encoding="utf-8")
        (c.REPORTS / "last-run.json").write_text(c.stable_dumps(report), encoding="utf-8")

        if not (args.only or args.manual or args.offline or report["failed"]):
            update_readme_refresh_date(report["finished"])

    print(format_summary(report))
    return 2 if report["failed"] else 0


def format_summary(report: dict[str, Any]) -> str:
    lines = [f"refresh {report['started']} changed={len(report['changed'])} failed={len(report['failed'])}"]
    for sid, r in [*report["sources"].items(), *report.get("derived", {}).items()]:
        bits = [f"{sid:24s} {r['status']:9s}"]
        for k in ("rows", "data_through", "changes", "error", "note"):
            if r.get(k) not in (None, "", []):
                v = r[k] if not isinstance(r[k], (dict, list)) else json.dumps(r[k])
                bits.append(f"{k}={v}")
        lines.append(" ".join(str(b) for b in bits)[:300])
    if report.get("odd"):
        lines += ["", "Odd values, check before merging:", "", *(f"- {x}" for x in report["odd"])]
    return "\n".join(lines)


if __name__ == "__main__":
    sys.exit(run())
