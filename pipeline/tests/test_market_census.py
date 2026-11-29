from pipeline.adapters import market_census as mc

ZHVI = (b"RegionID,SizeRank,RegionName,RegionType,StateName,State,Metro,StateCodeFIPS,MunicipalCodeFIPS,"
        b"2020-01-31,2021-01-31,2022-01-31,2025-01-31\n"
        b"1,2,Madison County,county,VA,VA,X,51,113,100000,110000,,150000\n"
        b"2,3,Madison County,county,NC,NC,Y,37,115,1,2,3,4\n")


def test_zhvi_matches_by_fips_and_skips_blank_months():
    rows = mc.zhvi_rows(ZHVI, {"StateCodeFIPS": "51", "MunicipalCodeFIPS": "113"})
    assert len(rows) == 1
    assert rows[0]["points"] == [["2020-01", 100000], ["2021-01", 110000], ["2025-01", 150000]]


def test_zhvi_missing_region_returns_empty():
    assert mc.zhvi_rows(ZHVI, {"StateCodeFIPS": "51", "MunicipalCodeFIPS": "999"}) == []


def test_trailing_uses_explicit_periods_and_skips_gaps():
    pts = [[f"{y}-{m:02d}", 100 + i] for i, (y, m) in enumerate((y, m) for y in range(2015, 2026) for m in range(1, 13))]
    t = mc.trailing(pts)
    assert t["latest_month"] == "2025-12"
    assert t["change_1y"]["from"] == "2024-12"
    assert t["change_10y"]["from"] == "2015-12"
    assert "change_1y" not in mc.trailing([["2025-01", 5]])


def test_acs_moe_codes():
    data = (b"GEO_ID|B01003_E001|B01003_M001\n"
            b"0500000US51113|14044|-555555555\n"
            b"860Z200US22727|5742|595\n"
            b"860Z200US99999|-666666666|-222222222\n")
    out = mc.acs_rows(data, ["0500000US51113", "860Z200US22727", "860Z200US99999"])
    assert out["0500000US51113"]["B01003_001"] == {"e": 14044.0, "m": None, "m_note": "controlled"}
    assert out["860Z200US22727"]["B01003_001"] == {"e": 5742.0, "m": 595.0}
    assert out["860Z200US99999"]["B01003_001"]["e"] is None


def test_bps_county_line():
    text = ("h1\nh2\n \n"
            "2024,51,113,3,5,Madison County                ,67,67,22337367,0,0,0,0,0,0,0,0,0,60,60,1,0,0,0,0,0,0,0,0,0\n")
    r = mc.bps_county(text, "51", "113")
    assert r["units_total"] == 67 and r["units_reported"] == 60 and r["imputed"] is True
    assert mc.bps_county(text, "51", "001") is None
