"""Shared pieces for dataset runners: the run context, publishing with provenance, and fetch helpers.

A runner never touches the site; it only writes data/published/<dataset>.json (and .geojson).
"""
from __future__ import annotations

import json
import urllib.parse
from dataclasses import dataclass
from typing import Any

from .. import common as c


@dataclass
class Context:
    source_id: str
    cfg: dict[str, Any]
    county: dict[str, Any]
    offline: bool = False
    manual_path: str | None = None

    def get(self, url: str, suffix: str, **kw) -> bytes:
        """Fetch (or reuse the newest cached raw copy when offline)."""
        if self.offline:
            d = c.RAW / self.source_id
            files = sorted(d.glob(f"*{suffix}"), key=lambda p: p.stat().st_mtime) if d.exists() else []
            if not files:
                raise c.FetchError(f"offline and no cached copy for {self.source_id}")
            return files[-1].read_bytes()
        data = c.fetch(url, **kw)
        c.cache_raw(self.source_id, data, suffix)
        return data


PROVENANCE = c.PUBLISHED / "provenance.json"


def publish(dataset: str, payload: dict[str, Any], *, source_ids: list[str],
            source_digest: str) -> tuple[bool, dict[str, Any] | None]:
    """Write data/published/<dataset>.json if the content (ignoring imported_at) changed.

    Returns (changed, previous_meta)."""
    path = c.PUBLISHED / f"{dataset}.json"
    prev = c.read_json(path)
    prev_meta = (prev or {}).get("meta", {})
    new_meta = dict(payload.get("meta", {}))
    new_meta["source_sha256"] = source_digest
    new_meta["imported_at"] = prev_meta.get("imported_at")
    candidate = {**payload, "meta": new_meta}
    if prev is not None and c.stable_dumps(candidate) == c.stable_dumps(prev):
        return False, prev_meta
    new_meta["imported_at"] = c.now_iso()
    candidate["meta"] = new_meta
    c.write_if_changed(path, candidate)
    log = c.read_json(PROVENANCE, {"versions": []})
    log["versions"].append({
        "dataset": dataset, "sources": source_ids, "source_sha256": source_digest,
        "imported_at": new_meta["imported_at"], "data_through": new_meta.get("data_through"),
        "rows": new_meta.get("rows"),
    })
    c.write_if_changed(PROVENANCE, log)
    return True, prev_meta


def unchanged_digest(dataset: str, digest: str, parser_version: str) -> dict[str, Any] | None:
    """If the published snapshot came from this exact source payload and parser, skip work."""
    prev = c.read_json(c.PUBLISHED / f"{dataset}.json")
    if prev and prev.get("meta", {}).get("source_sha256") == digest \
            and prev["meta"].get("parser_version") == parser_version:
        return prev["meta"]
    return None


def version_key(parts: list[Any]) -> str:
    """Digest of provider metadata (URLs, ETags, sizes) used to skip unchanged downloads."""
    return c.sha256_bytes(json.dumps(parts, sort_keys=True).encode())


def unchanged(prev_meta: dict[str, Any]) -> dict[str, Any]:
    """Result for a source whose published snapshot already matches."""
    return {"status": "unchanged", "rows": prev_meta["rows"], "data_through": prev_meta["data_through"]}


def write_geojson(name: str, geo: dict[str, Any]) -> bool:
    """Write data/published/<name>.geojson when it changed; True if written."""
    path = c.PUBLISHED / f"{name}.geojson"
    text = json.dumps(geo, separators=(",", ":"), sort_keys=True) + "\n"
    if path.exists() and path.read_text() == text:
        return False
    path.write_text(text)
    return True


def arcgis_pages(base: str, params: dict[str, str], page: int = 2000) -> bytes:
    """Fetch every page of an ArcGIS query as one GeoJSON payload (bytes, deterministic)."""
    feats: list[Any] = []
    offset = 0
    while True:
        q = {**params, "resultOffset": str(offset), "resultRecordCount": str(page), "f": "geojson"}
        raw = c.fetch(f"{base}/query?{urllib.parse.urlencode(q)}", timeout=120)
        d = json.loads(raw)
        if "error" in d:
            raise c.FetchError(f"ArcGIS error: {d['error']}")
        got = d.get("features", [])
        feats.extend(got)
        if not got or not (d.get("exceededTransferLimit") or d.get("properties", {}).get("exceededTransferLimit")):
            break
        offset += len(got)
        if offset > 100_000:
            raise c.FetchError("runaway paging")
    feats.sort(key=lambda f: json.dumps(f.get("properties"), sort_keys=True))
    return json.dumps({"type": "FeatureCollection", "features": feats}, sort_keys=True).encode()


def cached_or_fetch(ctx: Context, suffix: str, fetcher) -> bytes:
    """Fetch and cache the raw payload, or reuse the newest cached copy when offline."""
    if ctx.offline:
        return ctx.get("", suffix)
    data = fetcher()
    c.cache_raw(ctx.source_id, data, suffix)
    return data
