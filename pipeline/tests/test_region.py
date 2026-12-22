"""The region block in sources.yaml (#230): one home county, edge counties with their focus ZIPs."""
from pipeline import common as c
from pipeline.datasets import parcels


def test_home_county_keeps_the_fields_adapters_read():
    home = c.home_county(c.load_config())
    assert home["fips"] == "51113" and home["role"] == "home"
    assert home["state_fips"] + home["county_fips"] == home["fips"]
    assert "22727" in home["zips"]


def test_edge_counties_list_their_focus_zips():
    counties = c.region_counties(c.load_config())
    assert [f for f, x in counties.items() if x["role"] == "home"] == ["51113"]
    assert counties["51157"]["role"] == "edge" and counties["51157"]["zips"] == ["22740"]
    assert counties["51079"]["role"] == "edge" and counties["51079"]["zips"] == ["22973", "22935"]
    for fips, x in counties.items():
        assert x["state_fips"] + x["county_fips"] == fips


def test_parcels_load_only_for_counties_with_a_source():
    assert parcels.counties_for("vgin_parcels", c.load_config()) == ["51113"]


def test_focus_zips_and_their_published_figures():
    """#236: every focus ZIP in the region, home first, has a Zillow series and Census ZCTA figures."""
    import json
    zips = c.focus_zips(c.load_config())
    assert zips[0] == "22727" and {"22740", "22973", "22935"} <= set(zips)
    market = json.loads((c.PUBLISHED / "market_zip.json").read_text())["series"]
    census = json.loads((c.PUBLISHED / "census.json").read_text())["geos"]
    for z in zips:
        assert market[z]["available"] and f"zcta-{z}" in census


def test_every_edge_county_has_sales_population_permits_and_census_figures():
    """The market, growth and home pages set each edge county beside the home county."""
    import json
    load = lambda n: json.loads((c.PUBLISHED / f"{n}.json").read_text())  # noqa: E731
    closed, pop, permits, census = load("closed_sales"), load("population_region"), load("permits"), load("census")
    for fips, x in c.region_counties(c.load_config()).items():
        assert fips in pop["counties"] and fips in permits["compare"], x["name"]
        if x["role"] == "edge":
            assert [m["month"] for m in closed["neighbors"][fips]["months"]] == [m["month"] for m in closed["months"]]
            assert closed["neighbors"][fips]["name"].startswith(x["short"])
            assert f"county-{fips}" in census["geos"]


def test_every_edge_zip_has_a_place_name_and_a_map_area():
    """Adding a ZIP over the county line means editing sources.yaml and areas.yaml together (docs/OPERATIONS.md)."""
    from pipeline import areas
    cfg, defs = c.load_config(), areas.load_definitions()
    edges = {f: x for f, x in c.region_counties(cfg).items() if x["role"] == "edge"}
    assert {(z, f) for f, x in edges.items() for z in x["zips"]} == {(n["zip"], n["county"]) for n in defs["nearby"]}
    for f, x in edges.items():
        assert set(x["places"]) == set(x["zips"]), f"{x['name']}: name every ZIP in `places`"
        assert f in defs["ridge"]["counties"], f"{x['name']}: add {f} to `ridge.counties` in areas.yaml"
    assert defs["zip"] == c.home_county(cfg)["zips"][0]
