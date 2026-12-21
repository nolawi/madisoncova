"""Shared helpers for deterministic refresh: config, HTTP with bounded retries,
digests, stable JSON writes, run lock and per-source state."""
from __future__ import annotations

import contextlib
import datetime as dt
import hashlib
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import yaml

ROOT = Path(__file__).resolve().parent.parent
PUBLISHED = ROOT / "data" / "published"
MANUAL = ROOT / "data" / "manual"
CACHE = Path(os.environ.get("MVW_CACHE", ROOT / ".cache"))
RAW = CACHE / "raw"            # restricted: raw source copies, never committed or published
STATE = CACHE / "state"        # last checked / last success per source (CI cache + artifact)
REPORTS = CACHE / "reports"

USER_AGENT = "MadisonVAWatch-refresh/1.0 (+data pipeline)"


def load_config() -> dict[str, Any]:
    with open(ROOT / "pipeline" / "sources.yaml", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def region_counties(cfg: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Every county in sources.yaml `region`, keyed by 5-digit FIPS, each with its `fips` filled in."""
    return {fips: {**county, "fips": fips} for fips, county in cfg["region"]["counties"].items()}


def focus_zips(cfg: dict[str, Any]) -> list[str]:
    """Every focus ZIP in the region, home county first (#236): 22727, then 22740 (Sperryville)."""
    home = cfg["region"]["home"]
    counties = region_counties(cfg)
    return [z for f in [home, *sorted(f for f in counties if f != home)] for z in counties[f]["zips"]]


def home_county(cfg: dict[str, Any]) -> dict[str, Any]:
    """The county the site is about (sources.yaml `region.home`): name, fips, state_fips, county_fips, zips, town."""
    return region_counties(cfg)[cfg["region"]["home"]]


def now_iso() -> str:
    override = os.environ.get("MVW_NOW")  # tests pin time
    if override:
        return override
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class FetchError(RuntimeError):
    pass


def fetch(url: str, *, timeout: float = 60, retries: int = 3, backoff: float = 2.0,
          max_bytes: int = 300 * 1024 * 1024, method: str = "GET", data: bytes | None = None,
          headers: dict[str, str] | None = None) -> bytes:
    """GET (or POST with `data`) with timeout and bounded exponential-backoff retries."""
    last: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, data=data, method=method, headers={"User-Agent": USER_AGENT, **(headers or {})})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                final = resp.geturl()
                if "missing_key" in final:
                    raise FetchError(f"{url} requires an API key (redirected to {final})")
                data = resp.read(max_bytes + 1)
                if len(data) > max_bytes:
                    raise FetchError(f"{url} exceeded {max_bytes} bytes")
                return data
        except FetchError:
            raise
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as exc:
            last = exc
            if isinstance(exc, urllib.error.HTTPError) and exc.code in (401, 403, 404):
                break
            time.sleep(backoff ** attempt)
    raise FetchError(f"fetch failed for {url}: {last}")


def fetch_json(url: str, **kw) -> Any:
    return json.loads(fetch(url, **kw).decode("utf-8"))


def cache_raw(source_id: str, data: bytes, suffix: str) -> Path:
    """Store a raw copy by digest (idempotent)."""
    d = RAW / source_id
    d.mkdir(parents=True, exist_ok=True)
    path = d / f"{sha256_bytes(data)[:16]}{suffix}"
    if not path.exists():
        path.write_bytes(data)
    return path


def stable_dumps(obj: Any) -> str:
    return json.dumps(obj, indent=1, sort_keys=True, ensure_ascii=False) + "\n"


def write_if_changed(path: Path, obj: Any) -> bool:
    """Atomically write JSON only when the content differs. Returns True if written."""
    text = stable_dumps(obj)
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)
    return True


def read_json(path: Path, default: Any = None) -> Any:
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


@contextlib.contextmanager
def run_lock(name: str = "refresh"):
    """Prevent overlapping publishes on one machine/runner workspace."""
    CACHE.mkdir(parents=True, exist_ok=True)
    lock = CACHE / f"{name}.lock"
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except FileExistsError:
        age = time.time() - lock.stat().st_mtime
        if age < 3 * 3600:
            raise RuntimeError(f"another refresh holds {lock} (age {int(age)}s)")
        lock.unlink()  # stale lock from a crashed run
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    try:
        os.write(fd, str(os.getpid()).encode())
        os.close(fd)
        yield
    finally:
        with contextlib.suppress(FileNotFoundError):
            lock.unlink()


def head(url: str, *, timeout: float = 30) -> dict[str, str] | None:
    """HEAD request -> {etag,last_modified,length}; None if missing (404). Cheap change check."""
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": USER_AGENT})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                h = resp.headers
                return {"etag": h.get("ETag", ""), "last_modified": h.get("Last-Modified", ""),
                        "length": h.get("Content-Length", "")}
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return None
            if exc.code in (401, 403):
                raise FetchError(f"{url}: HTTP {exc.code}")
        except (urllib.error.URLError, TimeoutError, OSError):
            pass
        time.sleep(2 ** attempt)
    raise FetchError(f"HEAD failed for {url}")
