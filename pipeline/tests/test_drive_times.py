"""Estimated drive times (pipeline/drive_times.py): graph, shortest path, bands and the published snapshot."""
import pytest

from pipeline import common as c
from pipeline import drive_times as D


def test_minute_bands():
    assert [D.minute_band(m) for m in (0, 9.9, 10, 14.9, 15, 19.9, 20, 45)] == ["0-10", "0-10", "10-15", "10-15", "15-20", "15-20", "20+", "20+"]


def test_shortest_time_prefers_the_faster_road():
    # Two routes from A (0,0) to B (0.1,0): a slow direct road and a faster detour.
    slow = ([(0.0, 0.0), (0.1, 0.0)], 10)
    fast = ([(0.0, 0.0), (0.05, 0.02), (0.1, 0.0)], 60)
    g = D.build_graph([slow, fast])
    best = D.dijkstra(g, (0.0, 0.0))
    t, mi = best[(0.1, 0.0)]
    direct_minutes = 0.1 * 54.6 / 10 * 60
    assert t < direct_minutes / 2
    assert mi > 0.1 * 54.6  # the detour is longer in miles


def test_router_snaps_to_the_nearest_road_point():
    g = D.build_graph([([(0.0, 0.0), (0.1, 0.0)], 30)])
    r = D.Router(g, (0.0, 0.001))
    assert r.route(0.1, 0.002)["mi"] == pytest.approx(6.9, abs=0.2)


def test_summary_totals_by_area_and_band():
    parcels = {"1": {"a": 10.0}, "2": {"a": 5.0}, "3": {"a": 1.0}}
    tags = {"1": {"ar": "west"}, "2": {"ar": "west"}, "3": {"ar": "town"}}
    times = {"1": {"min": 5}, "2": {"min": 16}, "3": {"min": 1}}
    s = D.summarize(parcels, tags, times)
    assert s["west"]["0-10"] == {"parcels": 1, "acres": 10}
    assert s["west"]["15-20"] == {"parcels": 1, "acres": 5}
    assert s["town"]["0-10"]["parcels"] == 1


def test_published_snapshot_is_consistent():
    snap = c.read_json(c.PUBLISHED / "drive.json")
    if not snap:
        pytest.skip("drive.json not built")
    parcels = c.read_json(c.PUBLISHED / "parcels.json")["parcels"]
    assert snap["meta"]["rows"] + snap["meta"]["parcels_without_route"] == len(parcels)
    assert snap["meta"]["rows"] > 0.9 * len(parcels)
    assert snap["communities"]["Madison"]["min"] < 2


def test_update_rebuilds_only_when_the_parcel_layer_changed(monkeypatch):
    monkeypatch.setattr(c, "fetch", lambda url: b"roads")
    monkeypatch.setattr(D, "publish", lambda path: ({"meta": {"rows": 7}}, True))
    assert D.update(False)["status"] == "unchanged"
    assert D.update(True) == {"status": "updated", "rows": 7}
