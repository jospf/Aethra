"""Health and system/feed freshness endpoints."""

from __future__ import annotations

import time

from fastapi import APIRouter, Request

from app.config import APP_VERSION
from app.schemas import HealthResponse, SystemStatusResponse

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    return HealthResponse(status="healthy")


@router.get("/status", response_model=SystemStatusResponse)
def system_status(request: Request) -> SystemStatusResponse:
    feeds = request.app.state.cache.get_stats()
    ais_status = request.app.state.ais.get_status()
    started_at = request.app.state.started_at
    uptime_seconds = round(max(0.0, time.monotonic() - started_at), 1)

    has_stale = any(info["status"] != "fresh" for info in feeds.values())
    overall_status = "degraded" if has_stale else "online"

    return SystemStatusResponse(
        status=overall_status,
        version=APP_VERSION,
        uptime_seconds=uptime_seconds,
        ais=ais_status,
        feeds=feeds,
    )
