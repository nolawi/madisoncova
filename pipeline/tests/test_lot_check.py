"""One-lot check for edge counties with VGIN parcels: middle, mapped acres and flood share (pipeline/lot_check.py)."""
import pytest

from pipeline import lot_check


def _box(w, s, e, n, **props):
    return {"type": "Feature", "properties": props, "geometry": {"type": "Polygon", "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]]}}


def test_lot_of_two_parcels_with_a_flooded_quarter():
    lots = [_box(-78.50, 38.30, -78.499, 38.301), _box(-78.499, 38.30, -78.498, 38.301)]
    r = lot_check.summarize(lots, [_box(-78.50, 38.30, -78.4995, 38.302, FLD_ZONE="AE")])
    assert -78.50 < r["at"][0] < -78.498 and 38.30 < r["at"][1] < 38.301
    assert r["acres"] == pytest.approx(4.8, abs=0.1)
    assert r["flood"] == {"zones": ["AE"], "share": 0.25}


def test_no_flood_line_when_none_touches():
    assert "flood" not in lot_check.summarize([_box(-78.50, 38.30, -78.499, 38.301)], [])


def test_rejects_malformed_ids():
    with pytest.raises(SystemExit):
        lot_check.check("51079", ["57-7-5' OR 1=1"])
