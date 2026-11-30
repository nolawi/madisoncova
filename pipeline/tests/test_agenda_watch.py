from pipeline import agenda_watch as W


def test_scan_finds_keywords_and_cases():
    t = "(Case No. RZ-02-26-01) Bella Raine LLC – Rezoning ... a Special Use Permit for a commercial solar facility. Case No. ZOA-10-25-01"
    r = W.scan(t)
    assert r["cases"] == ["RZ-02-26-01", "ZOA-10-25-01"]
    assert {"rezoning", "special use permit", "solar", "zoning amendment"} <= set(r["keywords"])


def test_scan_ignores_unrelated_agendas():
    assert W.scan("Approve minutes. Budget presentation. Fire and rescue report.") == {"keywords": [], "cases": []}


def test_state_file_is_valid():
    import json
    s = json.loads(W.STATE.read_text())
    assert s["seen"] and all(v["url"].startswith("https://www.madisonco.virginia.gov/") for v in s["seen"].values())


def test_scan_flags_the_downtown_auction_parcels():
    assert "downtown auction parcels" in W.scan("Site plan for Tax Map 39A-16, 210 Washington St")["keywords"]
    assert "downtown auction parcels" in W.scan("Parcel 39A 15 at 150 N. Main St")["keywords"]
    assert "downtown auction parcels" not in W.scan("Tax Map 39A-160 on Washington Ave")["keywords"]
