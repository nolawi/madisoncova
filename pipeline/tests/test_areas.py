"""Focus-area tagging (pipeline/areas.py): areas, bands, sale placement and the published snapshot."""
import json

import pytest
from shapely.geometry import box

from pipeline import areas as A
from pipeline import common as c

DEFS = {
    "zip": "22727",
    "center": {"name": "Town", "lat": 38.0, "lon": -78.0},
    "areas": [{"id": "town"}, {"id": "west"}, {"id": "east"}, {"id": "other"}],
    "bands": [5, 10],
    "outlines": {"zcta": {"name": "z", "url": "https://example.test/z"}, "place": {"name": "p", "url": "https://example.test/p"}},
}
ZIP = box(-78.3, 37.8, -77.8, 38.2)
TOWN = box(-78.01, 37.99, -77.99, 38.01)


def tagger():
    return A.Tagger(DEFS, ZIP, TOWN)


def test_band_labels_and_edges():
    assert A.band_labels([5, 10]) == ["0-5", "5-10", "10+"]
    assert A.band(0, [5, 10]) == "0-5"
    assert A.band(4.99, [5, 10]) == "0-5"
    assert A.band(5, [5, 10]) == "5-10"
    assert A.band(10, [5, 10]) == "10+"


def test_miles_is_great_circle():
    # One degree of latitude is about 69 miles.
    assert A.miles(-78.0, 39.0, -78.0, 38.0) == pytest.approx(69.1, abs=0.2)


@pytest.mark.parametrize("lon,lat,area", [
    (-78.0, 38.0, "town"),       # inside the town limits
    (-78.1, 38.05, "west"),      # in the ZIP, west of the center
    (-77.9, 38.05, "east"),      # in the ZIP, east of the center
    (-78.5, 38.05, "other"),     # outside the ZIP
])
def test_area(lon, lat, area):
    assert tagger().area(lon, lat) == area


def test_tag_has_area_band_and_miles():
    t = tagger().tag(-78.1, 38.0)
    assert t["ar"] == "west" and t["b"] == "5-10" and t["mi"] == pytest.approx(5.4, abs=0.1)


def test_sale_is_placed_by_its_largest_parcel_and_totals_add_up():
    parcels = {
        "1": {"c": [-78.1, 38.05], "a": 150.0},   # west, big
        "2": {"c": [-77.9, 38.05], "a": 2.0},     # east
        "3": {"c": [-78.0, 38.0], "a": 0.5},      # town
        "4": {"a": 3.0},                          # no outline: not tagged
    }
    sales = [
        {"id": "s1", "parcels": [{"map_id": "2"}, {"map_id": "1"}]},
        {"id": "s2", "parcels": [{"map_id": "3"}]},
        {"id": "s3", "parcels": [{"map_id": "9"}]},
    ]
    out = A.tag_all(DEFS, tagger(), parcels, sales, [{"name": "Ruth", "lon": -78.1, "lat": 38.1}])
    assert set(out["parcels"]) == {"1", "2", "3"}
    assert out["sales"]["s1"]["ar"] == "west" and out["sales"]["s1"]["p"] == "1"
    assert out["sales"]["s2"]["ar"] == "town"
    assert out["unplaced_sales"] == ["s3"]
    assert out["communities"]["Ruth"]["ar"] == "west"
    west = out["summary"]["west"]["all"]
    assert west == {"parcels": 1, "acres": 150, "parcels_100ac": 1, "acres_100ac": 150, "sales": 1}
    assert sum(a["all"]["parcels"] for a in out["summary"].values()) == 3
    assert sum(b["parcels"] for b in out["summary"]["west"]["bands"].values()) == 1


def test_definitions_are_checked(tmp_path):
    bad = tmp_path / "areas.yaml"
    bad.write_text("zip: '22727'\ncenter: {lat: 1, lon: 1}\nareas: [{id: west}, {id: town}, {id: east}, {id: other}]\nbands: [5, 10]\n")
    with pytest.raises(ValueError, match="town, west, east, other"):
        A.load_definitions(bad)
    bad.write_text("zip: '22727'\ncenter: {lat: 1, lon: 1}\nareas: [{id: town}, {id: west}, {id: east}, {id: other}]\nbands: [10, 5]\n")
    with pytest.raises(ValueError, match="increasing"):
        A.load_definitions(bad)


def test_repo_definitions_load():
    d = A.load_definitions()
    assert d["zip"] == "22727" and A.band_labels(d["bands"])[0].startswith("0-")


def test_tag_writes_once_and_is_idempotent(tmp_path, monkeypatch):
    monkeypatch.setenv("MVW_NOW", "2026-01-01T00:00:00Z")
    pub = tmp_path
    fc = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"layer": "zip"}, "geometry": json.loads(json.dumps(ZIP.__geo_interface__))},
        {"type": "Feature", "properties": {"layer": "town"}, "geometry": json.loads(json.dumps(TOWN.__geo_interface__))},
    ]}
    (pub / "areas.geojson").write_text(json.dumps(fc))
    (pub / "parcels.json").write_text(json.dumps({"meta": {"data_through": "2026-05-08"}, "parcels": {"1": {"c": [-78.1, 38.05], "a": 5.0}}}))
    (pub / "sales.json").write_text(json.dumps({"meta": {"data_through": "2024-12-27"}, "transactions": [{"id": "s1", "parcels": [{"map_id": "1"}]}]}))
    defs = tmp_path / "areas.yaml"
    import yaml
    defs.write_text(yaml.safe_dump(DEFS))
    assert A.tag(pub, defs)["status"] == "updated"
    snap = json.loads((pub / "areas.json").read_text())
    assert snap["meta"]["bands"] == ["0-5", "5-10", "10+"] and snap["sales"]["s1"]["ar"] == "west"
    assert A.tag(pub, defs)["status"] == "unchanged"


def test_tag_skips_without_outlines(tmp_path):
    assert A.tag(tmp_path)["status"] == "skipped"


def test_published_snapshot_matches_inputs():
    snap = c.read_json(c.PUBLISHED / "areas.json")
    parcels = c.read_json(c.PUBLISHED / "parcels.json")
    sales = c.read_json(c.PUBLISHED / "sales.json")
    if not snap:
        pytest.skip("areas.json not built")
    assert snap["meta"]["rows"] == len(parcels["parcels"])
    assert len(snap["sales"]) + len(snap["unplaced_sales"]) == len(sales["transactions"])
    defs = A.load_definitions()
    assert snap["meta"]["areas"] == defs["areas"] and snap["meta"]["bands"] == A.band_labels(defs["bands"]), \
        "areas.json is out of step with data/manual/areas.yaml: run python3 -m pipeline.areas"


def test_west_shape_follows_the_tagging_rule():
    west = A.west_outline(ZIP, TOWN, DEFS["center"]["lon"])
    # Inside the ZIP, west of the center, with the town's west half cut out.
    assert west.bounds == pytest.approx((-78.3, 37.8, -78.0, 38.2))
    assert not west.contains(A.Point(-78.005, 38.0))  # in town
    t = tagger()
    for lon, lat in [(-78.2, 38.1), (-78.05, 37.9), (-78.005, 38.0), (-77.9, 38.1), (-78.5, 38.0)]:
        assert west.contains(A.Point(lon, lat)) == (t.area(lon, lat) == "west"), (lon, lat)


def test_tag_adds_the_west_shape_to_the_outlines(tmp_path):
    pub = tmp_path
    fc = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"layer": "zip"}, "geometry": json.loads(json.dumps(ZIP.__geo_interface__))},
        {"type": "Feature", "properties": {"layer": "town"}, "geometry": json.loads(json.dumps(TOWN.__geo_interface__))},
    ]}
    (pub / "areas.geojson").write_text(json.dumps(fc))
    (pub / "parcels.json").write_text(json.dumps({"meta": {}, "parcels": {"1": {"c": [-78.1, 38.05], "a": 5.0}}}))
    defs = tmp_path / "areas.yaml"
    import yaml
    defs.write_text(yaml.safe_dump({**DEFS, "areas": [{"id": "town"}, {"id": "west", "name": "Toward the Blue Ridge"}, {"id": "east"}, {"id": "other"}]}))
    A.tag(pub, defs)
    out = json.loads((pub / "areas.geojson").read_text())
    west = [f for f in out["features"] if f["properties"]["layer"] == "west"]
    assert len(west) == 1 and west[0]["properties"]["name"] == "Toward the Blue Ridge"
    A.tag(pub, defs)  # idempotent: still one west feature
    assert sum(f["properties"]["layer"] == "west" for f in json.loads((pub / "areas.geojson").read_text())["features"]) == 1


def test_published_outlines_include_the_west_shape():
    fc = c.read_json(c.PUBLISHED / "areas.geojson")
    if not fc:
        pytest.skip("areas.geojson not built")
    by = {f["properties"]["layer"]: f for f in fc["features"]}
    assert "west" in by, "areas.geojson has no west shape: run python3 -m pipeline.areas"
    assert by["west"] == A.with_west(fc, A.load_definitions())["features"][-1]


def test_nearby_areas_are_their_zip_clipped_to_their_county():
    """#234: an area over the county line is its ZIP's outline inside its county, nothing past the county line."""
    from shapely.geometry import box
    defs = {"nearby": [{"id": "sperryville", "name": "Near Sperryville", "zip": "22740", "county": "51157"}]}
    zctas = {"22740": box(0, 0, 2, 1)}
    counties = {"51157": box(1, 0, 3, 1)}
    (f,) = A.nearby_outlines(zctas, counties, defs)
    assert f["properties"] == {"layer": "nearby", "id": "sperryville", "name": "Near Sperryville", "zip": "22740", "county": "51157"}
    assert A.shape(f["geometry"]).bounds == (1, 0, 2, 1)


def test_published_nearby_areas_match_areas_yaml():
    import json
    defs = A.load_definitions()
    fc = json.loads((A.c.PUBLISHED / "areas.geojson").read_text())
    # The site only reads polygons: a clip can leave stray points where a ZIP follows the county line (22935, Dyke).
    assert all(f["geometry"]["type"] in ("Polygon", "MultiPolygon") for f in fc["features"])
    got = sorted(f["properties"]["id"] for f in fc["features"] if f["properties"]["layer"] == "nearby")
    assert got == sorted(n["id"] for n in defs.get("nearby") or [])


def test_ridge_joins_the_areas_up_to_the_park_across_county_lines():
    """One tinted region: the areas, all the land between them and the park, inside the listed counties, no park."""
    from shapely.geometry import box
    west, north = box(2, 0, 3, 1), box(2.5, 2, 3.5, 3)
    park = box(1.0, -1, 1.7, 4)
    counties = {"a": box(0, -1, 5, 1.5), "b": box(0, 1.5, 3.2, 4)}
    r = A.ridge_outline([west, north], park, counties)
    assert r.geom_type == "Polygon"  # joined, not two pieces
    assert r.contains(box(1.75, 0.1, 2.9, 0.9)) and r.contains(box(1.75, 1.6, 2.4, 1.9))  # the land between, to the park
    assert r.intersection(park).area == 0
    assert not r.intersects(box(3.21, 1.6, 3.4, 1.9))  # outside every listed county: the hull's corner is cut off
    assert r.covers(north)  # an area keeps all of itself, even past a county line


def test_published_ridge_covers_the_tinted_areas():
    fc = c.read_json(c.PUBLISHED / "areas.geojson")
    if not fc or not A.load_definitions().get("ridge"):
        pytest.skip("no ridge")
    by = {f["properties"]["layer"]: A.shape(f["geometry"]) for f in fc["features"]}
    ridge = by["ridge"]
    assert ridge.geom_type == "Polygon" and ridge.is_valid
    for layer in ("west", "nearby"):
        assert by[layer].difference(ridge.buffer(0.001)).area < 1e-6, layer
