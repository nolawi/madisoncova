import copy

import pytest

from pipeline import places as P

COMM = {"Madison": {"name": "Madison", "lat": 38.38041, "lon": -78.2575}}
BASE = {
    "id": "mcva-test-house", "name": "Test House", "type": "historic-home", "access": "public", "status": "verified",
    "summary": "A house.", "location": {"lat": 38.4, "lon": -78.25, "precision": "exact", "source": "GNIS"},
    "sources": [{"title": "t", "url": "https://example.org", "accessed": "2026-11-29", "reuse": "facts"}],
}


def rec(**kw):
    r = copy.deepcopy(BASE)
    r.update(kw)
    return r


def test_published_places_are_current_and_valid():
    assert P.main(["--check"]) == 0


def test_ids_are_unique_and_stable_format():
    data = P.build()
    ids = [p["id"] for p in data["places"]]
    assert len(ids) == len(set(ids))
    assert all(P.ID_RE.match(i) for i in ids)


def test_private_places_never_exact():
    with pytest.raises(P.PlaceError):
        P.validate_place(rec(access="private"), COMM, "t")


def test_private_approximate_is_rounded():
    r = rec(access="private", location={"lat": 38.41234, "lon": -78.25678, "precision": "approximate", "source": "x"})
    out = P.validate_place(r, COMM, "t")
    assert out["location"]["lat"] == 38.41 and out["location"]["lon"] == -78.26


def test_archaeological_sites_are_withheld():
    with pytest.raises(P.PlaceError):
        P.validate_place(rec(type="archaeological"), COMM, "t")
    out = P.validate_place(rec(type="archaeological", access="restricted", location={"precision": "withheld"}), COMM, "t")
    assert "lat" not in out["location"]


def test_community_precision_uses_gnis_point():
    out = P.validate_place(rec(location={"precision": "community", "community": "Madison"}), COMM, "t")
    assert out["location"]["lat"] == 38.38041
    with pytest.raises(P.PlaceError):
        P.validate_place(rec(location={"precision": "community", "community": "Nowhere"}), COMM, "t")


def test_points_outside_county_rejected():
    with pytest.raises(P.PlaceError):
        P.validate_place(rec(location={"lat": 38.31, "lon": -77.87, "precision": "exact", "source": "x"}), COMM, "t")


def test_development_needs_status_and_check_date():
    d = rec(type="development", development={"status": "approved", "last_checked": "2026-11-29", "timeline": [{"date": "2026-01-13", "event": "Board approved"}]})
    assert P.validate_place(d, COMM, "t")["development"]["status"] == "approved"
    with pytest.raises(P.PlaceError):
        P.validate_place(rec(type="development", development={"status": "maybe", "last_checked": "2026-11-29"}), COMM, "t")
