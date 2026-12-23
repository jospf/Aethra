"""Async TTL cache with per-key singleflight locking and disk persistence."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import tempfile
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)


@dataclass
class CacheEntry:
    value: Any
    expires_at: float
    updated_at: float
    status: str = "fresh"  # "fresh" | "stale" | "disk"
    last_error: str | None = None


class TTLCache:
    """In-memory async TTL cache with optional JSON/text disk backup and singleflight."""

    def __init__(self, cache_dir: Path | None = None) -> None:
        self.cache_dir = cache_dir
        self._entries: dict[str, CacheEntry] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    def _get_lock(self, key: str) -> asyncio.Lock:
        lock = self._locks.get(key)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[key] = lock
        return lock

    def _disk_path(self, disk_filename: str | None) -> Path | None:
        if not self.cache_dir or not disk_filename:
            return None
        return self.cache_dir / disk_filename

    def _read_disk(self, path: Path, as_json: bool) -> tuple[Any, float] | None:
        if not path.exists():
            return None
        try:
            raw = path.read_text(encoding="utf-8")
            value = json.loads(raw) if as_json else raw
            mtime = path.stat().st_mtime
            return value, mtime
        except Exception as exc:  # pragma: no cover - defensive disk read
            logger.warning("Failed to read disk cache %s: %s", path, exc)
            return None

    def _write_disk(self, path: Path, value: Any, as_json: bool) -> None:
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            serialized = json.dumps(value) if as_json else str(value)
            fd, tmp_name = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as tmp_file:
                    tmp_file.write(serialized)
                os.replace(tmp_name, path)
            except Exception:
                try:
                    os.unlink(tmp_name)
                except OSError:
                    pass
                raise
        except Exception as exc:  # pragma: no cover - defensive disk write
            logger.warning("Failed to write disk cache %s: %s", path, exc)

    def get_cached(self, key: str) -> Any | None:
        entry = self._entries.get(key)
        return entry.value if entry is not None else None

    async def get_or_fetch(
        self,
        key: str,
        ttl_seconds: float,
        fetcher: Callable[[], Awaitable[Any]],
        *,
        stale_if_error: bool = True,
        disk_filename: str | None = None,
        disk_format: str = "json",
    ) -> Any:
        now = time.time()
        entry = self._entries.get(key)
        if entry is not None and now < entry.expires_at:
            return entry.value

        lock = self._get_lock(key)
        async with lock:
            # Re-check after acquiring lock (singleflight deduplication).
            now = time.time()
            entry = self._entries.get(key)
            if entry is not None and now < entry.expires_at:
                return entry.value

            disk_path = self._disk_path(disk_filename)
            as_json = disk_format == "json"
            disk_candidate: tuple[Any, float] | None = None

            if entry is None and disk_path is not None:
                disk_candidate = self._read_disk(disk_path, as_json)
                if disk_candidate is not None:
                    disk_val, disk_mtime = disk_candidate
                    if (now - disk_mtime) < ttl_seconds:
                        self._entries[key] = CacheEntry(
                            value=disk_val,
                            expires_at=disk_mtime + ttl_seconds,
                            updated_at=disk_mtime,
                            status="fresh",
                            last_error=None,
                        )
                        return disk_val

            try:
                value = await fetcher()
            except Exception as exc:
                err_msg = str(exc) or exc.__class__.__name__
                logger.warning("Cache fetch failed for '%s': %s", key, err_msg)
                if stale_if_error:
                    if entry is not None:
                        entry.status = "stale"
                        entry.last_error = err_msg
                        return entry.value
                    if disk_candidate is not None:
                        disk_val, disk_mtime = disk_candidate
                        self._entries[key] = CacheEntry(
                            value=disk_val,
                            expires_at=now + min(ttl_seconds, 60.0),
                            updated_at=disk_mtime,
                            status="stale",
                            last_error=err_msg,
                        )
                        return disk_val
                raise

            updated_at = time.time()
            self._entries[key] = CacheEntry(
                value=value,
                expires_at=updated_at + ttl_seconds,
                updated_at=updated_at,
                status="fresh",
                last_error=None,
            )
            if disk_path is not None:
                self._write_disk(disk_path, value, as_json)
            return value

    def get_stats(self) -> dict[str, dict[str, Any]]:
        now = time.time()
        stats: dict[str, dict[str, Any]] = {}
        for key, entry in self._entries.items():
            stats[key] = {
                "status": entry.status,
                "updated_at": datetime.fromtimestamp(entry.updated_at, tz=UTC).isoformat(),
                "age_seconds": round(max(0.0, now - entry.updated_at), 1),
                "ttl_remaining_seconds": round(max(0.0, entry.expires_at - now), 1),
                "last_error": entry.last_error,
            }
        return stats
