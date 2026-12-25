"""Every dataset runner end to end on a few made-up rows in its source's own format (#107).

The network is replaced by a dict of URL to bytes and data/published by a temp folder, so these check what each runner
publishes (records, provenance, dates) and that a source missing the county fails without touching the last snapshot.
"""
import io
import json

import openpyxl
import pytest

from pipeline import common as c
from pipeline.datasets import REGISTRY, base, permits
from pipeline.tests.test_market_census import _pl_zip

CFG = c.load_config()
HOME = c.home_county(CFG)


@pytest.fixture
def source(tmp_path, monkeypatch):
    """Serve `files` (URL to bytes) in place of the network; anything else is a 404."""
    files: dict[str, bytes] = {}
    pub = tmp_path / "published"
    pub.mkdir()
    monkeypatch.setattr(c, "PUBLISHED", pub)
    monkeypatch.setattr(c, "RAW", tmp_path / "raw")
    monkeypatch.setattr(base, "PROVENANCE", pub / "provenance.json")
    monkeypatch.setenv("MVW_NOW", "2026-01-01T00:00:00Z")

    def fetch(url, **_):
        if url not in files:
            raise c.FetchError(f"{url} not found")
        return files[url]
    monkeypatch.setattr(c, "fetch", fetch)
    monkeypatch.setattr(c, "head", lambda url, **_: {"etag": c.sha256_bytes(files[url]), "last_modified": "", "length": ""}
                        if url in files else None)
    return files


def run(source_id, **cfg):
    ctx = base.Context(source_id=source_id, cfg={**CFG["sources"][source_id], **cfg}, county=HOME)
    return REGISTRY[source_id](ctx)


def published(name):
    return json.loads((c.PUBLISHED / name).read_text())


def acs_file(columns, geo_ids, value=100, moe=10):
    head = "|".join(["GEO_ID", *(f"{table}_{kind}{n}" for table, n in columns for kind in ("E", "M"))])
    rows = ["|".join([g, *(str(v) for _ in columns for v in (value, moe))]) for g in geo_ids]
    return ("\n".join([head, *rows]) + "\n").encode()


# ------------------------------------------------------------ Census surveys

BROADBAND_GEOS = ["0500000US51113", "0400000US51", *(f"0500000US51{n}" for n in CFG["sources"]["acs5_broadband"]["neighbors"])]


def test_broadband_share_per_period(source):
    url = CFG["sources"]["acs5_broadband"]["url"]
    for year in (2021, 2022):
        rows = ["GEO_ID|B28002_E001|B28002_M001|B28002_E004|B28002_M004", *(f"{g}|200|9|{year - 1861}|8" for g in BROADBAND_GEOS)]
        source[url.format(year=year)] = "\n".join(rows).encode()
    assert run("acs5_broadband")["status"] == "updated"
    out = published("broadband.json")
    assert [p["period"] for p in out["periods"]] == ["2017-2021", "2018-2022"]
    assert out["periods"][0]["geos"]["51113"] == {"households": {"e": 200, "m": 9}, "broadband": {"e": 160, "m": 8}, "share": 0.8}
    assert out["meta"]["data_through"] == "2022-12-31" and out["meta"]["rows"] == 2 * len(BROADBAND_GEOS)
    assert run("acs5_broadband")["status"] == "unchanged"


def test_broadband_without_the_county_fails_and_publishes_nothing(source):
    source[CFG["sources"]["acs5_broadband"]["url"].format(year=2021)] = acs_file([("B28002", "001"), ("B28002", "004")], BROADBAND_GEOS[1:])
    with pytest.raises(ValueError, match="0500000US51113 missing"):
        run("acs5_broadband")
    assert not (c.PUBLISHED / "broadband.json").exists()


def test_acs_covers_the_county_every_focus_zip_and_the_edge_counties(source):
    edges = [f for f, x in c.region_counties(CFG).items() if x["role"] == "edge"]
    geos = ["0500000US51113", *(f"860Z200US{z}" for z in c.focus_zips(CFG)), *(f"0500000US{f}" for f in edges)]
    url = CFG["sources"]["acs5"]["url"]
    source[url.format(year=2024, table="b01003")] = acs_file([("B01003", "001")], geos, 14000, -555555555)
    source[url.format(year=2024, table="b25077")] = acs_file([("B25077", "001")], geos, 400000)
    assert run("acs5", tables=["b01003", "b25077"])["status"] == "updated"
    out = published("census.json")
    assert set(out["geos"]) == {"county", *(f"zcta-{z}" for z in c.focus_zips(CFG)), *(f"county-{f}" for f in edges)}
    assert out["geos"]["zcta-22727"]["B25077_001"] == {"e": 400000, "m": 10}
    assert out["geos"]["county"]["B01003_001"]["m_note"] == "controlled"
    assert out["meta"]["period"] == "2020-2024"


def test_decennial_counts_for_both_years(source):
    cfg = CFG["sources"]["decennial"]
    source.update({cfg["url_2010"]: _pl_zip(2010), cfg["url_2020"]: _pl_zip(2020)})
    assert run("decennial")["rows"] == 2
    assert {y: v["P1_001"] for y, v in published("decennial.json")["counts"].items()} == {"2010": 13308, "2020": 13308}


# ------------------------------------------------------------ building permits

def bps(year, madison=(40, 12_000_000, 40)):
    """One BPS county file: Madison as given (units, value, units reported), the neighbors and another state plain."""
    row = "{y},{st},{co},3,5,X County ,{n},{n},{v},2,4,500000,0,0,0,0,0,0,{r},{r},{v},2,4,500000,0,0,0,0,0,0\n"
    n, v, r = madison
    text = "h1\nh2\n \n" + row.format(y=year, st="51", co="113", n=n, v=v, r=r)
    for co in CFG["sources"]["census_bps"]["neighbors"]:
        text += row.format(y=year, st="51", co=co, n=100, v=30_000_000, r=100)
    return ("Survey," + text + row.format(y=year, st="24", co="113", n=9, v=9, r=9)).encode()


def test_permits_keep_imputed_years_values_and_structure_types(source):
    cfg = CFG["sources"]["census_bps"]
    for year in range(2010, 2025):
        source[cfg["url"].format(year=year)] = bps(year, (40, 12_000_000, 30 if year == 2020 else 40))
    for year in (2024, 2025):
        source[permits.ytd_url(cfg["ytd_url"], year, 3)] = bps(f"{year}03", (year - 2015, 1, year - 2015))
    assert run("census_bps")["rows"] == 15
    out = published("permits.json")
    by_year = {y["year"]: y for y in out["years"]}
    assert by_year[2024] == {"year": 2024, "units_1": 40, "units_2": 4, "units_3_4": 0, "units_5plus": 0,
                             "units_total": 44, "value_total": 12_500_000, "units_reported": 44, "imputed": False}
    assert [y for y, r in by_year.items() if r["imputed"]] == [2020]
    assert out["compare"]["51"]["years"][-1]["units_1"] == 40 + 100 * len(cfg["neighbors"])
    assert out["ytd"]["through"] == "2025-03"
    assert out["ytd"]["counties"]["51113"] == {"units_1": 10, "reported_1": 10, "before_1": 9, "before_reported_1": 9}


def test_too_few_permit_years_fail(source):
    for year in range(2020, 2025):
        source[CFG["sources"]["census_bps"]["url"].format(year=year)] = bps(year)
    with pytest.raises(ValueError, match="only 5 BPS years"):
        run("census_bps")
    assert not (c.PUBLISHED / "permits.json").exists()


# ------------------------------------------------------------ Zillow

def zhvi(columns, rows):
    return ("\n".join([",".join([*columns, "2025-10-31", "2026-09-30", "2026-10-31"]), *(",".join(r) for r in rows)]) + "\n").encode()


@pytest.mark.parametrize(("source_id", "dataset", "columns", "row", "key"), [
    ("zillow_zhvi_county", "market_county", ["RegionName", "RegionType", "StateCodeFIPS", "MunicipalCodeFIPS"],
     ["Madison County", "county", "51", "113"], "51-113"),
    ("zillow_zhvi_zip", "market_zip", ["RegionName", "RegionType", "CountyName"], ["22727", "zip", "Madison County"], "22727"),
    ("zillow_zhvi_metro", "market_metro", ["RegionName", "RegionType"], ['"Charlottesville, VA"', "msa"], "Charlottesville, VA"),
])
def test_zillow_series_by_geography(source, source_id, dataset, columns, row, key):
    source[CFG["sources"][source_id]["url"]] = zhvi(columns, [[*row, "400000.4", "", "417382.6"]])
    assert run(source_id) == {"status": "updated", "rows": 2, "data_through": "2026-10"}
    out = published(f"{dataset}.json")
    assert out["series"][key]["points"] == [["2025-10", 400000], ["2026-10", 417383]]
    assert out["series"][key]["trailing"]["change_1y"] == {"from": "2025-10", "from_value": 400000, "pct": 4.3}
    # The other places asked for are not in this file: listed as unavailable, never as zero.
    others = [s for k, s in out["series"].items() if k != key]
    assert others and all(s == {"available": False, "points": [], "reason": "region not in provider file"} for s in others)


def test_a_changed_zillow_header_fails(source):
    source[CFG["sources"]["zillow_zhvi_zip"]["url"]] = b"Region,October\n22727,1\n"
    with pytest.raises(ValueError, match="unexpected ZHVI header"):
        run("zillow_zhvi_zip")


# ------------------------------------------------------------ flood zones and parcels

def square(x, y, size=0.01):
    return {"type": "Polygon", "coordinates": [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]]}


@pytest.fixture
def arcgis(source, monkeypatch):
    """Answer ArcGIS queries by layer number, whatever the query string."""
    layers: dict[str, list] = {}
    monkeypatch.setattr(c, "fetch", lambda url, **_: json.dumps({"features": layers[url.split("/query?")[0].rsplit("/", 1)[1]]}).encode())
    return layers


def test_flood_zones_and_the_newest_real_panel_date(arcgis):
    arcgis["28"] = [{"type": "Feature", "geometry": square(-78.3, 38.4), "properties": {"FLD_ZONE": "AE", "ZONE_SUBTY": None}},
                    {"type": "Feature", "geometry": None, "properties": {"FLD_ZONE": "A", "ZONE_SUBTY": None}}]
    # 2008-01-05 and the 9999-09-09 placeholder FEMA uses for panels with no date.
    arcgis["3"] = [{"properties": {"FIRM_PAN": "a", "EFF_DATE": 1199491200000}}, {"properties": {"FIRM_PAN": "b", "EFF_DATE": 253392451200000}}]
    assert run("fema_nfhl") == {"status": "updated", "rows": 1, "data_through": "2008-01-05"}
    assert published("flood.json")["meta"]["zones"] == ["AE"] and published("flood.json")["meta"]["panel_count"] == 2
    assert published("flood.geojson")["features"][0]["properties"] == {"zone": "AE", "subtype": None}
    assert run("fema_nfhl")["status"] == "unchanged"


def test_no_flood_zones_fails(arcgis):
    arcgis.update({"28": [], "3": []})
    with pytest.raises(ValueError, match="no flood zones"):
        run("fema_nfhl")


def test_parcels_carry_acres_and_flood_share(arcgis):
    (c.PUBLISHED / "flood.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": square(-78.3, 38.4), "properties": {"zone": "AE"}}]}))
    arcgis["0"] = [{"type": "Feature", "geometry": square(x, 38.4), "properties": {"PTM_ID": pid, "PARCELID": pid, "LASTUPDATE": 1767225600000}}
                   for pid, x in (("38-16B", -78.3), ("40-1", -78.2))]
    assert run("vgin_parcels", min_rows=2)["rows"] == 2
    out = published("parcels.json")["parcels"]
    assert set(out) == {"38-16B", "40-1"}
    assert out["38-16B"]["f"] == ["AE"] and out["38-16B"]["fs"] == pytest.approx(1, abs=0.01) and "f" not in out["40-1"]
    assert 230 < out["40-1"]["a"] < 245  # 0.01 by 0.01 degrees here is about 239 acres


def test_too_few_parcels_fail(arcgis):
    arcgis["0"] = [{"type": "Feature", "geometry": square(-78.3, 38.4), "properties": {"PTM_ID": "1-1", "PARCELID": "1-1", "LASTUPDATE": None}}]
    with pytest.raises(ValueError, match="only 1 parcels"):
        run("vgin_parcels")
    assert not (c.PUBLISHED / "parcels.json").exists()


# ------------------------------------------------------------ Cooper Center workbooks

def workbook(*rows):
    wb = openpyxl.Workbook()
    for r in rows:
        wb.active.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_cooper_estimates_and_projections(source):
    est, proj = (CFG["sources"][f"cooper_population_{k}"] for k in ("estimates", "projections"))
    source[est["url"]] = workbook(["FIPS Code", "Name", "April 1, 2020 Census", "July 1, 2025 Estimate"], ["51113", "Madison", 13837, 14012.4])
    source[proj["url"]] = workbook(["FIPS", "Geography Name", "Total Population", None], [None, None, 2030, 2040], ["51113", "Madison", 14060.2, 14496.1])
    run("cooper_population_estimates")
    run("cooper_population_projections")
    assert [(p["year"], p["population"], p["kind"]) for p in published(f"{est['dataset']}.json")["points"]] \
        == [(2020, 13837, "count"), (2025, 14012, "estimate")]
    assert [(p["year"], p["population"]) for p in published(f"{proj['dataset']}.json")["points"]] == [(2030, 14060), (2040, 14496)]
