import pytest

from pipeline.datasets import population_region as p

HEADER = "STATE,COUNTY,ESTIMATESBASE2020,POPESTIMATE2020,POPESTIMATE2021\n"


def test_reads_each_county_and_pads_its_code():
    out = p.parse((HEADER + "51,079,20548,20601,20998\n51,3,1,2,3\n").encode(), ["51079", "51003"], 2021)
    assert out["51079"] == {"base": 20548, "points": [{"year": 2020, "population": 20601}, {"year": 2021, "population": 20998}]}
    assert out["51003"]["base"] == 1


def test_a_missing_county_or_year_fails():
    with pytest.raises(ValueError, match="51157"):
        p.parse((HEADER + "51,079,1,2,3\n").encode(), ["51079", "51157"], 2021)
    with pytest.raises(ValueError, match="POPESTIMATE2022"):
        p.parse(HEADER.encode(), ["51079"], 2022)
