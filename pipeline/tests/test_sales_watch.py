import json

from pipeline import sales_watch as W

PAGE = """
<a href="/DocumentCenter/View/51835">2025 Madison County Verified Sale Data (PDF)</a>
<a href="/DocumentCenter/View/51837">2025 Madison County Reassessment Press Release (PDF)</a>
<a href="https://www.madisonco.virginia.gov/DocumentCenter/View/60001/Sales-List">2031 Verified <b>Sales</b> List</a>
<a href="/DocumentCenter/View/60002">Delinquent Tax Sale Notice</a>
<a href="/DocumentCenter/View/60003">2027 Land Book</a>
"""


def test_doc_links_keeps_sales_lists_only():
    assert W.doc_links(PAGE) == {
        "https://www.madisonco.virginia.gov/DocumentCenter/View/51835": "2025 Madison County Verified Sale Data (PDF)",
        "https://www.madisonco.virginia.gov/DocumentCenter/View/60001": "2031 Verified Sales List",
        "https://www.madisonco.virginia.gov/DocumentCenter/View/60003": "2027 Land Book",
    }


def test_try_parse_flags_files_it_cannot_read():
    r = W.try_parse(b"<html>not a file</html>", "2024-12-27", 150)
    assert r["parsed"] is False and "newer" not in r
    r = W.try_parse(b"%PDF-1.4 broken", "2024-12-27", 150)
    assert r["parsed"] is False


def test_apply_switches_only_the_sales_source(tmp_path, monkeypatch):
    src = tmp_path / "sources.yaml"
    src.write_text(
        "sources:\n"
        "  county_verified_sales:\n"
        "    title: 2025 Madison County Verified Sale Data\n"
        "    url: https://www.madisonco.virginia.gov/DocumentCenter/View/51835\n"
        "    format: pdf\n"
        "\n"
        "  fema_nfhl:\n"
        "    title: FEMA\n"
        "    url: https://hazards.fema.gov/x\n")
    cand = tmp_path / "cand.json"
    cand.write_text(json.dumps({"url": "https://www.madisonco.virginia.gov/DocumentCenter/View/60001",
                                "title": '2031 "Verified" Sales'}))
    monkeypatch.setattr(W, "CANDIDATE", cand)
    assert W.apply(src)
    text = src.read_text()
    assert "    url: https://www.madisonco.virginia.gov/DocumentCenter/View/60001\n" in text
    assert "    title: \"2031 'Verified' Sales\"\n" in text
    assert "    url: https://hazards.fema.gov/x\n" in text and "    title: FEMA\n" in text


def test_apply_without_candidate_does_nothing(tmp_path, monkeypatch):
    monkeypatch.setattr(W, "CANDIDATE", tmp_path / "missing.json")
    assert W.apply(tmp_path / "sources.yaml") is False


def test_report_lists_new_documents_and_ratio_study():
    new = [{"url": "u1", "title": "2027 Land Book", "page": "Real Estate", "parsed": False, "note": "not a PDF or XLSX"}]
    text = W.report(new, [2026], [], "2024-12-27", None)
    assert "2027 Land Book" in text and "does not parse" in text
    assert "2026 Assessment/Sales Ratio Study" in text
    assert "run through 2024-12-27" in text


def test_state_file_is_valid():
    s = json.loads(W.STATE.read_text())
    assert isinstance(s["seen"], dict) and isinstance(s["asrs_years"], list)
