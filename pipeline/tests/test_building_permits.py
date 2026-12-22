import datetime

from pipeline.datasets import permits
from pipeline.parsers import building_permits as bp


def test_county_units():
    text = ("h1\nh2\n \n"
            "2024,51,113,3,5,Madison County                ,67,67,22337367,0,0,0,0,0,0,0,0,0,60,60,1,0,0,0,0,0,0,0,0,0\n")
    r = bp.county_units(text, "51", "113")
    assert r["units_total"] == 67 and r["units_reported"] == 60 and r["imputed"] is True
    assert bp.county_units(text, "51", "001") is None


def test_single_family_neighbors_and_state():
    text = ("h1\nh2\n \n"
            "2024,51,113,3,5,Madison County ,67,67,22337367,0,0,0,0,0,0,0,0,0,60,60,1,0,0,0,0,0,0,0,0,0\n"
            "2024,51,079,3,5,Greene County ,100,100,30000000,2,4,500000,0,0,0,0,0,0,100,100,30000000,0,0,0,0,0,0,0,0,0\n"
            "2024,24,001,3,5,Allegany County ,9,9,900,0,0,0,0,0,0,0,0,0,9,9,900,0,0,0,0,0,0,0,0,0\n")
    r = bp.single_family(text, "51", ["079", "157"])
    assert r["079"] == {"units_1": 100, "value_1": 30000000, "reported_1": 100}
    assert "157" not in r and "113" not in r
    assert r["state"] == {"units_1": 167, "value_1": 52337367, "reported_1": 160}
    assert bp.single_family(text, "42", ["079"]) == {}


def _ytd(month: str, madison: int, orange: int, orange_reported: int) -> str:
    row = "{m},51,{c},3,5,X County ,{n},{n},9,0,0,0,0,0,0,0,0,0,{r},{r},9,0,0,0,0,0,0,0,0,0\n"
    return "h1\nh2\n \n" + row.format(m=month, c="113", n=madison, r=madison) + row.format(m=month, c="137", n=orange, r=orange_reported)


def test_year_to_date_sets_the_same_months_side_by_side():
    got = permits.ytd_counties(_ytd("202610", 44, 197, 150), _ytd("202510", 45, 302, 302), "51", ["113", "137", "157"])
    assert got == {"51113": {"units_1": 44, "reported_1": 44, "before_1": 45, "before_reported_1": 45},
                   "51137": {"units_1": 197, "reported_1": 150, "before_1": 302, "before_reported_1": 302}}


def test_latest_year_to_date_file(monkeypatch):
    url = "co{yy}{mm}y.txt"
    posted = {"co2610y.txt": b"Survey,oct", "co2611y.txt": b"<html>Request Rejected</html>", "co2612y.txt": b"Survey,dec"}
    monkeypatch.setattr(permits.c, "head", lambda u: {"etag": "x"} if u in posted else None)
    monkeypatch.setattr(permits.c, "fetch", lambda u, **_: posted[u])
    # November answers with an error page, so October is the newest real file.
    assert permits.latest_ytd(url, 2026, datetime.date(2026, 11, 30)) == (10, b"Survey,oct")
    # In spring the finished year stays "so far" until its annual file is out.
    assert permits.latest_ytd(url, 2026, datetime.date(2027, 2, 1)) == (12, b"Survey,dec")
    assert permits.latest_ytd(url, 2027, datetime.date(2027, 1, 5)) is None
