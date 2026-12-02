import datetime
import io

import openpyxl
import pytest

from pipeline.datasets import build_prices


def _xlsx(months: int, years=range(2000, 2021)) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Vertical"
    ws.append(["Price Indexes of New Single-Family Houses Under Construction"])
    ws.append(["Month", None, "Laspeyres\n (Fixed)", "Fisher\n (Deflator)"])
    for y in years:
        for m in range(1, 13):
            ws.append([datetime.datetime(y, m, 1), " ", 100 + m, 50 + m])
    for m in range(1, months + 1):  # a partial year
        ws.append([datetime.datetime(2021, m, 1), "p", 1, 1])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_full_years_only_averaged():
    out = build_prices.parse(_xlsx(10))
    assert out[0] == {"year": 2000, "laspeyres": 106.5, "fisher": 56.5}
    assert out[-1]["year"] == 2020


def test_too_few_years_fails():
    with pytest.raises(ValueError):
        build_prices.parse(_xlsx(0, years=range(2000, 2005)))
