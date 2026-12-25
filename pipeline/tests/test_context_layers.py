"""The map context layers built from small shapefiles in the Census layout: one home county, one edge county (#107)."""
import io
import zipfile

import pytest
import shapefile

from pipeline import context_layers as cl

CFG = {"region": {"home": "51113", "counties": {
    "51113": {"name": "Madison County, Virginia", "zips": ["22727"]},
    "51157": {"name": "Rappahannock County, Virginia", "zips": ["22740"]}}}}


def box(w, s, e, n):
    return [[[w, s], [w, n], [e, n], [e, s], [w, s]]]


def write(path, kind, fields, rows):
    """A Census-style zip holding one shapefile; `rows` are (coordinates, record)."""
    shp, shx, dbf = io.BytesIO(), io.BytesIO(), io.BytesIO()
    with shapefile.Writer(shp=shp, shx=shx, dbf=dbf, shapeType=kind) as w:
        for f in fields:
            w.field(f, "C", 60)
        for coords, record in rows:
            (w.poly if kind == shapefile.POLYGON else w.line)(coords)
            w.record(*record)
    with zipfile.ZipFile(path, "w") as z:
        for ext, buf in (("shp", shp), ("shx", shx), ("dbf", dbf)):
            z.writestr(f"{path.stem}.{ext}", buf.getvalue())


@pytest.fixture
def built(tmp_path):
    area, line = shapefile.POLYGON, shapefile.POLYLINE
    write(tmp_path / "tl_2024_us_county.zip", area, ["GEOID"],
          [(box(-78.5, 38.2, -78.1, 38.5), ["51113"]), (box(-78.5, 38.5, -78.1, 38.8), ["51157"]), (box(-77, 38, -76, 39), ["51047"])])
    write(tmp_path / "zcta.zip", area, ["ZCTA5CE20"], [(box(-78.4, 38.45, -78.2, 38.6), ["22740"])])
    write(tmp_path / "tl_2024_51_arealm.zip", area, ["MTFCC", "FULLNAME"],
          [(box(-78.5, 38.3, -78.45, 38.4), ["K2181", "Shenandoah National Pk"]), (box(-78.3, 38.3, -78.2, 38.4), ["K2540", "Some College"])])
    for fips, y in (("51113", 38.35), ("51157", 38.55)):
        write(tmp_path / f"tl_2024_{fips}_areawater.zip", area, ["FULLNAME"], [(box(-78.3, y, -78.29, y + 0.01), ["Pond"])])
        write(tmp_path / f"tl_2024_{fips}_linearwater.zip", line, ["FULLNAME"],
              [([[[-78.35, y], [-78.25, y]]], ["Robinson Riv"]), ([[[-78.35, y], [-78.3, y]]], [""])])
        write(tmp_path / f"tl_2024_{fips}_roads.zip", line, ["MTFCC", "FULLNAME"],
              [([[[-78.35, y], [-78.25, y]]], ["S1200", "State Rte 231"]), ([[[-78.35, y], [-78.25, y]]], ["S1500", "Farm Trl"]),
               ([[[-78.15, y], [-78.12, y]]], ["S1400", "Far Ln"])])
    gnis = tmp_path / "names.txt"
    head = "feature_id|feature_name|feature_class|state_name|county_name|map_name|prim_lat_dec|prim_long_dec"
    gnis.write_text("\n".join([head,
        "1|Town of Madison|Civil|Virginia|Madison|Madison East|38.38|-78.26", "2|Madison|Populated Place|Virginia|Madison|Madison East|38.3794|-78.2586",
        "3|Rapidan District|Civil|Virginia|Madison|Madison East|38.3|-78.3", "4|Oldtown (historical)|Populated Place|Virginia|Madison|Fletcher|38.4|-78.4",
        "5|Sperryville|Populated Place|Virginia|Rappahannock|Washington|38.55|-78.3", "6|Flint Hill|Populated Place|Virginia|Rappahannock|Flint Hill|38.76|-78.11",
        "7|Madison|Populated Place|Alabama|Madison|Madison|34.7|-86.7"]), encoding="utf-8")
    return cl.build(tmp_path, gnis, tmp_path / "zcta.zip", CFG)


def layer(fc, name):
    return [f for f in fc["features"] if f["properties"]["layer"] == name]


def test_the_home_county_is_whole_and_the_edge_county_only_around_its_zip(built):
    fc, _ = built
    assert fc["bbox"] == [-78.5, 38.2, -78.1, 38.5]
    assert fc["region_bbox"] == [-78.5, 38.2, -78.1, 38.6]
    assert [f["properties"]["county"] for f in layer(fc, "county-label")] == ["51113", "51157"]
    # Far Ln is outside ZIP 22740, so only the home county's copy is drawn; trails (S1500) never are.
    assert [(f["properties"]["name"], f["properties"].get("county")) for f in layer(fc, "road")] \
        == [("Far Ln", None), ("VA 231", None), ("VA 231", "51157")]


def test_park_and_streams_are_picked_and_named(built):
    fc, _ = built
    assert [f["properties"]["name"] for f in layer(fc, "park")] == ["Shenandoah National Park"]
    assert {(f["properties"]["name"], f["properties"]["rank"]) for f in layer(fc, "stream")} == {("Robinson River", 1)}
    assert len(layer(fc, "water")) == 1


def test_communities_list_the_home_county_once_and_label_edge_places(built):
    fc, communities = built
    assert [p["name"] for p in communities["communities"]] == ["Madison", "Oldtown (historical)"]
    assert communities["communities"][0]["class"] == "Populated Place"
    assert [(f["properties"]["name"], f["properties"].get("county")) for f in layer(fc, "community")] == [("Madison", None), ("Sperryville", "51157")]


def test_a_missing_county_fails(tmp_path):
    write(tmp_path / "tl_2024_us_county.zip", shapefile.POLYGON, ["GEOID"], [(box(-77, 38, -76, 39), ["51047"])])
    with pytest.raises(RuntimeError, match="51113"):
        cl.build(tmp_path, tmp_path / "none.txt", None, CFG)
