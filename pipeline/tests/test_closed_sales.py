import pytest

from pipeline.datasets import closed_sales

HEADER = '"FREQUENCY","PERIOD BEGIN","REGION TYPE","REGION NAME","HOMES SOLD","MEDIAN SALE PRICE NSA ($)"\n'


def _csv(*rows: str) -> bytes:
    return (HEADER + "\n".join(rows) + "\n").encode()


def _row(month: str, sold: str = "9", median: str = "378900", name: str = "Madison County, VA") -> str:
    return f'"Monthly","{month}-01","County","{name}",{sold},{median}'


def _parse(*rows: str):
    return closed_sales.parse(_csv(*rows), "Madison County, VA", "2025-01")


def test_keeps_the_county_from_the_first_month_in_order():
    out = _parse(_row("2025-02", "0", "NA"), _row("2025-01"), _row("2024-12"), _row("2025-01", name="Madison County, AL"))
    assert out == [{"month": "2025-01", "sold": 9, "median": 378900}, {"month": "2025-02", "sold": 0, "median": None}]


@pytest.mark.parametrize("rows", [
    [_row("2025-01"), _row("2025-03")],
    [_row("2025-01"), _row("2025-01")],
    [_row("2025-01", "NA")],
    [_row("2025-01", name="Madison County, AL")],
], ids=["gap", "repeated", "no count", "county missing"])
def test_bad_rows_fail(rows):
    with pytest.raises(ValueError):
        _parse(*rows)


def test_a_changed_header_fails():
    with pytest.raises(ValueError, match="HOMES SOLD"):
        closed_sales.parse(b'"FREQUENCY","PERIOD BEGIN"\n', "Madison County, VA", "2025-01")
