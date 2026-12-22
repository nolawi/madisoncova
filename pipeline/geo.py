"""Shared shapefile and GeoJSON helpers for the map builders (areas.py, context_layers.py, drive_times.py)."""
from __future__ import annotations

import io
import zipfile
from pathlib import Path
from typing import Any


def read_shapefile(zpath: Path):
    """A reader over the one shapefile inside a Census zip, read in memory."""
    import shapefile  # pyshp

    zf = zipfile.ZipFile(zpath)
    stem = [n[:-4] for n in zf.namelist() if n.endswith(".shp")][0]
    return shapefile.Reader(shp=io.BytesIO(zf.read(stem + ".shp")), dbf=io.BytesIO(zf.read(stem + ".dbf")),
                            shx=io.BytesIO(zf.read(stem + ".shx")))


def round_coords(obj: Any, nd: int = 5) -> Any:
    """A GeoJSON geometry with every float rounded (5 decimals is about a meter)."""
    if isinstance(obj, float):
        return round(obj, nd)
    if isinstance(obj, (list, tuple)):
        return [round_coords(x, nd) for x in obj]
    if isinstance(obj, dict):
        return {k: round_coords(v, nd) for k, v in obj.items()}
    return obj


def is_shenandoah(record: Any) -> bool:
    """True for Shenandoah National Park in the TIGER area landmark file (MTFCC K2181, national park land)."""
    return record["MTFCC"] == "K2181" and "Shenandoah" in record["FULLNAME"]
