"""Multi-provider live flight traffic service (OpenSky + community ADS-B fallback)."""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import UTC, datetime
from typing import Any

import httpx

from app.cache import TTLCache
from app.config import (
    AIRPLANES_LIVE_API_KEY,
    FLIGHTS_ANON_TTL,
    FLIGHTS_AUTH_TTL,
    OPENSKY_CLIENT_ID,
    OPENSKY_CLIENT_SECRET,
    OPENSKY_PASSWORD,
    OPENSKY_USERNAME,
)

logger = logging.getLogger(__name__)

OPENSKY_STATES_URL = "https://opensky-network.org/api/states/all"
OPENSKY_TOKEN_URL = (
    "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token"
)
ADSB_FI_URL_TEMPLATE = "https://opendata.adsb.fi/api/v3/lat/{lat}/lon/{lon}/dist/250"
ADSB_LOL_POINT_TEMPLATE = "https://api.adsb.lol/v2/point/{lat}/{lon}/250"
ADSB_LOL_MIL_URL = "https://api.adsb.lol/v2/mil"
AIRPLANES_LIVE_POINT_TEMPLATE = "https://api.airplanes.live/v2/point/{lat}/{lon}/250"

MAX_AIRCRAFT = 2500

# Major global aviation hubs for community ADS-B fallback coverage
ADSB_HUBS: tuple[tuple[float, float], ...] = (
    (40.7, -74.0),   # US East Coast
    (34.0, -118.2),  # US West Coast
    (50.5, 4.0),     # Central/Western Europe
    (35.7, 139.7),   # East Asia (Tokyo)
    (25.2, 55.3),    # Middle East (Dubai)
    (1.35, 103.8),   # SE Asia (Singapore)
)

# Simple in-memory OAuth2 token cache for OpenSky client credentials flow
_oauth_token: str | None = None
_oauth_expires_at: float = 0.0


def classify_altitude_band(altitude_m: float | None) -> str:
    if altitude_m is None or altitude_m < 3000:
        return "low"
    if altitude_m < 9000:
        return "mid"
    return "high"


def _even_sample(items: list[dict[str, Any]], max_items: int) -> list[dict[str, Any]]:
    if len(items) <= max_items:
        return items
    total = len(items)
    return [items[int(i * total / max_items)] for i in range(max_items)]


async def _get_opensky_bearer_token(client: httpx.AsyncClient) -> str | None:
    global _oauth_token, _oauth_expires_at
    if not (OPENSKY_CLIENT_ID and OPENSKY_CLIENT_SECRET):
        return None
    now = time.monotonic()
    if _oauth_token and now < (_oauth_expires_at - 60):
        return _oauth_token

    resp = await client.post(
        OPENSKY_TOKEN_URL,
        data={
            "grant_type": "client_credentials",
            "client_id": OPENSKY_CLIENT_ID,
            "client_secret": OPENSKY_CLIENT_SECRET,
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    resp.raise_for_status()
    payload = resp.json()
    token = payload.get("access_token")
    expires_in = float(payload.get("expires_in", 1800))
    if not token:
        return None
    _oauth_token = str(token)
    _oauth_expires_at = now + expires_in
    return _oauth_token


def _parse_opensky_states(states: list[Any]) -> tuple[list[dict[str, Any]], int]:
    airborne: list[dict[str, Any]] = []
    for state in states:
        if not isinstance(state, list) or len(state) < 12:
            continue
        lon, lat = state[5], state[6]
        on_ground = bool(state[8])
        if lon is None or lat is None or on_ground:
            continue

        alt_m_raw = state[7] if state[7] is not None else (state[13] if len(state) > 13 else None)
        alt_m = round(float(alt_m_raw), 1) if alt_m_raw is not None else None
        alt_ft = round(alt_m * 3.28084) if alt_m is not None else None
        vel_ms = round(float(state[9]), 1) if state[9] is not None else None
        speed_kts = round(vel_ms * 1.94384) if vel_ms is not None else None
        heading = round(float(state[10]), 1) if state[10] is not None else 0.0
        vertical_rate = round(float(state[11]), 2) if state[11] is not None else None

        airborne.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [float(lon), float(lat)]},
                "properties": {
                    "icao24": str(state[0] or ""),
                    "callsign": str(state[1] or "").strip(),
                    "country": str(state[2] or "").strip() or None,
                    "altitude": alt_m,
                    "altitude_ft": alt_ft,
                    "altitude_band": classify_altitude_band(alt_m),
                    "velocity": vel_ms,
                    "speed_kts": speed_kts,
                    "heading": heading,
                    "vertical_rate": vertical_rate,
                    "aircraft_type": None,
                    "registration": None,
                    "source": "opensky",
                },
            }
        )

    total_airborne = len(airborne)
    return _even_sample(airborne, MAX_AIRCRAFT), total_airborne


def _parse_adsb_aircraft(
    records: list[dict[str, Any]],
    source_name: str,
    seen_hex: set[str],
) -> list[dict[str, Any]]:
    features: list[dict[str, Any]] = []
    for ac in records:
        if not isinstance(ac, dict):
            continue
        hex_code = str(ac.get("hex") or "").strip().lower()
        if not hex_code or hex_code in seen_hex:
            continue

        lat = ac.get("lat")
        lon = ac.get("lon")
        alt_baro = ac.get("alt_baro")
        if lat is None or lon is None or alt_baro == "ground":
            continue

        alt_ft: int | None = None
        alt_m: float | None = None
        if isinstance(alt_baro, (int, float)):
            alt_ft = round(float(alt_baro))
            alt_m = round(float(alt_baro) * 0.3048, 1)
        elif isinstance(ac.get("alt_geom"), (int, float)):
            alt_ft = round(float(ac["alt_geom"]))
            alt_m = round(float(ac["alt_geom"]) * 0.3048, 1)

        gs_raw = ac.get("gs")
        speed_kts = round(float(gs_raw)) if isinstance(gs_raw, (int, float)) else None
        vel_ms = round(float(gs_raw) * 0.514444, 1) if isinstance(gs_raw, (int, float)) else None

        track_raw = ac.get("track")
        heading = round(float(track_raw), 1) if isinstance(track_raw, (int, float)) else 0.0

        baro_rate_raw = ac.get("baro_rate")
        vertical_rate = (
            round(float(baro_rate_raw) * 0.00508, 2)
            if isinstance(baro_rate_raw, (int, float))
            else None
        )

        seen_hex.add(hex_code)
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [float(lon), float(lat)]},
                "properties": {
                    "icao24": hex_code,
                    "callsign": str(ac.get("flight") or "").strip(),
                    "country": None,
                    "altitude": alt_m,
                    "altitude_ft": alt_ft,
                    "altitude_band": classify_altitude_band(alt_m),
                    "velocity": vel_ms,
                    "speed_kts": speed_kts,
                    "heading": heading,
                    "vertical_rate": vertical_rate,
                    "aircraft_type": str(ac.get("t") or "").strip() or None,
                    "registration": str(ac.get("r") or "").strip() or None,
                    "source": source_name,
                },
            }
        )
    return features


async def _fetch_opensky(
    client: httpx.AsyncClient,
    bbox: tuple[float, float, float, float] | None,
) -> dict[str, Any]:
    params: dict[str, Any] = {}
    if bbox is not None:
        lamin, lomin, lamax, lomax = bbox
        params = {"lamin": lamin, "lomin": lomin, "lamax": lamax, "lomax": lomax}

    headers: dict[str, str] = {}
    auth: tuple[str, str] | None = None
    is_authed = False

    if OPENSKY_CLIENT_ID and OPENSKY_CLIENT_SECRET:
        token = await _get_opensky_bearer_token(client)
        if token:
            headers["Authorization"] = f"Bearer {token}"
            is_authed = True
    elif OPENSKY_USERNAME and OPENSKY_PASSWORD:
        auth = (OPENSKY_USERNAME, OPENSKY_PASSWORD)
        is_authed = True

    resp = await client.get(OPENSKY_STATES_URL, params=params, headers=headers, auth=auth)
    resp.raise_for_status()
    data = resp.json()
    raw_states = data.get("states") or []
    features, total_airborne = _parse_opensky_states(raw_states)

    return {
        "type": "FeatureCollection",
        "features": features,
        "metadata": {
            "source": "opensky",
            "count": len(features),
            "total_airborne": total_airborne,
            "authenticated": is_authed,
            "updated_at": datetime.now(UTC).isoformat(),
        },
    }


async def _fetch_single_adsb_hub(
    client: httpx.AsyncClient,
    lat: float,
    lon: float,
) -> tuple[str, list[dict[str, Any]]]:
    if AIRPLANES_LIVE_API_KEY:
        try:
            url = AIRPLANES_LIVE_POINT_TEMPLATE.format(lat=lat, lon=lon)
            resp = await client.get(url, headers={"X-API-Key": AIRPLANES_LIVE_API_KEY})
            resp.raise_for_status()
            return "airplanes.live", resp.json().get("ac") or []
        except Exception:
            pass

    try:
        url = ADSB_FI_URL_TEMPLATE.format(lat=lat, lon=lon)
        resp = await client.get(url)
        resp.raise_for_status()
        payload = resp.json()
        return "adsb.fi", payload.get("aircraft") or payload.get("ac") or []
    except Exception:
        url = ADSB_LOL_POINT_TEMPLATE.format(lat=lat, lon=lon)
        resp = await client.get(url)
        resp.raise_for_status()
        return "adsb.lol", resp.json().get("ac") or []


async def _fetch_adsb_community(client: httpx.AsyncClient) -> dict[str, Any]:
    tasks = [_fetch_single_adsb_hub(client, lat, lon) for lat, lon in ADSB_HUBS]
    tasks.append(client.get(ADSB_LOL_MIL_URL))  # type: ignore[arg-type]

    results = await asyncio.gather(*tasks, return_exceptions=True)

    seen_hex: set[str] = set()
    features: list[dict[str, Any]] = []
    sources_used: set[str] = set()

    for res in results:
        if isinstance(res, Exception):
            continue
        if isinstance(res, tuple):
            src_name, records = res
            parsed = _parse_adsb_aircraft(records, src_name, seen_hex)
            if parsed:
                sources_used.add(src_name)
                features.extend(parsed)
        elif isinstance(res, httpx.Response) and res.status_code == 200:
            parsed = _parse_adsb_aircraft(res.json().get("ac") or [], "adsb.lol", seen_hex)
            if parsed:
                sources_used.add("adsb.lol")
                features.extend(parsed)

    if not features:
        raise RuntimeError("No aircraft returned from community ADS-B fallbacks")

    primary_source = ", ".join(sorted(sources_used)) if sources_used else "adsb"
    sampled = _even_sample(features, MAX_AIRCRAFT)
    return {
        "type": "FeatureCollection",
        "features": sampled,
        "metadata": {
            "source": primary_source,
            "count": len(sampled),
            "total_airborne": len(features),
            "authenticated": bool(AIRPLANES_LIVE_API_KEY),
            "updated_at": datetime.now(UTC).isoformat(),
        },
    }


async def get_flights(
    client: httpx.AsyncClient,
    cache: TTLCache,
    bbox: tuple[float, float, float, float] | None = None,
) -> dict[str, Any]:
    is_authed = bool((OPENSKY_CLIENT_ID and OPENSKY_CLIENT_SECRET) or (OPENSKY_USERNAME and OPENSKY_PASSWORD))
    ttl = FLIGHTS_AUTH_TTL if is_authed else FLIGHTS_ANON_TTL

    if bbox is not None:
        lamin, lomin, lamax, lomax = bbox
        cache_key = f"flights_{lamin:.1f}_{lomin:.1f}_{lamax:.1f}_{lomax:.1f}"
        disk_filename = None
    else:
        cache_key = "flights"
        disk_filename = "flights.json"

    async def _fetch() -> dict[str, Any]:
        try:
            return await _fetch_opensky(client, bbox)
        except Exception as exc:
            logger.warning("OpenSky failed (%s); falling back to community ADS-B hubs", exc)
            return await _fetch_adsb_community(client)

    return await cache.get_or_fetch(
        cache_key,
        ttl,
        _fetch,
        stale_if_error=True,
        disk_filename=disk_filename,
    )
