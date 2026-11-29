"""Adapter registry and shared publish logic.

Every adapter: (Context) -> {"status": "updated"|"unchanged"|"failed", rows, data_through, changes}
Adapters never touch the renderer; they only write data/published/<dataset>.json.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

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


ADAPTERS: dict[str, Callable[[Context], dict[str, Any]]] = {}


def adapter(source_id: str):
    def deco(fn):
        ADAPTERS[source_id] = fn
        return fn
    return deco


# Import adapter runners so they register themselves.
from . import runners  # noqa: E402,F401
