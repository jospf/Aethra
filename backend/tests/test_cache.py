"""Unit tests for async singleflight TTLCache."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from app.cache import TTLCache


@pytest.mark.asyncio
async def test_ttl_cache_singleflight_and_hit(tmp_path: Path) -> None:
    cache = TTLCache(cache_dir=tmp_path)
    calls = 0

    async def fetcher() -> dict[str, int]:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.05)
        return {"count": calls}

    results = await asyncio.gather(
        *[
            cache.get_or_fetch("demo", 60, fetcher, disk_filename="demo.json")
            for _ in range(5)
        ]
    )
    assert calls == 1
    assert all(r == {"count": 1} for r in results)

    # Subsequent hit uses memory cache
    again = await cache.get_or_fetch("demo", 60, fetcher, disk_filename="demo.json")
    assert calls == 1
    assert again == {"count": 1}

    # Disk cache written and reused by a cold instance
    cold_cache = TTLCache(cache_dir=tmp_path)
    from_disk = await cold_cache.get_or_fetch("demo", 60, fetcher, disk_filename="demo.json")
    assert calls == 1
    assert from_disk == {"count": 1}


@pytest.mark.asyncio
async def test_ttl_cache_stale_if_error(tmp_path: Path) -> None:
    cache = TTLCache(cache_dir=tmp_path)

    async def ok_fetcher() -> dict[str, str]:
        return {"value": "initial"}

    async def failing_fetcher() -> dict[str, str]:
        raise RuntimeError("upstream down")

    first = await cache.get_or_fetch("feed", 0.01, ok_fetcher, disk_filename="feed.json")
    assert first == {"value": "initial"}

    await asyncio.sleep(0.02)

    fallback = await cache.get_or_fetch(
        "feed",
        0.01,
        failing_fetcher,
        stale_if_error=True,
        disk_filename="feed.json",
    )
    assert fallback == {"value": "initial"}

    stats = cache.get_stats()
    assert stats["feed"]["status"] == "stale"
    assert "upstream down" in (stats["feed"]["last_error"] or "")
