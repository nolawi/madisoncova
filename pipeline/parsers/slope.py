"""Slope of the land from a USGS 3DEP elevation tile (1/3 arc-second, about 10 meters), summed up by parcel.

The tile is one GeoTIFF covering a whole degree (nearly 500 MB), cut into 512-pixel squares. read_layout() reads its
index and window() fetches only the squares that cover the county, so a run downloads about a tenth of it.
"""
from __future__ import annotations

import io
import math
import struct
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any, Callable

import numpy as np

HEAD_BYTES = 65536       # the header and the list of squares sit at the start of the file
METERS_PER_DEGREE = 111_320.0
MIN_CELLS = 10           # about a quarter acre; below that a share of the parcel means little
NO_DATA = -9000.0

Read = Callable[[int, int], bytes]  # (offset, length) -> bytes


@dataclass
class Layout:
    width: int
    height: int
    tile: int
    offsets: tuple[int, ...]
    sizes: tuple[int, ...]
    lon0: float   # west edge
    lat0: float   # north edge
    step: float   # degrees per pixel


def _tags(head: bytes) -> dict[int, tuple]:
    if head[:4] != b"II*\0":
        raise ValueError("elevation tile is not a little-endian TIFF")
    at = struct.unpack_from("<I", head, 4)[0]
    out: dict[int, tuple] = {}
    for i in range(struct.unpack_from("<H", head, at)[0]):
        entry = at + 2 + 12 * i
        tag, kind, n = struct.unpack_from("<HHI", head, entry)
        code = {3: "H", 4: "I", 12: "d"}.get(kind)
        if code is None:
            continue
        size = struct.calcsize(f"<{n}{code}")
        where = entry + 8 if size <= 4 else struct.unpack_from("<I", head, entry + 8)[0]
        out[tag] = struct.unpack_from(f"<{n}{code}", head, where)
    return out


def read_layout(head: bytes) -> Layout:
    t = _tags(head)
    # 32-bit floats, LZW, floating-point predictor, square tiles: what window() knows how to read.
    if (t.get(258), t.get(259), t.get(317), t.get(339)) != ((32,), (5,), (3,), (3,)) or 322 not in t or t[322] != t.get(323):
        raise ValueError("elevation tile changed format")
    (step, step_y, _), (px, py, _, lon, lat, _) = t[33550], t[33922]
    if (px, py) != (0, 0) or abs(step - step_y) > 1e-12:
        raise ValueError("elevation tile changed its grid")
    return Layout(t[256][0], t[257][0], t[322][0], t[324], t[325], lon, lat, step)


def _decode(raw: bytes, size: int) -> np.ndarray:
    """One square's elevations: Pillow (libtiff) reads it as a TIFF of its own."""
    from PIL import Image

    tags = [(256, 4, size), (257, 4, size), (258, 3, 32), (259, 3, 5), (262, 3, 1), (277, 3, 1), (317, 3, 3),
            (322, 4, size), (323, 4, size), (324, 4, 8), (325, 4, len(raw)), (339, 3, 3)]
    body = raw + b"\0" * (len(raw) % 2)
    ifd = struct.pack("<H", len(tags)) + b"".join(struct.pack("<HHII", tag, kind, 1, v) for tag, kind, v in tags) + b"\0" * 4
    with Image.open(io.BytesIO(b"II*\0" + struct.pack("<I", 8 + len(body)) + body + ifd)) as im:
        return np.asarray(im, dtype=np.float32)


def window(read: Read, lay: Layout, bbox: tuple[float, float, float, float]) -> tuple[np.ndarray, float, float]:
    """Elevations (meters) covering bbox (w, s, e, n) with a small margin, and the window's west and north edges."""
    w, s, e, n = bbox
    size, across = lay.tile, math.ceil(lay.width / lay.tile)
    c0, c1 = (int((x - lay.lon0) / lay.step) + d for x, d in ((w, -2), (e, 2)))
    r0, r1 = (int((lay.lat0 - y) / lay.step) + d for y, d in ((n, -2), (s, 2)))
    if c0 < 0 or r0 < 0 or c1 >= lay.width or r1 >= lay.height:
        raise ValueError(f"the elevation tile does not cover {bbox}")
    cols, rows = range(c0 // size, c1 // size + 1), range(r0 // size, r1 // size + 1)
    out = np.empty((len(rows) * size, len(cols) * size), dtype=np.float32)

    def fill(at: tuple[int, int]) -> None:
        i = at[0] * across + at[1]
        y, x = (at[0] - rows[0]) * size, (at[1] - cols[0]) * size
        out[y:y + size, x:x + size] = _decode(read(lay.offsets[i], lay.sizes[i]), size)

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(fill, [(r, col) for r in rows for col in cols]))
    return out, lay.lon0 + cols[0] * size * lay.step, lay.lat0 - rows[0] * size * lay.step


def percent_slope(z: np.ndarray, north: float, step: float) -> np.ndarray:
    """Rise over run in percent at every cell; NaN next to a cell with no elevation."""
    z = np.where(z < NO_DATA, np.nan, z)
    lat = np.radians(north - (np.arange(z.shape[0]) + 0.5) * step)
    dy = np.gradient(z, step * METERS_PER_DEGREE, axis=0)
    dx = np.gradient(z, axis=1) / (step * METERS_PER_DEGREE * np.cos(lat))[:, None]
    return np.hypot(dx, dy) * 100


def gentle_share(slope: np.ndarray, west: float, north: float, step: float, features: list[dict[str, Any]],
                 limit: float) -> dict[str, int]:
    """Percent of each parcel (feature `id`) whose slope is under `limit` percent. Tiny parcels are left out."""
    import shapely
    from shapely.geometry import shape

    out: dict[str, int] = {}
    for f in features:
        g = shapely.make_valid(shape(f["geometry"]))
        w, s, e, n = g.bounds
        c0, c1 = max(0, int((w - west) / step)), int((e - west) / step) + 1
        r0, r1 = max(0, int((north - n) / step)), int((north - s) / step) + 1
        part = slope[r0:r1, c0:c1]
        xs = west + (c0 + np.arange(part.shape[1]) + 0.5) * step
        ys = north - (r0 + np.arange(part.shape[0]) + 0.5) * step
        shapely.prepare(g)
        cells = part[shapely.contains_xy(g, *np.meshgrid(xs, ys))]
        cells = cells[~np.isnan(cells)]
        if len(cells) >= MIN_CELLS:
            out[f["properties"]["id"]] = round(100 * float((cells < limit).mean()))
    return dict(sorted(out.items()))
