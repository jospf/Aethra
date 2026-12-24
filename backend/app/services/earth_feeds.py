"""Async upstream telemetry services backed by TTLCache."""

from __future__ import annotations

import asyncio
import copy
import json
import logging
from datetime import UTC, datetime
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
    SOLAR_DISK_TTL,
    SPACE_WEATHER_TTL,
    VOLCANOES_TTL,
    WEATHER_TTL,
    WILDFIRES_TTL,
)

logger = logging.getLogger(__name__)

NOAA_KP_URL = "https://services.swpc.noaa.gov/json/planetary_k_index_1m.json"
NOAA_KP_3H_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"
NOAA_WIND_SPEED_URL = "https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json"
NOAA_MAG_FIELD_URL = "https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json"
NOAA_XRAY_FLARES_URL = "https://services.swpc.noaa.gov/json/goes/primary/xray-flares-latest.json"
NOAA_XRAY_6H_URL = "https://services.swpc.noaa.gov/json/goes/primary/xrays-6-hour.json"
NOAA_AURORA_URL = "https://services.swpc.noaa.gov/json/ovation_aurora_latest.json"
USGS_EARTHQUAKES_URL = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson"
GVP_VOLCANO_RSS_URL = "https://volcano.si.edu/news/WeeklyVolcanoRSS.xml"
NASA_EONET_WILDFIRES_URL = (
    "https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&status=open&limit=250"
)
RAINVIEWER_MAPS_URL = "https://api.rainviewer.com/public/weather-maps.json"
OPENSKY_STATES_URL = "https://opensky-network.org/api/states/all"

SOLAR_DISK_CHANNELS: dict[str, list[str]] = {
    "193": [
        "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0193.jpg",
        "https://services.swpc.noaa.gov/images/animations/suvi/primary/195/latest.png",
    ],
    "304": [
        "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0304.jpg",
        "https://services.swpc.noaa.gov/images/animations/suvi/primary/304/latest.png",
    ],
}

SOLAR_DISK_API_URLS: dict[str, str] = {
    "193": "/api/space-weather/solar-disk?channel=193",
    "304": "/api/space-weather/solar-disk?channel=304",
}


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


def _parse_kp_history(payload: Any) -> list[dict[str, Any]]:
    if not isinstance(payload, list):
        return []
    entries: list[dict[str, Any]] = []
    for item in payload:
        if isinstance(item, dict):
            raw_kp = item.get("Kp") if item.get("Kp") is not None else item.get("kp_index")
            time_tag = item.get("time_tag")
            if raw_kp is None or not time_tag:
                continue
            try:
                entries.append({"time_tag": str(time_tag), "kp": round(float(raw_kp), 2)})
            except (TypeError, ValueError):
                continue
        elif isinstance(item, list) and len(item) >= 2 and item[0] != "time_tag":
            try:
                entries.append({"time_tag": str(item[0]), "kp": round(float(item[1]), 2)})
            except (TypeError, ValueError):
                continue
    return entries[-8:]


def _parse_xray_history(payload: Any, max_points: int = 24) -> list[dict[str, Any]]:
    if not isinstance(payload, list):
        return []
    long_band: list[dict[str, Any]] = []
    for item in payload:
        if not isinstance(item, dict) or item.get("energy") != "0.1-0.8nm":
            continue
        raw_flux = item.get("flux")
        time_tag = item.get("time_tag")
        if raw_flux is None or not time_tag:
            continue
        try:
            flux_val = float(raw_flux)
        except (TypeError, ValueError):
            continue
        if flux_val > 0:
            long_band.append({"time_tag": str(time_tag), "flux": flux_val})

    if len(long_band) <= max_points:
        return long_band

    step = (len(long_band) - 1) / (max_points - 1)
    return [long_band[round(i * step)] for i in range(max_points)]


async def get_space_weather(client: httpx.AsyncClient, cache: TTLCache) -> dict[str, Any]:
    async def _fetch() -> dict[str, Any]:
        kp_res, wind_res, mag_res, flare_res, kp_3h_res, xray_6h_res = await asyncio.gather(
            _fetch_json(client, NOAA_KP_URL),
            _fetch_json(client, NOAA_WIND_SPEED_URL),
            _fetch_json(client, NOAA_MAG_FIELD_URL),
            _fetch_json(client, NOAA_XRAY_FLARES_URL),
            _fetch_json(client, NOAA_KP_3H_URL),
            _fetch_json(client, NOAA_XRAY_6H_URL),
            return_exceptions=True,
        )

        sources = {
            "kp": not isinstance(kp_res, Exception),
            "solar_wind": not isinstance(wind_res, Exception),
            "mag_field": not isinstance(mag_res, Exception),
            "xray_flare": not isinstance(flare_res, Exception),
            "kp_history": not isinstance(kp_3h_res, Exception),
            "xray_history": not isinstance(xray_6h_res, Exception),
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

        kp_history = _parse_kp_history(kp_3h_res) if sources["kp_history"] else []
        if kp_index is None and kp_history:
            kp_index = kp_history[-1]["kp"]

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

        xray_history = _parse_xray_history(xray_6h_res) if sources["xray_history"] else []
        xray_flux = xray_history[-1]["flux"] if xray_history else None

        if not any(sources.values()) or kp_index is None:
            raise RuntimeError("No live NOAA space weather telemetry available")

        return {
            "kp_index": kp_index,
            "solar_wind_speed": solar_wind_speed,
            "bt": bt,
            "bz_gsm": bz_gsm,
            "solar_flare_class": solar_flare_class,
            "xray_flux": xray_flux,
            "geomagnetic_storm_level": _storm_level_for_kp(kp_index),
            "is_simulated": False,
            "updated_at": datetime.now(UTC).isoformat(),
            "sources": sources,
            "kp_history": kp_history,
            "xray_history": xray_history,
            "solar_disk_urls": dict(SOLAR_DISK_API_URLS),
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
            "xray_flux": None,
            "geomagnetic_storm_level": "Nominal",
            "is_simulated": True,
            "updated_at": datetime.now(UTC).isoformat(),
            "sources": {
                "kp": False,
                "solar_wind": False,
                "mag_field": False,
                "xray_flare": False,
                "kp_history": False,
                "xray_history": False,
            },
            "kp_history": [],
            "xray_history": [],
            "solar_disk_urls": dict(SOLAR_DISK_API_URLS),
        }


async def get_solar_disk_image(
    client: httpx.AsyncClient,
    cache: TTLCache,
    channel: str = "193",
) -> tuple[bytes, str]:
    normalized = channel if channel in SOLAR_DISK_CHANNELS else "193"
    urls = SOLAR_DISK_CHANNELS[normalized]

    async def _fetch() -> dict[str, Any]:
        errors: list[str] = []
        for url in urls:
            try:
                resp = await client.get(url)
                resp.raise_for_status()
                if resp.content:
                    media_type = resp.headers.get("content-type", "image/jpeg").split(";")[0].strip()
                    return {"content": resp.content, "media_type": media_type}
            except Exception as exc:
                errors.append(f"{url}: {exc}")
        raise RuntimeError(f"Unable to fetch solar disk channel '{normalized}': {'; '.join(errors)}")

    result = await cache.get_or_fetch(
        f"solar_disk_{normalized}",
        SOLAR_DISK_TTL,
        _fetch,
        stale_if_error=True,
    )
    return result["content"], result["media_type"]


def _extract_eonet_point(geom: dict[str, Any]) -> tuple[float, float] | None:
    gtype = geom.get("type")
    coords = geom.get("coordinates")
    if gtype == "Point" and isinstance(coords, list) and len(coords) >= 2:
        try:
            lon, lat = float(coords[0]), float(coords[1])
            if -180 <= lon <= 180 and -90 <= lat <= 90:
                return lon, lat
        except (TypeError, ValueError):
            return None
    if gtype == "Polygon" and isinstance(coords, list) and coords and isinstance(coords[0], list):
        ring = coords[0]
        pts: list[tuple[float, float]] = []
        for pt in ring:
            if isinstance(pt, list) and len(pt) >= 2:
                try:
                    pts.append((float(pt[0]), float(pt[1])))
                except (TypeError, ValueError):
                    continue
        if pts:
            lon = sum(p[0] for p in pts) / len(pts)
            lat = sum(p[1] for p in pts) / len(pts)
            if -180 <= lon <= 180 and -90 <= lat <= 90:
                return round(lon, 4), round(lat, 4)
    return None


async def get_wildfires(client: httpx.AsyncClient, cache: TTLCache) -> dict[str, Any]:
    async def _fetch() -> dict[str, Any]:
        # NASA EONET returns JSON even though its Content-Type header can report application/rss+xml.
        resp = await client.get(NASA_EONET_WILDFIRES_URL)
        resp.raise_for_status()
        data = resp.json()
        events = data.get("events", []) if isinstance(data, dict) else []

        features: list[dict[str, Any]] = []
        for event in events:
            if not isinstance(event, dict):
                continue
            geoms = event.get("geometry") or []
            if not isinstance(geoms, list) or not geoms:
                continue
            latest = geoms[-1]
            if not isinstance(latest, dict):
                continue
            pt = _extract_eonet_point(latest)
            if pt is None:
                continue

            sources = event.get("sources") or []
            src = sources[0] if isinstance(sources, list) and sources and isinstance(sources[0], dict) else {}
            mag_val = latest.get("magnitudeValue")
            try:
                mag_num = float(mag_val) if mag_val is not None else None
            except (TypeError, ValueError):
                mag_num = None

            features.append(
                {
                    "type": "Feature",
                    "id": event.get("id"),
                    "geometry": {"type": "Point", "coordinates": [pt[0], pt[1]]},
                    "properties": {
                        "id": str(event.get("id") or ""),
                        "title": str(event.get("title") or "Active Wildfire").strip(),
                        "date": latest.get("date"),
                        "magnitude_value": mag_num,
                        "magnitude_unit": latest.get("magnitudeUnit"),
                        "source_id": src.get("id"),
                        "source_url": src.get("url") or event.get("link"),
                    },
                }
            )

        return {
            "type": "FeatureCollection",
            "features": features,
            "metadata": {
                "source": "nasa_eonet",
                "count": len(features),
                "updated_at": datetime.now(UTC).isoformat(),
            },
        }

    return await cache.get_or_fetch(
        "wildfires",
        WILDFIRES_TTL,
        _fetch,
        stale_if_error=True,
        disk_filename="wildfires.json",
    )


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
