"""Odd source values are listed once, when they first appear, and never on an unchanged refresh (#107)."""
import copy
import json

from pipeline import odd_values as odd
from pipeline import refresh, report_summary


def _data():
    return {
        "permits": {"years": [{"year": 2023, "value_total": 3_000_000, "units_total": 10},
                              {"year": 2024, "value_total": 3_200_000, "units_total": 10}],
                    "compare": {"51079": {"name": "Greene", "years": [{"year": 2024, "value_1": 600_000, "units_1": 2}]}}},
        "market_county": {"series": {"51-113": {"region": "Madison County", "points": [["2026-09", 400000], ["2026-10", 404000]]}}},
        "parcels": {"meta": {"rows": 9602}},
    }


def test_nothing_to_say_when_figures_are_ordinary_or_missing():
    assert odd.odd_values(_data(), _data()) == []
    assert odd.odd_values({}, _data()) == []
    assert odd.odd_values(_data(), {}) == []


def test_permit_cost_outside_the_range_or_far_from_the_year_before():
    after = _data()
    after["permits"]["years"] += [{"year": 2025, "value_total": 160_000, "units_total": 10},
                                  {"year": 2026, "value_total": 7_350_000, "units_total": 10},
                                  {"year": 2027, "missing": True}]
    after["permits"]["compare"]["51079"]["years"].append({"year": 2025, "value_1": 0, "units_1": 0})
    low, jump = odd.odd_values(_data(), after)
    assert "Madison, all homes: $16,000 per new home in 2025" in low
    assert "$735,000 per new home in 2026, from $16,000 the year before" in jump


def test_home_value_jump_over_ten_percent():
    after = _data()
    after["market_county"]["series"]["51-113"]["points"].append(["2026-11", 460000])
    assert odd.odd_values(_data(), after) == ["Zillow home value, Madison County: +13.9% in one month, 2026-11 ($404,000 to $460,000)"]


def test_parcel_count_change_over_two_percent():
    after = _data()
    after["parcels"]["meta"]["rows"] = 9700
    assert odd.odd_values(_data(), after) == []
    after["parcels"]["meta"]["rows"] = 9000
    assert odd.odd_values(_data(), after) == ["Parcels: 9,000 in the county, -6.3% from 9,602 in the last snapshot"]


def test_a_figure_already_published_is_not_listed_again():
    before = _data()
    before["permits"]["years"][1]["value_total"] = 100
    assert odd.odd_values(_data(), before)
    assert odd.odd_values(before, copy.deepcopy(before)) == []


def test_the_published_data_reads_and_has_only_the_known_odd_years():
    found = odd.odd_values({}, odd.snapshot())
    assert found and all("Building permits" in f for f in found)
    assert any("Madison, all homes: $16,371 per new home in 2011" in f for f in found)


def test_the_refresh_summary_and_flag_file_carry_the_list(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(report_summary.c, "REPORTS", tmp_path)
    report = {"started": "x", "changed": [], "failed": [], "sources": {}, "odd": ["Parcels: 9,000"]}
    assert refresh.format_summary(report).endswith("Odd values, check before merging:\n\n- Parcels: 9,000")
    (tmp_path / "last-run.json").write_text(json.dumps(report))
    assert report_summary.main(["--odd"]) == 3
    (tmp_path / "last-run.json").write_text(json.dumps({**report, "odd": []}))
    assert report_summary.main(["--odd"]) == 0
    capsys.readouterr()
    assert report_summary.main([]) == 0
    assert "Odd values" not in capsys.readouterr().out
