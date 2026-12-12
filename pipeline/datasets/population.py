"""Publish the Madison County row from each Cooper Center population workbook."""
from __future__ import annotations

import io
import re
from datetime import date
from typing import Any

import openpyxl

from .. import common as c
from .base import Context, publish, unchanged, unchanged_digest

PARSER = "cooper-population-v1"


def read_points(raw: bytes, fips: str, kind: str) -> list[dict]:
    workbook = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
    try:
        rows = workbook.worksheets[0].values
        if kind == "estimates":
            for header in rows:
                if header[0] == "FIPS Code" and header[2] == "April 1, 2020 Census":
                    match = re.fullmatch(r"July 1, (\d{4}) Estimate", str(header[3]))
                    if match:
                        years = (2020, int(match[1]))
                        break
            else:
                raise ValueError("Could not identify Census and estimate columns")
            tags = ("count", "estimate")
        elif kind == "projections":
            for header in rows:
                if header[:3] == ("FIPS", "Geography Name", "Total Population"):
                    years = next(rows)[2:4]
                    if years == (2030, 2040):
                        break
                    raise ValueError("Expected 2030 and 2040 projection columns")
            else:
                raise ValueError("Could not identify projection header")
            tags = ("projection", "projection")
        else:
            raise ValueError(f"Unrecognized population workbook kind: {kind}")
        matches = [row for row in rows if str(row[0]).strip() == fips]
        if len(matches) != 1:
            raise ValueError(f"Expected one county row for {fips}, found {len(matches)}")
        counts = matches[0][2:4]
        if any(not isinstance(value, (int, float)) or value <= 0 for value in counts):
            raise ValueError(f"Missing or invalid population count for {fips}")
        return [{"year": year, "population": round(value), "kind": tag}
                for year, value, tag in zip(years, counts, tags, strict=True)]
    finally:
        workbook.close()


def run(ctx: Context) -> dict[str, Any]:
    cfg = ctx.cfg
    year = date.fromisoformat(cfg["released"]).year
    dataset = cfg["dataset"]
    raw = ctx.get(cfg["url"], ".xlsx")
    digest = c.sha256_bytes(raw + cfg["released"].encode() + ctx.county["fips"].encode())
    if previous := unchanged_digest(dataset, digest, PARSER):
        return unchanged(previous)
    points = read_points(raw, ctx.county["fips"], cfg["kind"])
    estimate = next((point for point in points if point["kind"] == "estimate"), None)
    if estimate and not 2020 < estimate["year"] <= year:
        raise ValueError("Estimate vintage does not match the configured release")
    # Projection dates are targets; data_through describes the publication vintage.
    through = f"{estimate['year']}-07-01" if estimate else cfg["released"]
    meta = {"dataset": dataset, "parser_version": PARSER, "source_id": ctx.source_id,
            "source_title": cfg["title"], "source_url": cfg["landing_page"], "released": cfg["released"],
            "data_through": through, "rows": len(points)}
    changed, _ = publish(dataset, {"meta": meta, "points": points}, source_ids=[ctx.source_id], source_digest=digest)
    return {"status": "updated" if changed else "unchanged", "rows": len(points), "data_through": through}
