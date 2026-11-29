import json
from pathlib import Path

import pytest

from pipeline import common as c
from pipeline.adapters import county_sales as cs

HEADER = cs.EXPECTED_HEADER

# Seven parcel rows from instrument 22-909 in the county PDF (one $2.396M sale).
SEVEN = [
    ["2944", "21-24", "$2,396,000", "6", "13", "2022", "22", "909", "52.366", "$366,600", "$2,624,400", ""],
    ["8394", "21-75A", "$2,396,000", "6", "13", "2022", "22", "909", "36.452", "$1,168,500", "", ""],
    ["8535", "21-75B", "$2,396,000", "6", "13", "2022", "22", "909", "3.005", "$41,000", "", ""],
    ["8536", "21-75E", "$2,396,000", "6", "13", "2022", "22", "909", "3.005", "$528,000", "", ""],
    ["8537", "21-75F", "$2,396,000", "6", "13", "2022", "22", "909", "3.005", "$41,000", "", ""],
    ["8538", "21-24A", "$2,396,000", "6", "13", "2022", "22", "909", "3.005", "$51,000", "", ""],
    ["8539", "21-24B", "$2,396,000", "6", "13", "2022", "22", "909", "3.005", "$51,000", "", ""],
]


def txs(rows):
    return cs.build_transactions(cs.rows_from_cells([HEADER] + rows), "51113")


def test_seven_parcel_sale_counts_once():
    out = txs(SEVEN)
    assert len(out) == 1
    t = out[0]
    assert t["price"] == 2_396_000
    assert t["parcel_count"] == 7
    assert [p["map_id"] for p in t["parcels"]][:2] == ["21-24", "21-75A"]
    assert t["total_acreage"] == pytest.approx(103.843)
    assert t["acreage_complete"] is True
    assert t["flags"] == []
    assert t["id"] == "51113-2022-909"


def test_missing_instrument_kept_and_uncertain():
    rows = [["1", "10-1", "$100,000", "3", "4", "2023", "", "", "2.0", "", "", ""],
            ["2", "10-2", "$100,000", "3", "4", "2023", "", "", "1.0", "", "", ""]]
    out = txs(rows)
    assert len(out) == 2  # not merged without an instrument identifier
    assert all("missing_instrument" in t["flags"] and t["uncertain"] for t in out)
    assert all(t["instrument"] is None for t in out)


def test_duplicate_parcel_rows_deduplicated_and_flagged():
    rows = [["1", "40-13B", "$650,000", "8", "1", "2022", "22", "1134", "2.441", "", "", ""],
            ["1", "40-13B", "$650,000", "8", "1", "2022", "22", "1134", "2.441", "", "", ""],
            ["2", "40-13C", "$650,000", "8", "1", "2022", "22", "1134", "6.059", "", "", ""]]
    (t,) = txs(rows)
    assert t["parcel_count"] == 2
    assert "duplicate_parcel" in t["flags"]
    assert t["total_acreage"] == pytest.approx(8.5)


def test_same_parcel_resold_is_two_transactions():
    rows = [["1", "40-13B", "$300,000", "1", "5", "2022", "22", "10", "2", "", "", ""],
            ["1", "40-13B", "$350,000", "1", "5", "2024", "24", "20", "2", "", "", ""]]
    assert len(txs(rows)) == 2


def test_price_mismatch_flagged():
    rows = [["1", "1-1", "$500,000", "1", "5", "2024", "24", "7", "2", "", "", ""],
            ["2", "1-2", "$510,000", "1", "5", "2024", "24", "7", "2", "", "", ""]]
    (t,) = txs(rows)
    assert "price_mismatch" in t["flags"] and t["uncertain"]


@pytest.mark.parametrize("acres,total,complete", [
    (["0.000", "0.340"], 0.34, False),   # zero acreage treated as unknown, not as land
    (["", "1.5"], 1.5, False),           # blank acreage
    (["abc", ""], None, False),          # unparseable, nothing known
    (["0.109", "0.362"], 0.471, True),   # small lots add up
])
def test_acreage_edge_cases(acres, total, complete):
    rows = [["1", f"9-{i}", "$294,500", "12", "17", "2024", "24", "1646", a, "", "", ""]
            for i, a in enumerate(acres)]
    (t,) = txs(rows)
    assert t["acreage_complete"] is complete
    assert t["total_acreage"] == (pytest.approx(total) if total is not None else None)
    assert t["land_use"] == "unknown"


def test_invalid_date_and_instrument_year():
    rows = [["1", "5-5", "$1,000", "2", "30", "2023", "23", "5", "1", "", "", ""],
            ["2", "5-6", "$9,000", "12", "30", "2023", "24", "6", "1", "", "", ""]]
    a, b = sorted(txs(rows), key=lambda t: t["id"])
    assert "invalid_date" in a["flags"] and a["date"] is None
    assert "instrument_year_differs" in b["flags"]


def test_schema_change_rejected():
    with pytest.raises(cs.SchemaError):
        cs.rows_from_cells([["MRECNO", "PARCEL", "PRICE"], ["1", "2", "3"]])
    with pytest.raises(cs.SchemaError):
        cs.rows_from_cells([["1", "2", "3"]])


def test_validate_blocks_thin_payload():
    rows = cs.rows_from_cells([HEADER] + SEVEN)
    errs = cs.validate(rows, cs.build_transactions(rows, "51113"), min_rows=150)
    assert errs and "rows" in errs[0]


REAL = sorted((c.RAW / "county_verified_sales").glob("*.pdf")) if (c.RAW / "county_verified_sales").exists() else []


@pytest.mark.skipif(not REAL, reason="county PDF not cached; run the refresh first")
def test_real_pdf_seven_parcel_example():
    rows, info = cs.parse_pdf(REAL[-1].read_bytes())
    out = cs.build_transactions(rows, "51113")
    t = next(t for t in out if t["id"] == "51113-2022-909")
    assert t["price"] == 2_396_000 and t["parcel_count"] == 7
    assert sum(1 for x in out if x["price"] == 2_396_000) == 1
    assert info["source_date"] == "2025-02-18"
