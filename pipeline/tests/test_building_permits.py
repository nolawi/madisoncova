from pipeline.parsers import building_permits as bp


def test_county_units():
    text = ("h1\nh2\n \n"
            "2024,51,113,3,5,Madison County                ,67,67,22337367,0,0,0,0,0,0,0,0,0,60,60,1,0,0,0,0,0,0,0,0,0\n")
    r = bp.county_units(text, "51", "113")
    assert r["units_total"] == 67 and r["units_reported"] == 60 and r["imputed"] is True
    assert bp.county_units(text, "51", "001") is None


def test_single_family_neighbors_and_state():
    text = ("h1\nh2\n \n"
            "2024,51,113,3,5,Madison County ,67,67,22337367,0,0,0,0,0,0,0,0,0,60,60,1,0,0,0,0,0,0,0,0,0\n"
            "2024,51,079,3,5,Greene County ,100,100,30000000,2,4,500000,0,0,0,0,0,0,100,100,30000000,0,0,0,0,0,0,0,0,0\n"
            "2024,24,001,3,5,Allegany County ,9,9,900,0,0,0,0,0,0,0,0,0,9,9,900,0,0,0,0,0,0,0,0,0\n")
    r = bp.single_family(text, "51", ["079", "157"])
    assert r["079"] == {"units_1": 100, "value_1": 30000000, "reported_1": 100}
    assert "157" not in r and "113" not in r
    assert r["state"] == {"units_1": 167, "value_1": 52337367, "reported_1": 160}
    assert bp.single_family(text, "42", ["079"]) == {}
