"""Refresh behavior: idempotence, last-good retention on failure, stale status."""
import json
import shutil
from pathlib import Path

import pytest

from pipeline import common as c

ROOT = Path(__file__).resolve().parents[2]
REAL = sorted((c.RAW / "county_verified_sales").glob("*.pdf")) if (c.RAW / "county_verified_sales").exists() else []


@pytest.fixture
def sandbox(tmp_path, monkeypatch):
    """Point published/cache dirs at a temp copy so tests never touch the repo snapshot."""
    from pipeline import refresh
    pub = tmp_path / "published"
    pub.mkdir()
    cache = tmp_path / "cache"
    monkeypatch.setattr(c, "PUBLISHED", pub)
    # Built from the real files, not the temporary snapshots.
    monkeypatch.setattr(refresh.places, "update", lambda: {"status": "unchanged"})
    monkeypatch.setattr(refresh.drive_times, "update", lambda parcels_changed: {"status": "unchanged"})
    monkeypatch.setattr(c, "CACHE", cache)
    monkeypatch.setattr(c, "RAW", cache / "raw")
    monkeypatch.setattr(c, "STATE", cache / "state")
    monkeypatch.setattr(c, "REPORTS", cache / "reports")
    from pipeline.datasets import base
    monkeypatch.setattr(base, "PROVENANCE", pub / "provenance.json")
    monkeypatch.setenv("MVW_NOW", "2026-01-01T00:00:00Z")
    return tmp_path


def _seed_pdf(sandbox):
    d = c.RAW / "county_verified_sales"
    d.mkdir(parents=True)
    shutil.copy(REAL[-1], d / "seed.pdf")


@pytest.mark.skipif(not REAL, reason="county PDF not cached")
def test_second_identical_run_changes_nothing(sandbox, monkeypatch):
    from pipeline import refresh
    _seed_pdf(sandbox)
    assert refresh.run(["--only", "county_verified_sales", "--offline"]) == 0
    first = {p.name: p.read_bytes() for p in c.PUBLISHED.iterdir()}
    monkeypatch.setenv("MVW_NOW", "2026-02-01T00:00:00Z")
    assert refresh.run(["--only", "county_verified_sales", "--offline"]) == 0
    second = {p.name: p.read_bytes() for p in c.PUBLISHED.iterdir()}
    assert first == second
    report = json.loads((c.REPORTS / "last-run.json").read_text())
    assert report["sources"]["county_verified_sales"]["status"] == "unchanged"
    assert report["changed"] == []


@pytest.mark.skipif(not REAL, reason="county PDF not cached")
def test_failure_keeps_last_good_and_marks_stale(sandbox, monkeypatch):
    from pipeline import refresh
    _seed_pdf(sandbox)
    assert refresh.run(["--only", "county_verified_sales", "--offline"]) == 0
    good = (c.PUBLISHED / "sales.json").read_bytes()

    def boom(*a, **k):
        raise c.FetchError("simulated outage")
    monkeypatch.setattr(c, "fetch", boom)
    monkeypatch.setenv("MVW_NOW", "2026-03-01T00:00:00Z")
    assert refresh.run(["--only", "county_verified_sales"]) == 2
    assert (c.PUBLISHED / "sales.json").read_bytes() == good
    status = json.loads((c.STATE / "status.json").read_text())["county_verified_sales"]
    assert status["stale"] is True
    assert status["last_checked"] == "2026-03-01T00:00:00Z"
    assert status["last_success"] == "2026-01-01T00:00:00Z"


def test_bad_payload_rejected_without_publishing(sandbox, monkeypatch):
    from pipeline import refresh
    monkeypatch.setattr(c, "fetch", lambda *a, **k: b"<html>moved</html>")
    assert refresh.run(["--only", "county_verified_sales"]) == 2
    assert not (c.PUBLISHED / "sales.json").exists()


def test_overlapping_runs_blocked(sandbox):
    with c.run_lock():
        with pytest.raises(RuntimeError):
            with c.run_lock():
                pass


def test_every_enabled_source_has_one_runner():
    from pipeline.datasets import REGISTRY
    sources = c.load_config()["sources"]
    enabled = {k for k, v in sources.items() if v.get("enabled", True) is not False and v.get("poll_every") != "manual"}
    assert set(REGISTRY) <= set(sources), "registry names a source missing from pipeline/sources.yaml"
    assert enabled == set(REGISTRY), "an enabled source in pipeline/sources.yaml has no runner"



def test_listing_check_flags_stale_listings(monkeypatch):
    """scripts/listing_check.py: ok within 30 days of `checked`, exit 3 and a review note after."""
    import runpy
    monkeypatch.chdir(ROOT)
    main = runpy.run_path(str(ROOT / "scripts" / "listing_check.py"))["main"]
    assert main(["2099-01-01"]) == 3
    assert "Zillow page" in (ROOT / ".cache" / "reports" / "listing-check.md").read_text()
    import yaml
    checked = yaml.safe_load((ROOT / "src/content/build.yaml").read_text())["checked"]
    assert main([str(checked)]) == 0



def test_listing_check_flags_stale_land_for_sale(monkeypatch):
    """scripts/listing_check.py --land: ok within 30 days of the land list's `checked`, exit 3 and steps after."""
    import runpy
    monkeypatch.chdir(ROOT)
    main = runpy.run_path(str(ROOT / "scripts" / "listing_check.py"))["main"]
    assert main(["--land", "2099-01-01"]) == 3
    text = (ROOT / ".cache" / "reports" / "land-for-sale.md").read_text()
    assert "3 to 20 acres toward the Blue Ridge" in text and "Set `checked` to today" in text
    import yaml
    checked = yaml.safe_load((ROOT / "src/content/land-for-sale.yaml").read_text())["checked"]
    assert main(["--land", str(checked)]) == 0

def test_checked_dates_lists_stale_facts(monkeypatch):
    """scripts/checked_dates.py: nothing today, every dated fact once they are all old, listings sooner."""
    import runpy
    monkeypatch.chdir(ROOT)
    main = runpy.run_path(str(ROOT / "scripts" / "checked_dates.py"))["main"]
    report = ROOT / ".cache" / "reports" / "checked-dates.md"
    import yaml
    checked = yaml.safe_load((ROOT / "src/content/build.yaml").read_text())["checked"]
    assert main([str(checked)]) == 0 and not report.exists()
    later = (checked + __import__("datetime").timedelta(days=46)).isoformat()
    assert main([later]) == 0
    text = report.read_text()
    assert "`src/content/build.yaml`: `checked`" in text and "allows.yaml" not in text
    assert main(["2099-01-01"]) == 0 and "last_checked" in report.read_text()
    report.unlink()


def test_full_refresh_rewrites_only_readme_date(sandbox, monkeypatch):
    from pipeline import refresh

    monkeypatch.setattr(c, "ROOT", sandbox)
    monkeypatch.setattr(c, "load_config", lambda: {"sources": {}, "county": {}})
    monkeypatch.setattr(refresh.areas, "tag", lambda: {"status": "unchanged"})
    readme = sandbox / "README.md"
    original = (
        b"# Guide\r\n\r\n<!-- data-refresh:start -->\r\n"
        b"Data last refreshed: December 2025\r\n<!-- data-refresh:end -->\r\n"
        b"\r\nOther date: December 2025\r\n"
    )
    readme.write_bytes(original)

    assert refresh.run([]) == 0
    expected = original.replace(b"Data last refreshed: December 2025", b"Data last refreshed: January 2026")
    assert readme.read_bytes() == expected

    monkeypatch.setenv("MVW_NOW", "2026-02-01T00:00:00Z")
    assert refresh.run(["--offline"]) == 0
    assert readme.read_bytes() == expected
