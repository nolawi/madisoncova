"""Slope by parcel: reading an elevation tile square by square, and the share of gentle cells in an outline."""
import io
import json
import struct

import numpy as np
import pytest
from PIL import Image, TiffImagePlugin

from pipeline import common as c
from pipeline.datasets import REGISTRY, base
from pipeline.parsers import slope as S

STEP = 1 / 10800   # 1/3 arc-second
CFG = c.load_config()


def box(w, s, e, n, pid="A"):
    return {"properties": {"id": pid}, "geometry": {"type": "Polygon", "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]]}}


def ramp(shape, percent):
    """Ground that climbs `percent` to the south."""
    return np.repeat((np.arange(shape[0]) * STEP * S.METERS_PER_DEGREE * percent / 100)[:, None], shape[1], axis=1).astype("float32")


def lzw_square(z):
    """One 512-pixel square as USGS stores it (LZW, floating-point predictor): the single strip of a small TIFF."""
    tags = TiffImagePlugin.ImageFileDirectory_v2()
    for tag, value in ((278, 512), (317, 3)):
        tags.tagtype[tag] = 3
        tags[tag] = value
    buf = io.BytesIO()
    Image.fromarray(z).save(buf, "TIFF", compression="tiff_lzw", tiffinfo=tags)
    with Image.open(buf) as im:
        (at,), (length,) = im.tag_v2[273], im.tag_v2[279]
    return buf.getvalue()[at:at + length]


def tile(z, west, north):
    """A GeoTIFF laid out like a USGS tile: the index first, then the squares row by row."""
    h, w = z.shape
    squares = [lzw_square(z[r:r + 512, col:col + 512]) for r in range(0, h, 512) for col in range(0, w, 512)]
    n = len(squares)
    entries = [(256, "H", [w]), (257, "H", [h]), (258, "H", [32]), (259, "H", [5]), (317, "H", [3]), (322, "H", [512]), (323, "H", [512]),
               (324, "I", [0] * n), (325, "I", [len(q) for q in squares]), (339, "H", [3]),
               (33550, "d", [STEP, STEP, 0]), (33922, "d", [0, 0, 0, west, north, 0])]
    extra_at = 8 + 2 + 12 * len(entries) + 4
    data_at = extra_at + sum(struct.calcsize(f"<{len(v)}{k}") for _, k, v in entries)
    entries[7] = (324, "I", [data_at + sum(len(q) for q in squares[:i]) for i in range(n)])
    index, extra = struct.pack("<H", len(entries)), b""
    for tag, kind, values in entries:
        packed = struct.pack(f"<{len(values)}{kind}", *values)
        index += struct.pack("<HHI", tag, {"H": 3, "I": 4, "d": 12}[kind], len(values))
        index += packed.ljust(4, b"\0") if len(packed) <= 4 else struct.pack("<I", extra_at + len(extra))
        extra += packed
    return b"II*\0" + struct.pack("<I", 8) + index + b"\0" * 4 + extra.ljust(data_at - extra_at, b"\0") + b"".join(squares)


def test_slope_of_a_ramp_whichever_way_it_faces():
    south = S.percent_slope(ramp((40, 40), 20), 38.5, STEP)
    assert south == pytest.approx(20, abs=0.01)
    east = S.percent_slope(ramp((40, 40), 20).T, 38.5, STEP)
    assert east == pytest.approx(20 / np.cos(np.radians(38.5)), rel=0.001)  # columns are closer together than rows


def test_gentle_share_counts_the_cells_inside_the_outline():
    slope = np.full((100, 100), 5.0)
    slope[:, 50:] = 30
    slope[0, 0] = np.nan
    at = lambda col: -78 + col * STEP
    parcels = [box(at(25), 38 - 60 * STEP, at(75), 38 - 20 * STEP, "half"), box(at(0), 38 - 20 * STEP, at(40), 38, "flat"),
               box(at(60), 38 - 20 * STEP, at(90), 38, "steep"), box(at(5), 38 - 7 * STEP, at(7), 38 - 5 * STEP, "tiny")]
    assert S.gentle_share(slope, -78, 38, STEP, parcels, 15) == {"flat": 100, "half": 50, "steep": 0}


def test_a_tile_in_another_format_fails():
    with pytest.raises(ValueError, match="little-endian TIFF"):
        S.read_layout(b"<html>" + b"\0" * 100)


@pytest.fixture
def usgs(tmp_path, monkeypatch):
    """A small elevation tile served by byte range, and one parcel in it."""
    z = np.vstack([ramp((800, 1024), 10), ramp((224, 1024), 40)])
    data = tile(z, -78.5, 38.5)
    asked = []

    def fetch(url, headers, **_):
        a, b = (int(x) for x in headers["Range"].removeprefix("bytes=").split("-"))
        asked.append((a, b))
        return data[a:b + 1]
    monkeypatch.setattr(S, "HEAD_BYTES", len(data))
    monkeypatch.setattr(c, "fetch", fetch)
    monkeypatch.setattr(c, "head", lambda url: {"etag": '"1"', "last_modified": "Mon, 12 May 2025 17:01:49 GMT", "length": ""})
    monkeypatch.setattr(c, "PUBLISHED", tmp_path)
    monkeypatch.setattr(base, "PROVENANCE", tmp_path / "provenance.json")
    parcel = box(-78.5 + 520 * STEP, 38.5 - 700 * STEP, -78.5 + 600 * STEP, 38.5 - 600 * STEP, "1-1")
    (tmp_path / "parcels.geojson").write_text(json.dumps({"features": [parcel]}))
    return asked


def run(**cfg):
    return REGISTRY["usgs_3dep"](base.Context("usgs_3dep", {**CFG["sources"]["usgs_3dep"], **cfg}, c.home_county(CFG)))


def test_the_runner_reads_only_the_squares_it_needs(usgs):
    assert run(min_rows=1) == {"status": "updated", "rows": 1, "data_through": "2025-05-12"}
    assert json.loads((c.PUBLISHED / "slope.json").read_text())["parcels"] == {"1-1": 100}
    assert len(usgs) == 2   # the index, then one square of four
    assert run(min_rows=1)["status"] == "unchanged" and len(usgs) == 2


def test_too_few_parcels_fail(usgs):
    with pytest.raises(ValueError, match="only 1 parcels"):
        run()
    assert not (c.PUBLISHED / "slope.json").exists()
