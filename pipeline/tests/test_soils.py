"""Septic soils by parcel: reading Soil Data Access answers, rating map units, and the share of each parcel per rating."""
import json

import pytest

from pipeline import common as c
from pipeline.datasets import REGISTRY, base
from pipeline.parsers import soils as S

CFG = c.load_config()


def box(w, s, e, n, pid="A"):
    return {"properties": {"id": pid}, "geometry": {"type": "Polygon", "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]]}}


def wkt(w, s, e, n):
    return f"POLYGON (({w} {s}, {e} {s}, {e} {n}, {w} {n}, {w} {s}))"


def component(unit, percent, rating):
    return {"mukey": unit, "percent": percent, "rating": rating}


def test_rows_pair_values_with_column_names():
    assert S.rows(b'{"Table": [["mukey", "percent"], ["1", "85"]]}') == [{"mukey": "1", "percent": "85"}]
    assert S.rows(b"{}") == []
    with pytest.raises(ValueError, match="not a Soil Data Access answer"):
        S.rows(b"<html>Request Rejected</html>")


def test_a_unit_takes_the_rating_that_covers_most_of_it():
    assert S.unit_ratings([
        component("mixed", "30", "Very limited"), component("mixed", "25", "Somewhat limited"), component("mixed", "30", "Somewhat limited"),
        component("tie", "40", "Somewhat limited"), component("tie", "40", "Very limited"),
        component("rock", "85", "Not rated"), component("water", "100", None),
    ]) == {"mixed": 1, "tie": 0, "rock": S.UNRATED, "water": S.UNRATED}
    with pytest.raises(ValueError, match="unknown septic rating 'Severe'"):
        S.unit_ratings([component("x", "85", "Severe")])


def test_whole_percents_add_up():
    assert S.whole_percents([1, 1, 1, 0]) == [34, 33, 33, 0]


def test_septic_share_of_an_outline():
    polygons = [{"mukey": "v", "wkt": wkt(0, 0, 1, 1)}, {"mukey": "s", "wkt": wkt(1, 0, 2, 1)}, {"mukey": "rock", "wkt": wkt(2, 0, 3, 1)}]
    parcels = [box(0.5, 0, 2.5, 1, "all three"), box(1.2, 0, 1.4, 1, "one"), box(2.9, 0, 3.9, 1, "mostly outside"), box(8, 0, 9, 1, "outside")]
    assert S.septic_share(polygons, {"v": 0, "s": 1, "rock": S.UNRATED}, parcels) == {"all three": [25, 50, 0], "one": [0, 100, 0]}


@pytest.fixture
def usda(tmp_path, monkeypatch):
    """A survey of two outlines, served one per page, and one parcel across both."""
    outlines = [["7", "v", wkt(0, 0, 1, 1)], ["9", "s", wkt(1, 0, 2, 1)]]
    asked = []

    def fetch(url, data, **_):
        query = json.loads(data)["query"]
        asked.append(query)
        if "saverest" in query:
            table = [["saverest"], ["8/25/2026 5:21:46 PM"]]
        elif "cointerp" in query:
            table = [["mukey", "percent", "rating"], ["v", "85", "Very limited"], ["s", "85", "Somewhat limited"]]
        else:
            after = int(query.split("mupolygonkey > ")[1].split()[0])
            page = [r for r in outlines if int(r[0]) > after][:1]
            table = [["mupolygonkey", "mukey", "wkt"], *page] if page else None
        return json.dumps({"Table": table} if table else {}).encode()
    monkeypatch.setattr(c, "fetch", fetch)
    monkeypatch.setattr(c, "PUBLISHED", tmp_path)
    monkeypatch.setattr(base, "PROVENANCE", tmp_path / "provenance.json")
    (tmp_path / "parcels.geojson").write_text(json.dumps({"features": [box(0.5, 0, 2, 1, "1-1")]}))
    return asked


def run(**cfg):
    return REGISTRY["usda_soils"](base.Context("usda_soils", {**CFG["sources"]["usda_soils"], **cfg}, c.home_county(CFG)))


def test_the_runner_reads_every_page_then_skips_an_unchanged_survey(usda):
    assert run(min_rows=1) == {"status": "updated", "rows": 1, "data_through": "2026-08-25"}
    assert json.loads((c.PUBLISHED / "soils.json").read_text())["parcels"] == {"1-1": [33, 67, 0]}
    assert len(usda) == 5   # the date, the ratings, two pages of outlines and the empty one after them
    assert run(min_rows=1)["status"] == "unchanged" and len(usda) == 6


def test_too_few_parcels_fail(usda):
    with pytest.raises(ValueError, match="only 1 parcels"):
        run()
    assert not (c.PUBLISHED / "soils.json").exists()
