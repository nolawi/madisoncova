import io
import zipfile

import pytest

from pipeline.geo import is_shenandoah, read_shapefile, round_coords

shapefile = pytest.importorskip("shapefile")


def test_round_coords_keeps_shape_and_other_values():
    geom = {"type": "Point", "coordinates": (-78.1234567, 38.7654321), "n": 3}
    assert round_coords(geom) == {"type": "Point", "coordinates": [-78.12346, 38.76543], "n": 3}


def test_read_shapefile_from_zip(tmp_path):
    shp, shx, dbf = io.BytesIO(), io.BytesIO(), io.BytesIO()
    with shapefile.Writer(shp=shp, shx=shx, dbf=dbf) as w:
        w.field("MTFCC", "C")
        w.field("FULLNAME", "C")
        w.point(-78.25, 38.5)
        w.record("K2181", "Shenandoah Natl Pk")
    path = tmp_path / "x.zip"
    with zipfile.ZipFile(path, "w") as z:
        for ext, buf in (("shp", shp), ("shx", shx), ("dbf", dbf)):
            z.writestr(f"x.{ext}", buf.getvalue())
    [rec] = read_shapefile(path).iterShapeRecords()
    assert tuple(rec.shape.points[0]) == (-78.25, 38.5)
    assert is_shenandoah(rec.record)
    assert not is_shenandoah({"MTFCC": "K2182", "FULLNAME": "Shenandoah"})
