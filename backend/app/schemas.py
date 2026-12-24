"""Pydantic v2 schemas for Aethra backend API responses."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str = "healthy"


class FeedStatus(BaseModel):
    status: str
    updated_at: str
    age_seconds: float
    ttl_remaining_seconds: float
    last_error: str | None = None


class AISStatus(BaseModel):
    enabled: bool
    connected: bool
    active: bool
    tracked_ships: int


class SystemStatusResponse(BaseModel):
    status: str  # "online" | "degraded"
    version: str
    uptime_seconds: float
    ais: AISStatus
    feeds: dict[str, FeedStatus] = Field(default_factory=dict)


class MoonResponse(BaseModel):
    latitude: float
    longitude: float
    phase_name: str
    illumination: float
    phase_angle: float
    timestamp: str


class ISSPositionResponse(BaseModel):
    latitude: float
    longitude: float
    altitude_km: float
    altitude: float
    velocity_kms: float
    timestamp: str
    tle_source: str | None = None


class SpaceWeatherResponse(BaseModel):
    kp_index: float
    solar_wind_speed: float | None = None
    bt: float | None = None
    bz_gsm: float | None = None
    solar_flare_class: str | None = None
    xray_flux: float | None = None
    geomagnetic_storm_level: str
    is_simulated: bool = False
    updated_at: str
    sources: dict[str, bool] = Field(default_factory=dict)
    kp_history: list[dict[str, Any]] = Field(default_factory=list)
    xray_history: list[dict[str, Any]] = Field(default_factory=list)
    solar_disk_urls: dict[str, str] = Field(default_factory=dict)


class RadarFrame(BaseModel):
    time: int
    path: str


class WeatherRadarResponse(BaseModel):
    host: str
    radarPath: str | None = None
    infraredPath: str | None = None
    pastFrames: list[RadarFrame] = Field(default_factory=list)
    nowcastFrames: list[RadarFrame] = Field(default_factory=list)
    generated: int | None = None


class TLEResponse(BaseModel):
    group: str
    count: int
    source: str
    fetched_at: str
    raw_tle: str


class GeoJSONFeature(BaseModel):
    type: str = "Feature"
    geometry: dict[str, Any]
    properties: dict[str, Any] = Field(default_factory=dict)
    id: Any | None = None


class GeoJSONFeatureCollection(BaseModel):
    type: str = "FeatureCollection"
    features: list[dict[str, Any]] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)
