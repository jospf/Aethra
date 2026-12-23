"""Celestial ephemeris and satellite TLE/propagation routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Request

from app.schemas import GeoJSONFeatureCollection, ISSPositionResponse, MoonResponse, TLEResponse

router = APIRouter(prefix="/api", tags=["celestial"])


@router.get("/moon", response_model=MoonResponse)
def get_moon_data(request: Request) -> dict[str, Any]:
    return request.app.state.ephemeris.get_moon_telemetry()


@router.get("/iss", response_model=ISSPositionResponse)
async def get_iss_position(request: Request) -> dict[str, Any]:
    try:
        return await request.app.state.tle.get_iss_position()
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/iss/track")
async def get_iss_track(request: Request) -> dict[str, Any]:
    try:
        return await request.app.state.tle.get_iss_track()
    except Exception as exc:
        return {
            "type": "Feature",
            "geometry": {"type": "MultiLineString", "coordinates": []},
            "properties": {"name": "ISS Orbit Track", "error": str(exc)},
        }


@router.get("/satellites/{group}", response_model=GeoJSONFeatureCollection)
async def get_satellites(group: str, request: Request) -> dict[str, Any]:
    try:
        return await request.app.state.tle.get_satellite_group(group)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception:
        return {"type": "FeatureCollection", "features": []}


@router.get("/tle/{group}", response_model=TLEResponse)
async def get_raw_tle(group: str, request: Request) -> dict[str, Any]:
    try:
        return await request.app.state.tle.get_raw_tle(group)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
