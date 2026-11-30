"""Weekly watcher for new land-use items in Madison County meeting agendas.

    python3 -m pipeline.agenda_watch            # check, update data/published/agenda_watch.json, write a report
    python3 -m pipeline.agenda_watch --offline  # re-scan cached PDFs only

Lists this year's agendas for the Board of Supervisors, Planning Commission, Board of Zoning Appeals and the
Preliminary Development Review Committee from the county Agenda Center, reads each new agenda PDF, and flags the
ones that mention land-use keywords (rezoning, special use permit, subdivision, site plan, solar, comprehensive plan,
zoning ordinance amendment). It never edits data/manual/places: a person reviews the flagged agendas and updates
developments.yaml (docs/CONTENT.md). Deterministic, no model calls.

The report goes to .cache/reports/agenda-watch.md; the refresh workflow opens a review issue from it.
"""
from __future__ import annotations

import argparse
import io
import re
import sys
from datetime import date
from typing import Any

from .common import CACHE, PUBLISHED, FetchError, fetch, read_json, write_if_changed

BASE = "https://www.madisonco.virginia.gov/AgendaCenter"
CATEGORIES = {3: "Board of Supervisors", 5: "Board of Zoning Appeals", 6: "Planning Commission", 8: "Preliminary Development Review Committee"}
KEYWORDS = {
    "rezoning": r"\brezon(e|ing)\b",
    "special use permit": r"special\s+use\s+permit|\bSUP?-\d",
    "subdivision": r"\bsubdivi(de|sion)\b|\bSD-\d",
    "site plan": r"site\s+plan|\bSP-\d",
    "solar": r"\bsolar\b",
    "comprehensive plan": r"comprehensive\s+plan",
    "zoning amendment": r"\bZOA-\d|ordinance\s+amendment",
    "data center": r"data\s+center",
    # The downtown parcels sold at auction in 2026 (#79): any filing that names them.
    "downtown auction parcels": r"\b39A[\s-]*1[356]\b|210\s+Washington\s+St|150\s+N(orth)?\.?\s+Main\s+St",
}
CASE_RE = re.compile(r"Case\s*No\.?\s*([A-Z]{2,4}\s*-\s*[0-9][0-9A-Z-]*)", re.I)
STATE = PUBLISHED / "agenda_watch.json"
RAW = CACHE / "raw" / "agenda_watch"
REPORT = CACHE / "reports" / "agenda-watch.md"


def list_agendas(year: int) -> list[dict[str, Any]]:
    out = []
    for cid, body in CATEGORIES.items():
        html = fetch(f"{BASE}/UpdateCategoryList", method="POST",
                     data=f"year={year}&catID={cid}&startDate=&endDate=&term=&prevVersionScreen=false".encode(),
                     headers={"Content-Type": "application/x-www-form-urlencoded"}).decode("utf-8", "replace")
        for key in sorted(set(re.findall(r"ViewFile/Agenda/_(\d{8}-\d+)", html))):
            out.append({"id": key, "body": body, "date": f"{key[4:8]}-{key[0:2]}-{key[2:4]}", "url": f"{BASE}/ViewFile/Agenda/_{key}"})
    return out


def pdf_text(data: bytes) -> str:
    import pdfplumber

    with pdfplumber.open(io.BytesIO(data)) as pdf:
        return "\n".join((p.extract_text() or "") for p in pdf.pages[:40])


def scan(text: str) -> dict[str, Any]:
    t = re.sub(r"\s+", " ", text)
    hits = sorted(k for k, rx in KEYWORDS.items() if re.search(rx, t, re.I))
    cases = sorted({re.sub(r"\s", "", m.group(1)).upper() for m in CASE_RE.finditer(t)})
    return {"keywords": hits, "cases": cases}


def run(offline: bool = False, year: int | None = None) -> dict[str, Any]:
    state = read_json(STATE, {"meta": {"dataset": "agenda_watch"}, "seen": {}})
    seen: dict[str, Any] = state["seen"]
    year = year or date.today().year
    agendas = [] if offline else list_agendas(year)
    new = []
    RAW.mkdir(parents=True, exist_ok=True)
    for a in agendas:
        if a["id"] in seen:
            continue
        cached = RAW / f"{a['id']}.pdf"
        try:
            data = cached.read_bytes() if cached.exists() else fetch(a["url"])
        except FetchError as e:
            print(f"skip {a['id']}: {e}", file=sys.stderr)
            continue
        cached.write_bytes(data)
        try:
            found = scan(pdf_text(data))
        except Exception as e:  # a broken PDF should not stop the watch
            found = {"keywords": [], "cases": [], "error": str(e)[:120]}
        seen[a["id"]] = {**{k: a[k] for k in ("body", "date", "url")}, **found}
        new.append(seen[a["id"]])
    state["seen"] = dict(sorted(seen.items()))
    write_if_changed(STATE, state)
    flagged = [n for n in new if n.get("keywords")]
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    lines = [f"# Agenda watch: {len(flagged)} new agenda(s) with land-use items", "",
             "Review each agenda and update `data/manual/places/developments.yaml` (see docs/CONTENT.md). "
             "Business and public applicants only; leave out private individuals and small home-occupation cases.", ""]
    for n in sorted(flagged, key=lambda x: x["date"]):
        lines.append(f"- [ ] {n['date']} {n['body']}: {', '.join(n['keywords'])}"
                     + (f"; cases {', '.join(n['cases'])}" if n["cases"] else "") + f" ([agenda]({n['url']}))")
    REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"agenda watch: {len(agendas)} listed, {len(new)} new, {len(flagged)} flagged")
    return {"listed": len(agendas), "new": len(new), "flagged": len(flagged)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--year", type=int)
    a = ap.parse_args(argv)
    r = run(offline=a.offline, year=a.year)
    # Exit 3 tells the workflow to open a review issue.
    return 3 if r["flagged"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
