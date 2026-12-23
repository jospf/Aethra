"""Async upstream telemetry services backed by TTLCache."""

from __future__ import annotations

import asyncio
import copy
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import feedparser
import httpx

from app.cache import TTLCache
from app.config import (
    AURORA_TTL,
    EARTHQUAKES_TTL,
    FLIGHTS_TTL,
    OPENSKY_PASSWORD,
    OPENSKY_USERNAME,
    SPACE_WEATHER_TTL,
    VOLCANOES_TTL,
    WEATHER_TTL,
)

logger = logging.getLogger(__name__)

NOAA_KP_URL = "https://services.swpc.noaa.gov/json/planetary_k_index_1m.json"
NOAA_WIND_SPEED_URL = "https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json"
NOAA_MAG_FIELD_URL = "https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json"
NOAA_XRAY_FLARES_URL = "https://services.swpc.noaa.gov/json/goes/primary/xray-flares-latest.json"
NOAA_AURORA_URL = "https://services.swpc.noaa.gov/json/ovation_aurora_latest.json"
USGS_EARTHQUAKES_URL = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson"
GVP_VOLCANO_RSS_URL = "https://volcano.si.edu/news/WeeklyVolcanoRSS.xml"
RAINVIEWER_MAPS_URL = "https://api.rainviewer.com/public/weather-maps.json"
OPENSKY_STATES_URL = "https://opensky-network.org/api/states/all"


def _storm_level_for_kp(kp_index: float) -> str:
    if kp_index >= 9:
        return "G5 Extreme"
    if kp_index >= 8:
        return "G4 Severe"
    if kp_index >= 7:
        return "G3 Strong"
    if kp_index >= 6:
        return "G2 Moderate"
    if kp_index >= 5:
        return "G1 Minor"
    return "Nominal"


def _first_record(payload: Any) -> dict[str, Any] | None:
    if isinstance(payload, dict):
        return payload
    if isinstance(payload, list) and payload and isinstance(payload[0], dict):
        return payload[0]
    return None


async def _fetch_json(client: httpx.AsyncClient, url: str) -> Any:
    resp = await client.get(url)
    resp.raise_for_status()
    return resp.json()


async def get_space_weather(client: httpx.AsyncClient, cache: TTLCache) -> dict[str, Any]:
    async def _fetch() -> dict[str, Any]:
        kp_res, wind_res, mag_res, flare_res = await asyncio.gather(
            _fetch_json(client, NOAA_KP_URL),
            _fetch_json(client, NOAA_WIND_SPEED_URL),
            _fetch_json(client, NOAA_MAG_FIELD_URL),
            _fetch_json(client, NOAA_XRAY_FLARES_URL),
            return_exceptions=True,
        )

        sources = {
            "kp": not isinstance(kp_res, Exception),
            "solar_wind": not isinstance(wind_res, Exception),
            "mag_field": not isinstance(mag_res, Exception),
            "xray_flare": not isinstance(flare_res, Exception),
        }

        kp_index: float | None = None
        if sources["kp"] and isinstance(kp_res, list):
            for entry in reversed(kp_res):
                if not isinstance(entry, dict):
                    continue
                raw_kp = entry.get("estimated_kp")
                if raw_kp is None:
                    raw_kp = entry.get("kp_index")
                if raw_kp is not None:
                    kp_index = round(float(raw_kp), 2)
                    break

        solar_wind_speed: float | None = None
        if sources["solar_wind"]:
            rec = _first_record(wind_res)
            if rec is not None and rec.get("proton_speed") is not None:
                solar_wind_speed = round(float(rec["proton_speed"]), 1)

        bt: float | None = None
        bz_gsm: float | None = None
        if sources["mag_field"]:
            rec = _first_record(mag_res)
            if rec is not None:
                if rec.get("bt") is not None:
                    bt = round(float(rec["bt"]), 1)
                if rec.get("bz_gsm") is not None:
                    bz_gsm = round(float(rec["bz_gsm"]), 1)

        solar_flare_class: str | None = None
        if sources["xray_flare"]:
            rec = _first_record(flare_res)
            if rec is not None:
                flare_val = rec.get("current_class") or rec.get("max_class")
                if flare_val:
                    solar_flare_class = str(flare_val).strip()

        if not any(sources.values()) or kp_index is None:
            raise RuntimeError("No live NOAA space weather telemetry available")

        return {
            "kp_index": kp_index,
            "solar_wind_speed": solar_wind_speed,
            "bt": bt,
            "bz_gsm": bz_gsm,
            "solar_flare_class": solar_flare_class,
            "geomagnetic_storm_level": _storm_level_for_kp(kp_index),
            "is_simulated": False,
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "sources": sources,
        }

    try:
        return await cache.get_or_fetch(
            "space_weather",
            SPACE_WEATHER_TTL,
            _fetch,
            stale_if_error=True,
            disk_filename="space_weather.json",
        )
    except Exception:
        return {
            "kp_index": 2.0,
            "solar_wind_speed": None,
            "bt": None,
            "bz_gsm": None,
            "solar_flare_class": None,
            "geomagnetic_storm_level": "Nominal",
            "is_simulated": True,
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "sources": {
                "kp": False,
                "solar_wind": False,
                "mag_field": False,
                "xray_flare": False,
            },
        }


async def get_aurora(client: httpx.AsyncClient, cache: TTLCache) -> dict[str, Any]:
    async def _fetch() -> dict[str, Any]:
        data = await _fetch_json(client, NOAA_AURORA_URL)
        coords = data.get("coordinates", []) if isinstance(data, dict) else []
        features = [
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [point[0], point[1]]},
                "properties": {"intensity": point[2]},
            }
            for point in coords
            if len(point) >= 3 and point[2] > 0
        ]
        return {"type": "FeatureCollection", "features": features}

    return await cache.get_or_fetch(
        "aurora",
        AURORA_TTL,
        _fetch,
        stale_if_error=True,
        disk_filename="aurora.json",
    )


async def get_earthquakes(client: httpx.AsyncClient, cache: TTLCache) -> dict[str, Any]:
    async def _fetch() -> dict[str, Any]:
        data = await _fetch_json(client, USGS_EARTHQUAKES_URL)
        if not isinstance(data, dict) or data.get("type") != "FeatureCollection":
            raise RuntimeError("Invalid USGS earthquake GeoJSON payload")
        return data

    return await cache.get_or_fetch(
        "earthquakes",
        EARTHQUAKES_TTL,
        _fetch,
        stale_if_error=True,
        disk_filename="earthquakes.json",
    )


async def get_volcanoes(
    client: httpx.AsyncClient,
    cache: TTLCache,
    data_dir: Path,
) -> dict[str, Any]:
    volcano_file = data_dir / "volcanoes.json"
    if not volcano_file.exists():
        return {"type": "FeatureCollection", "features": []}

    async def _fetch() -> dict[str, Any]:
        base_data = copy.deepcopy(json.loads(volcano_file.read_text(encoding="utf-8")))
        features = base_data.get("features", [])

        try:
            resp = await client.get(GVP_VOLCANO_RSS_URL)
            resp.raise_for_status()
            feed = feedparser.parse(resp.text)

            active_volcanoes: set[str] = set()
            for entry in feed.entries:
                title = entry.get("title", "")
                if " (" in title:
                    active_volcanoes.add(title.split(" (")[0].strip().lower())

            for feature in features:
                props = feature.setdefault("properties", {})
                volcano_name = str(props.get("name", "")).lower()
                if volcano_name in active_volcanoes:
                    props["status"] = "Erupting"
                    props["alert_level"] = "high"
                elif props.get("status") == "Erupting":
                    props["status"] = "Active"
                    props["alert_level"] = "medium"
                elif props.get("status") in ("Active", "Restless"):
                    props["alert_level"] = "medium"
                else:
                    props["alert_level"] = "low"
        except Exception as exc:
            logger.warning("Could not fetch GVP RSS feed, falling back to base statuses: %s", exc)
            for feature in features:
                props = feature.setdefault("properties", {})
                status = props.get("status", "Monitored")
                if status == "Erupting":
                    props["alert_level"] = "high"
                elif status in ("Active", "Restless"):
                    props["alert_level"] = "medium"
                else:
                    props["alert_level"] = "low"

        return base_data

    return await cache.get_or_fetch(
        "volcanoes",
        VOLCANOES_TTL,
        _fetch,
        stale_if_error=True,
        disk_filename="volcanoes_enriched.json",
    )


async def get_weather_radar(client: httpx.AsyncClient, cache: TTLCache) -> dict[str, Any]:
    async def _fetch() -> dict[str, Any]:
        data = await _fetch_json(client, RAINVIEWER_MAPS_URL)
        host = data.get("host", "https://tilecache.rainviewer.com")
        radar = data.get("radar", {}) or {}
        past_frames = [
            {"time": int(f["time"]), "path": str(f["path"])}
            for f in (radar.get("past") or [])
            if "time" in f and "path" in f
        ]
        nowcast_frames = [
            {"time": int(f["time"]), "path": str(f["path"])}
            for f in (radar.get("nowcast") or [])
            if "time" in f and "path" in f
        ]
        satellite = data.get("satellite", {}) or {}
        infrared_frames = satellite.get("infrared") or []
        infrared_path = infrared_frames[-1].get("path") if infrared_frames else None
        radar_path = past_frames[-1]["path"] if past_frames else None

        return {
            "host": host,
            "radarPath": radar_path,
            "infraredPath": infrared_path,
            "pastFrames": past_frames,
            "nowcastFrames": nowcast_frames,
            "generated": data.get("generated"),
        }

    return await cache.get_or_fetch(
        "weather_radar",
        WEATHER_TTL,
        _fetch,
        stale_if_error=True,
        disk_filename="weather_radar.json",
    )


async def get_flights(
    client: httpx.AsyncClient,
    cache: TTLCache,
    bbox: tuple[float, float, float, float] | None = None,
) -> dict[str, Any]:
    if bbox is not None:
        lamin, lomin, lamax, lomax = bbox
        cache_key = f"flights_{lamin:.1f}_{lomin:.1f}_{lamax:.1f}_{lomax:.1f}"
        params: dict[str, Any] = {
            "lamin": lamin,
            "lomin": lomin,
            "lamax": lamax,
            "lomax": lomax,
        }
    else:
        cache_key = "flights"
        params = {}

    auth = (OPENSKY_USERNAME, OPENSKY_PASSWORD) if (OPENSKY_USERNAME and OPENSKY_PASSWORD) else None

    async def _fetch() -> dict[str, Any]:
        resp = await client.get(OPENSKY_STATES_URL, params=params, auth=auth)
        resp.raise_for_status()
        data = resp.json()
        states = data.get("states") or []

        features: list[dict[str, Any]] = []
        for state in states[:750]:
            if len(state) < 12 or state[5] is None or state[6] is None:
                continue
            features.append(
                {
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [state[5], state[6]]},
                    "properties": {
                        "icao24": state[0],
                        "callsign": (state[1] or "").strip(),
                        "country": state[2],
                        "altitude": state[7],
                        "on_ground": state[8],
                        "velocity": state[9],
                        "heading": state[10],
                        "vertical_rate": state[11],
                    },
                }
            )
        return {"type": "FeatureCollection", "features": features}

    return await cache.get_or_fetch(cache_key, FLIGHTS_TTL, _fetch, stale_if_error=True)
