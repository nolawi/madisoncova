from pipeline.parsers import market_census as mc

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


def test_bps_single_family_neighbors_and_state():
    text = ("h1\nh2\n \n"
            "2024,51,113,3,5,Madison County ,67,67,22337367,0,0,0,0,0,0,0,0,0,60,60,1,0,0,0,0,0,0,0,0,0\n"
            "2024,51,079,3,5,Greene County ,100,100,30000000,2,4,500000,0,0,0,0,0,0,100,100,30000000,0,0,0,0,0,0,0,0,0\n"
            "2024,24,001,3,5,Allegany County ,9,9,900,0,0,0,0,0,0,0,0,0,9,9,900,0,0,0,0,0,0,0,0,0\n")
    r = mc.bps_single_family(text, "51", ["079", "157"])
    assert r["079"] == {"units_1": 100, "value_1": 30000000, "reported_1": 100}
    assert "157" not in r and "113" not in r
    assert r["state"] == {"units_1": 167, "value_1": 52337367, "reported_1": 160}
    assert mc.bps_single_family(text, "42", ["079"]) == {}


def _pl_zip(year: int) -> bytes:
    import io, zipfile
    seg = ["0"] * 149
    if year >= 2020:
        geo = ["x"] * 20
        geo[2], geo[7], geo[12], geo[14] = "050", "0000042", "51", "113"
        geo_line, sep, seg[4] = "|".join(geo) + "\n", "|", "0000042"
        names = ("va2020.pl/vageo2020.pl", "va2020.pl/va000012020.pl")
    else:
        g = list(" " * 40)
        g[8:11], g[18:25], g[27:29], g[29:32] = "050", "0000042", "51", "113"
        geo_line, sep, seg[4] = "".join(g) + "\n", ",", "0000042"
        names = ("vageo2010.pl", "va000012010.pl")
    seg[5], seg[8], seg[76], seg[81] = "13308", "1302", "13308", "1292"
    other = list(seg)
    other[4] = "0000001"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(names[0], geo_line)
        z.writestr(names[1], sep.join(other) + "\n" + sep.join(seg) + "\n")
    return buf.getvalue()


def test_pl_county_reads_the_county_record_in_both_layouts():
    for year in (2010, 2020):
        got = mc.pl_county(_pl_zip(year), year, "51", "113")
        assert got["P1_001"] == 13308 and got["P1_004"] == 1302 and got["P2_006"] == 1292


def test_pl_county_missing_county_raises():
    import pytest
    with pytest.raises(ValueError):
        mc.pl_county(_pl_zip(2020), 2020, "51", "999")
