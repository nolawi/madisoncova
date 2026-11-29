import pytest

from pipeline.adapters import parcels as P


@pytest.mark.parametrize("raw,expected", [
    ("57        36A5736A", "57-36A"),
    ("27A  1     2272", "27A-1-2"),
    ("27A  1    102710", "27A-1-10"),
    ("21         5A215A", "21-5A"),
    ("1           111", "1-1"),
    ("", None),
])
def test_vgin_ids_decode_to_county_map_ids(raw, expected):
    assert P.vgin_to_map_id(raw) == expected


SQ = {"type": "Polygon", "coordinates": [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]]]}


def shifted(dx, dy):
    return {"type": "Polygon", "coordinates": [[[x + dx, y + dy] for x, y in SQ["coordinates"][0]]]}


def test_mapped_acres_of_small_square():
    # 0.001 deg square near the equator is about 111.3 m x 110.6 m ~ 3.04 acres
    assert P.mapped_acres(SQ) == pytest.approx(3.04, abs=0.05)


def test_overlap_detection():
    assert P.overlaps(SQ, shifted(0.0005, 0.0005))
    assert not P.overlaps(SQ, shifted(0.002, 0))
    cross = {"type": "Polygon", "coordinates": [[[-0.001, 0.0004], [0.002, 0.0004], [0.002, 0.0006], [-0.001, 0.0006], [-0.001, 0.0004]]]}
    assert P.overlaps(SQ, cross)  # no vertex inside either, edges cross


def test_flood_index():
    parcels = {"features": [{"properties": {"id": "A"}, "geometry": SQ},
                            {"properties": {"id": "B"}, "geometry": shifted(0.01, 0)}]}
    flood = {"features": [{"properties": {"zone": "AE"}, "geometry": shifted(0.0005, 0)}]}
    out = P.flood_index(parcels, flood)
    assert list(out) == ["A"] and out["A"]["zones"] == ["AE"]
    assert out["A"]["share"] == pytest.approx(0.5, abs=0.01)


def test_join_report():
    r = P.join_report({"1-1": [0, 0]}, ["1-1", "2-2", "1-1"])
    assert r == {"parcels": 2, "matched": 1, "rate": 0.5, "unmatched": ["2-2"]}


def test_split_parcels_merge_into_one_feature():
    feats = [{"properties": {"PTM_ID": "21        242124"}, "geometry": SQ},
             {"properties": {"PTM_ID": "21        242124"}, "geometry": shifted(0.01, 0)}]
    geo, index = P.build(feats)
    assert len(geo["features"]) == 1 and geo["features"][0]["geometry"]["type"] == "MultiPolygon"
    assert P.mapped_acres(geo["features"][0]["geometry"]) == pytest.approx(6.08, abs=0.1)
    assert list(index) == ["21-24"]
