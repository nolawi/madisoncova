"""Monthly watcher for county sales newer than the published ones (#83).

    python3 -m pipeline.sales_watch            # check, update data/published/sales_watch.json, write a report
    python3 -m pipeline.sales_watch --apply    # point county_verified_sales at the candidate the last check found

The verified sales come from one county PDF that stops at 2024-12-27, and the county posts no feed. Once a month
(the first weekly refresh of the month) this lists the documents on the county pages where a sales list would appear,
plus the yearly Virginia Tax Assessment/Sales Ratio Study, and remembers what it has seen. For each new document
whose title looks like a sales list it downloads the file and tries the existing county parser.

Exit codes: 0 nothing new; 3 something new for a person to review (the workflow opens an issue);
4 a new file parses cleanly and has later sales than the published ones: the workflow runs --apply, the normal
refresh then publishes it and opens the refresh PR for review. Deterministic, no model calls.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
from datetime import date
from pathlib import Path
from typing import Any

from . import common as c
from .parsers import county_sales

SOURCE_ID = "county_verified_sales"
COUNTY = "https://www.madisonco.virginia.gov"
# County pages where a sales list, transfer list or land book would be posted.
PAGES = {
    "General Reassessment": f"{COUNTY}/575/General-Reassessment",
    "Real Estate": f"{COUNTY}/574/Real-Estate",
    "Commissioner of the Revenue": f"{COUNTY}/244/Commissioner-of-Revenue",
}
# Virginia Tax publishes one Assessment/Sales Ratio Study a year: a count of fair-market sales per county, no list.
ASRS = "https://tax.am.virginia.gov/sites/default/files/inline-files/{year}%20ASRS%20Report.pdf"
SALES_TITLE = re.compile(r"\bsales?\b|transfers?\b|land\s*book", re.I)
NOT_SALES = re.compile(r"tax\s+sale|auction|surplus|yard\s+sale|bake\s+sale|sales\s+tax", re.I)
LINK = re.compile(r'<a\b[^>]*href="([^"]*DocumentCenter/View/(\d+)[^"]*)"[^>]*>(.*?)</a>', re.I | re.S)
STATE = c.PUBLISHED / "sales_watch.json"
RAW = c.RAW / "sales_watch"
REPORT = c.REPORTS / "sales-watch.md"
CANDIDATE = c.REPORTS / "sales-watch-candidate.json"


def doc_links(page_html: str) -> dict[str, str]:
    """Document Center links on a page whose title looks like a sales list: {url: title}."""
    out: dict[str, str] = {}
    for _href, doc_id, inner in LINK.findall(page_html):
        title = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html.unescape(inner))).strip()
        if not title or not SALES_TITLE.search(title) or NOT_SALES.search(title):
            continue
        out.setdefault(f"{COUNTY}/DocumentCenter/View/{doc_id}", title)
    return out


def try_parse(data: bytes, published_through: str | None, min_rows: int) -> dict[str, Any]:
    """Run the county parser on a downloaded file. 'newer' only when it validates and has later sales."""
    try:
        if data.startswith(b"%PDF"):
            rows, _ = county_sales.parse_pdf(data)
        elif data.startswith(b"PK"):
            rows, _ = county_sales.parse_xlsx(data)
        else:
            return {"parsed": False, "note": "not a PDF or XLSX"}
        txs = county_sales.build_transactions(rows, c.home_county(c.load_config())["fips"])
        errors = county_sales.validate(rows, txs, min_rows=min_rows)
        summary = county_sales.summarize(txs, rows)
    except Exception as exc:  # any layout change: a person looks at it
        return {"parsed": False, "note": f"{type(exc).__name__}: {str(exc)[:120]}"}
    through = summary.get("date_max")
    res = {"parsed": True, "sales": summary.get("transaction_count"), "data_from": summary.get("date_min"),
           "data_through": through}
    if errors:
        res["note"] = "; ".join(errors)[:200]
    res["newer"] = not errors and bool(through) and (not published_through or through > published_through)
    return res


def run(*, today: date | None = None) -> dict[str, Any]:
    today = today or date.today()
    cfg = c.load_config()["sources"][SOURCE_ID]
    published = c.read_json(c.PUBLISHED / "sales.json", {}) or {}
    through = (published.get("meta") or {}).get("data_through")
    state = c.read_json(STATE, None) or {"meta": {"dataset": "sales_watch"}, "seen": {}, "asrs_years": []}
    seen: dict[str, Any] = state["seen"]
    new: list[dict[str, Any]] = []
    errors: list[str] = []

    for page, url in PAGES.items():
        try:
            links = doc_links(c.fetch(url, timeout=60).decode("utf-8", "replace"))
        except c.FetchError as exc:
            errors.append(f"{page}: {exc}")
            continue
        for doc, title in links.items():
            if doc in seen or doc == cfg["url"]:
                continue
            entry = {"title": title, "page": page, "first_seen": today.isoformat()}
            try:
                data = c.fetch(doc, timeout=90)
                RAW.mkdir(parents=True, exist_ok=True)
                (RAW / f"{doc.rsplit('/', 1)[-1]}.bin").write_bytes(data)
                entry.update(try_parse(data, through, int(cfg.get("min_rows", 1))))
            except c.FetchError as exc:
                entry.update({"parsed": False, "note": str(exc)[:120]})
            seen[doc] = {k: v for k, v in entry.items() if k != "newer"}
            new.append({"url": doc, **entry})

    asrs_new = []
    done = set(state.get("asrs_years", []))
    for year in range(max([2025, *done]) + 1, today.year + 1):
        try:
            if c.head(ASRS.format(year=year)):
                asrs_new.append(year)
                done.add(year)
        except c.FetchError as exc:
            errors.append(f"ASRS {year}: {exc}")
    state["asrs_years"] = sorted(done)
    state["seen"] = dict(sorted(seen.items()))
    c.write_if_changed(STATE, state)

    newer = sorted((n for n in new if n.get("newer")), key=lambda n: n["data_through"], reverse=True)
    CANDIDATE.parent.mkdir(parents=True, exist_ok=True)
    if newer:
        CANDIDATE.write_text(json.dumps({"url": newer[0]["url"], "title": newer[0]["title"]}), encoding="utf-8")
    else:
        CANDIDATE.unlink(missing_ok=True)
    REPORT.write_text(report(new, asrs_new, errors, through, newer[0] if newer else None), encoding="utf-8")
    print(f"sales watch: {len(new)} new document(s), {len(newer)} with newer sales, {len(asrs_new)} new ratio study, "
          f"{len(errors)} error(s); published sales through {through}")
    return {"new": len(new), "newer": len(newer), "asrs": len(asrs_new), "errors": errors}


def report(new: list[dict[str, Any]], asrs: list[int], errors: list[str], through: str | None,
           picked: dict[str, Any] | None) -> str:
    lines = ["# Sales watch: newer county sales to review", "",
             f"The site's verified sales run through {through}. The monthly check found:", ""]
    if picked:
        lines += [f"**{picked['title']}** ({picked['url']}) parses with the county sales parser: {picked['sales']} sales, "
                  f"{picked['data_from']} to {picked['data_through']}. The refresh switched "
                  "`county_verified_sales` in `pipeline/sources.yaml` to it, so every price figure on the site "
                  "(county, ZIP 22727, west of town, price per acre) is rebuilt from it in this PR. Check before merging:",
                  "", "- [ ] The new list replaces the old one; older sales it leaves out drop from the site.",
                  "- [ ] Update the sales entry in SOURCES.md and the source title if the county renamed it.", ""]
    for n in new:
        if n is picked:
            continue
        got = (f"parses: {n.get('sales')} sales, {n.get('data_from')} to {n.get('data_through')}"
               if n.get("parsed") else "does not parse with the county sales parser")
        note = f" ({n['note']})" if n.get("note") else ""
        lines.append(f"- [ ] New document on the {n['page']} page: [{n['title']}]({n['url']}), {got}{note}.")
    for y in asrs:
        lines.append(f"- [ ] Virginia Tax posted the {y} Assessment/Sales Ratio Study ({ASRS.format(year=y)}): "
                     "update the Madison sales count in SOURCES.md and the sales note.")
    if errors:
        lines += ["", "Pages that could not be checked this month: " + "; ".join(errors)]
    if not picked:
        lines += ["", "To publish a new county list: set `url` and `title` of `county_verified_sales` in "
                  "`pipeline/sources.yaml` (or `python -m pipeline.refresh --manual county_verified_sales=<file>` "
                  "for an XLSX) on a branch and open a PR (docs/OPERATIONS.md)."]
    return "\n".join(lines) + "\n"


def apply(path: Path = c.ROOT / "pipeline" / "sources.yaml") -> bool:
    """Point county_verified_sales at the candidate from the last check. Edits only that block's url and title."""
    if not CANDIDATE.exists():
        return False
    cand = json.loads(CANDIDATE.read_text(encoding="utf-8"))
    text = path.read_text(encoding="utf-8")
    m = re.search(rf"^  {SOURCE_ID}:\n(?:    .*\n|\s*\n)+", text, re.M)
    if not m:
        raise SystemExit(f"{SOURCE_ID} block not found in {path}")
    block = m.group(0)
    title = cand["title"].replace('"', "'")
    block = re.sub(r"^    url: .*$", f"    url: {cand['url']}", block, count=1, flags=re.M)
    block = re.sub(r"^    title: .*$", f'    title: "{title}"', block, count=1, flags=re.M)
    path.write_text(text[:m.start()] + block + text[m.end():], encoding="utf-8")
    print(f"sales watch: {SOURCE_ID} now reads {cand['url']}")
    return True


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args(argv)
    if a.apply:
        return 0 if apply() else 1
    r = run()
    if r["newer"]:
        return 4
    return 3 if r["new"] or r["asrs"] else 0


if __name__ == "__main__":
    sys.exit(main())
