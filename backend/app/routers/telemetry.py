"""Earth, space weather, traffic, and SSE telemetry stream routes."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response, StreamingResponse

from app.config import DATA_DIR
from app.schemas import GeoJSONFeatureCollection, SpaceWeatherResponse, WeatherRadarResponse
from app.services import earth_feeds, flights, maritime

router = APIRouter(prefix="/api", tags=["telemetry"])


@router.get("/space-weather", response_model=SpaceWeatherResponse)
async def get_space_weather(request: Request) -> dict[str, Any]:
    return await earth_feeds.get_space_weather(request.app.state.http, request.app.state.cache)


@router.get("/space-weather/solar-disk")
async def get_solar_disk(
    request: Request,
    channel: str = Query(default="193", pattern="^(193|304)$"),
) -> Response:
    try:
        content, media_type = await earth_feeds.get_solar_disk_image(
            request.app.state.http,
            request.app.state.cache,
            channel=channel,
        )
        return Response(
            content=content,
            media_type=media_type,
            headers={"Cache-Control": "public, max-age=300"},
        )
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/wildfires", response_model=GeoJSONFeatureCollection)
async def get_wildfires(request: Request) -> dict[str, Any]:
    try:
        return await earth_feeds.get_wildfires(request.app.state.http, request.app.state.cache)
    except Exception:
        return {"type": "FeatureCollection", "features": [], "metadata": {}}


@router.get("/aurora", response_model=GeoJSONFeatureCollection)
async def get_aurora(request: Request) -> dict[str, Any]:
    try:
        return await earth_feeds.get_aurora(request.app.state.http, request.app.state.cache)
    except Exception:
        return {"type": "FeatureCollection", "features": []}


@router.get("/earthquakes", response_model=GeoJSONFeatureCollection)
async def get_earthquakes(request: Request) -> dict[str, Any]:
    try:
        return await earth_feeds.get_earthquakes(request.app.state.http, request.app.state.cache)
    except Exception:
        return {"type": "FeatureCollection", "features": []}


@router.get("/volcanoes", response_model=GeoJSONFeatureCollection)
async def get_volcanoes(request: Request) -> dict[str, Any]:
    try:
        return await earth_feeds.get_volcanoes(
            request.app.state.http,
            request.app.state.cache,
            DATA_DIR,
        )
    except Exception:
        return {"type": "FeatureCollection", "features": []}


@router.get("/weather/radar", response_model=WeatherRadarResponse)
async def get_weather_radar(request: Request) -> dict[str, Any]:
    try:
        return await earth_feeds.get_weather_radar(request.app.state.http, request.app.state.cache)
    except Exception:
        return {
            "host": "https://tilecache.rainviewer.com",
            "radarPath": None,
            "infraredPath": None,
            "pastFrames": [],
            "nowcastFrames": [],
            "generated": None,
        }


@router.get("/flights", response_model=GeoJSONFeatureCollection)
async def get_flights(
    request: Request,
    lamin: float | None = Query(default=None, ge=-90, le=90),
    lomin: float | None = Query(default=None, ge=-180, le=180),
    lamax: float | None = Query(default=None, ge=-90, le=90),
    lomax: float | None = Query(default=None, ge=-180, le=180),
) -> dict[str, Any]:
    bbox = None
    if None not in (lamin, lomin, lamax, lomax):
        bbox = (lamin, lomin, lamax, lomax)
    try:
        return await flights.get_flights(
            request.app.state.http,
            request.app.state.cache,
            bbox=bbox,
        )
    except Exception:
        return {"type": "FeatureCollection", "features": [], "metadata": {}}


@router.get("/ships", response_model=GeoJSONFeatureCollection)
async def get_ships(request: Request) -> dict[str, Any]:
    return await maritime.get_combined_ships(
        request.app.state.http,
        request.app.state.cache,
        request.app.state.ais,
    )


@router.get("/stream")
async def telemetry_stream(request: Request) -> StreamingResponse:
    """Server-Sent Events stream emitting combined telemetry snapshots every 10s."""

    async def event_generator() -> AsyncIterator[str]:
        while True:
            if await request.is_disconnected():
                break

            iss_payload: dict[str, Any] | None = None
            try:
                iss_payload = await request.app.state.tle.get_iss_position()
            except Exception:
                iss_payload = None

            space_weather = await earth_feeds.get_space_weather(
                request.app.state.http,
                request.app.state.cache,
            )
            ais_status = request.app.state.ais.get_status()

            snapshot = {
                "timestamp": datetime.now(UTC).isoformat(),
                "iss": iss_payload,
                "space_weather": space_weather,
                "ais": ais_status,
            }
            yield f"event: telemetry\ndata: {json.dumps(snapshot)}\n\n"

            for _ in range(10):
                if await request.is_disconnected():
                    return
                await asyncio.sleep(1)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
