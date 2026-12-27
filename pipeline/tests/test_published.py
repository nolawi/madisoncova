"""Checks on the published data as a whole: every file in data/published/ that the site reads.

Unlike the per-dataset tests, these read the committed output, so a bad source file or a parser change that would
publish missing provenance, a short or broken series, NaN or negative figures, or parcel IDs that no longer join
fails CI before the refresh PR merges.
"""

import datetime
import json
import re

import pytest
import yaml

from pipeline.common import PUBLISHED, ROOT

FILES = sorted(PUBLISHED.glob("*.json")) + sorted(PUBLISHED.glob("*.geojson"))
SOURCES = yaml.safe_load((ROOT / "pipeline" / "sources.yaml").read_text())["sources"]
TODAY = datetime.date.today()


def _load(name):
    return json.loads((PUBLISHED / name).read_text())


def _source_backed():
    """Datasets written by a source runner: their meta names the source and carries its provenance."""
    out = []
    for path in sorted(PUBLISHED.glob("*.json")):
        meta = json.loads(path.read_text()).get("meta") or {}
        if "source_id" in meta and "parser_version" in meta:
            out.append(path.stem)
    return out


SOURCE_BACKED = _source_backed()

# Datasets whose meta.rows counts the published records one to one: [file stem, key of the records].
ONE_ROW_PER_RECORD = [
    ("areas", "parcels"),
    ("build_prices", "years"),
    ("closed_sales", "months"),
    ("drive", "parcels"),
    ("parcels", "parcels"),
    ("permits", "years"),
    ("population_estimates", "points"),
    ("population_projections", "points"),
    ("population_region", "counties"),
    ("regional_drive", "routes"),
    ("slope", "parcels"),
    ("soils", "parcels"),
]

# Yearly series that must have no gaps: [file stem, key of the list].
YEARLY = [("build_prices", "years"), ("permits", "years")]

# Keys whose numbers are coordinates and may be negative (longitudes west of Greenwich).
COORDINATE_KEYS = {"lon", "bbox", "c", "center", "coordinates"}


def _period_end(value: str) -> datetime.date:
    """data_through is a date (2024-12-27), a month (2026-10) or a year (2024); a month or year counts from its start."""
    parts = [int(p) for p in value.split("-")] + [1, 1]
    return datetime.date(*parts[:3])


@pytest.mark.parametrize("path", FILES, ids=lambda p: p.name)
def test_every_file_is_strict_json_with_no_nan_or_infinity(path):
    def refuse(token):
        raise ValueError(f"{path.name} contains {token}")

    json.loads(path.read_text(), parse_constant=refuse)


@pytest.mark.parametrize("stem", SOURCE_BACKED)
def test_source_backed_meta_has_provenance(stem):
    meta = _load(f"{stem}.json")["meta"]
    assert meta["dataset"] == stem
    for key in ("source_id", "source_url", "source_sha256", "parser_version", "imported_at", "data_through", "rows"):
        assert meta.get(key) not in (None, ""), f"{stem}: meta.{key} is missing"
    assert meta["source_id"] in SOURCES, f"{stem}: source {meta['source_id']} is not in pipeline/sources.yaml"
    assert re.fullmatch(r"[0-9a-f]{64}", meta["source_sha256"])
    assert re.fullmatch(r"https://\S+", meta["source_url"])
    imported = datetime.datetime.fromisoformat(meta["imported_at"].replace("Z", "+00:00")).date()
    assert imported <= TODAY
    through = _period_end(meta["data_through"])
    assert datetime.date(1900, 1, 1) < through <= max(imported, TODAY), f"{stem}: data_through {meta['data_through']}"
    assert isinstance(meta["rows"], int) and meta["rows"] > 0


@pytest.mark.parametrize("stem", SOURCE_BACKED)
def test_row_count_meets_the_sources_minimum(stem):
    meta = _load(f"{stem}.json")["meta"]
    minimum = SOURCES[meta["source_id"]].get("min_rows")
    if minimum is None:
        pytest.skip("no min_rows for this source")
    assert meta["rows"] >= minimum


@pytest.mark.parametrize("stem", SOURCE_BACKED)
def test_latest_provenance_entry_matches_the_file(stem):
    versions = [v for v in _load("provenance.json")["versions"] if v["dataset"] == stem]
    assert versions, f"{stem} has no entry in provenance.json"
    latest, meta = versions[-1], _load(f"{stem}.json")["meta"]
    assert (latest["rows"], latest["data_through"], latest["imported_at"]) == (
        meta["rows"], meta["data_through"], meta["imported_at"]
    )
    assert meta["source_id"] in latest["sources"]


@pytest.mark.parametrize(("stem", "key"), ONE_ROW_PER_RECORD)
def test_rows_count_the_published_records(stem, key):
    data = _load(f"{stem}.json")
    assert data["meta"]["rows"] == len(data[key])


@pytest.mark.parametrize(("stem", "key"), YEARLY)
def test_yearly_series_have_no_gaps(stem, key):
    years = [row["year"] for row in _load(f"{stem}.json")[key]]
    assert years == list(range(years[0], years[0] + len(years))), f"{stem}: years are not continuous"
    assert years[-1] <= TODAY.year


@pytest.mark.parametrize("path", [p for p in FILES if p.suffix == ".json"], ids=lambda p: p.name)
def test_no_negative_figures(path):
    found = []

    def walk(value, where, key):
        if key in COORDINATE_KEYS:
            return
        if isinstance(value, dict):
            for k, v in value.items():
                if not (k == "pct" and str(key).startswith("change_")):  # a price change can be a fall
                    walk(v, f"{where}.{k}", k)
        elif isinstance(value, list):
            for v in value:
                walk(v, f"{where}[]", key)
        elif isinstance(value, (int, float)) and not isinstance(value, bool) and value < 0:
            found.append(where)

    walk(json.loads(path.read_text()), "", None)
    assert not found, f"negative values at {sorted(set(found))[:5]}"


def test_parcel_ids_join_across_parcels_areas_drive_and_the_map():
    parcels = set(_load("parcels.json")["parcels"])
    assert set(_load("areas.json")["parcels"]) == parcels
    assert set(_load("drive.json")["parcels"]) <= parcels
    assert set(_load("slope.json")["parcels"]) <= parcels
    assert set(_load("soils.json")["parcels"]) <= parcels
    outlines = {f["properties"]["id"] for f in _load("parcels.geojson")["features"]}
    assert outlines == parcels


def test_context_layers_cover_every_region_county():
    """context.geojson: the home county whole, each edge county's focus area tagged with its FIPS, a name on
    each side of every shared county line, and the home county's box as the maps' default view."""
    from pipeline.common import home_county, load_config, region_counties

    cfg = load_config()
    home = home_county(cfg)["fips"]
    edges = [f for f in region_counties(cfg) if f != home]
    fc = _load("context.geojson")
    w, s, e, n = fc["bbox"]
    rw, rs, re_, rn = fc["region_bbox"]
    assert rw <= w < e <= re_ and rs <= s < n <= rn
    tagged = {f["properties"].get("county") for f in fc["features"]}
    labels = {f["properties"]["county"] for f in fc["features"] if f["properties"]["layer"] == "county-label"}
    for fips in edges:
        assert fips in tagged and {home, fips} <= labels
    # The home county's places (communities.json) never include an edge county's.
    names = {c["name"] for c in _load("communities.json")["communities"]}
    edge_places = {f["properties"]["name"] for f in fc["features"] if f["properties"]["layer"] == "community" and f["properties"].get("county")}
    assert not names & edge_places
