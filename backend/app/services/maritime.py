"""Hybrid maritime vessel service combining AISStream, NOAA global VOS, and Digitraffic Open AIS."""

from __future__ import annotations

import asyncio
import logging
import re
from datetime import UTC, datetime
from typing import Any

import httpx

from app.cache import TTLCache
from app.config import MARITIME_LOCATIONS_TTL, MARITIME_VESSELS_TTL, MARITIME_VOS_TTL
from app.services.ais import AISStreamManager

logger = logging.getLogger(__name__)

DIGITRAFFIC_LOCATIONS_URL = "https://meri.digitraffic.fi/api/ais/v1/locations"
DIGITRAFFIC_VESSELS_URL = "https://meri.digitraffic.fi/api/ais/v1/vessels"
DIGITRAFFIC_HEADERS = {"Digitraffic-User": "Aethra/2.2"}
DIGITRAFFIC_MAX_AGE_MS = 2 * 60 * 60 * 1000  # 2 hours relative to newest report

NOAA_VOS_URL = "https://www.ndbc.noaa.gov/ship_obs.php?uom=M&time=3"
_VOS_SPAN_RE = re.compile(r"<span>([^<]+)</span>")


def classify_ship_type(ship_type: int | None) -> tuple[str, str]:
    """Map ITU AIS ship type code to (category, human label)."""
    if ship_type is None:
        return "other", "Vessel"
    if 70 <= ship_type <= 79:
        return "cargo", "Cargo / Container"
    if 80 <= ship_type <= 89:
        return "tanker", "Tanker"
    if 60 <= ship_type <= 69:
        return "passenger", "Passenger / Ferry"
    if ship_type == 30:
        return "special", "Fishing"
    if ship_type in (31, 32, 35) or 50 <= ship_type <= 59:
        return "special", "Tug / Service / Patrol"
    if ship_type in (36, 37):
        return "other", "Sailing / Pleasure"
    return "other", "Vessel"


def sanitize_ais_kinematics(
    sog: float | int | None,
    cog: float | int | None,
    heading: float | int | None,
) -> tuple[float, float, float]:
    """Sanitize ITU AIS sentinel values (SOG>=102.2, COG>=360, heading=511)."""
    clean_sog = 0.0 if (sog is None or sog < 0 or sog >= 102.2) else round(float(sog), 1)
    clean_cog = 0.0 if (cog is None or cog < 0 or cog >= 360.0) else round(float(cog), 1)
    if heading is not None and 0 <= heading < 360:
        clean_heading = round(float(heading), 1)
    else:
        clean_heading = clean_cog
    return clean_sog, clean_cog, clean_heading


def classify_ocean_region(lat: float, lon: float) -> str:
    """Assign a readable ocean/sea region name from coordinates."""
    if abs(lat) >= 66.5:
        return "Polar Waters"
    if 41.0 <= lat <= 49.5 and -92.5 <= lon <= -75.5:
        return "Great Lakes"
    if 18.0 <= lat <= 30.8 and -98.0 <= lon <= -81.0:
        return "Gulf of Mexico"
    if 9.0 <= lat <= 22.0 and -89.0 <= lon <= -59.0:
        return "Caribbean Sea"
    if 30.0 <= lat <= 46.5 and -6.0 <= lon <= 37.0:
        return "Mediterranean Sea"
    if -5.0 <= lat <= 25.0 and 105.0 <= lon <= 125.0:
        return "South China Sea"
    if -60.0 <= lat <= 30.0 and 20.0 <= lon <= 120.0:
        return "Indian Ocean"
    if -80.0 <= lon <= 20.0:
        return "North Atlantic" if lat >= 0 else "South Atlantic"
    return "North Pacific" if lat >= 0 else "South Pacific"


def _parse_float(token: str) -> float | None:
    if not token or token == "-":
        return None
    try:
        return float(token)
    except ValueError:
        return None


def parse_noaa_vos_html(html: str) -> list[dict[str, Any]]:
    """Parse NOAA NDBC real-time Voluntary Observing Ships HTML into GeoJSON features."""
    seen_coords: set[tuple[float, float]] = set()
    features: list[dict[str, Any]] = []

    for match in _VOS_SPAN_RE.finditer(html):
        parts = match.group(1).split()
        if len(parts) < 13:
            continue

        callsign_raw, hour_raw, lat_raw, lon_raw = parts[0], parts[1], parts[2], parts[3]
        if not hour_raw.isdigit():
            continue
        lat = _parse_float(lat_raw)
        lon = _parse_float(lon_raw)
        if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue

        # Skip Digitraffic Baltic Sea box where high-density MMSI AIS is already available
        if 17.0 <= lon <= 32.5 and 57.0 <= lat <= 66.0:
            continue

        coord_key = (round(lat, 1), round(lon, 1))
        if coord_key in seen_coords:
            continue
        seen_coords.add(coord_key)

        wspd_ms = _parse_float(parts[5])
        pres = _parse_float(parts[9])
        atmp = _parse_float(parts[11])
        wtmp = _parse_float(parts[12])

        wx_parts: list[str] = []
        if pres is not None:
            wx_parts.append(f"{pres:.1f} hPa")
        if atmp is not None:
            wx_parts.append(f"Air {atmp:.1f}°C")
        if wtmp is not None:
            wx_parts.append(f"Sea {wtmp:.1f}°C")
        if wspd_ms is not None and wspd_ms > 0:
            wx_parts.append(f"Wind {round(wspd_ms * 1.94384)} kt")

        weather_summary = " • ".join(wx_parts) if wx_parts else "Standard position report"
        is_named = callsign_raw != "SHIP"
        name = callsign_raw if is_named else "VOS Merchant Vessel"
        callsign = callsign_raw if is_named else None

        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
                "properties": {
                    "mmsi": None,
                    "name": name,
                    "callsign": callsign,
                    "type": 70,
                    "category": "cargo",
                    "type_label": "WMO Observing Vessel",
                    "speed": None,
                    "course": 0.0,
                    "heading": 0.0,
                    "destination": classify_ocean_region(lat, lon),
                    "report_hour_utc": f"{hour_raw.zfill(2)}:00 UTC",
                    "weather_summary": weather_summary,
                    "source": "noaa_vos",
                },
            }
        )

    return features


async def get_noaa_vos_ships(
    client: httpx.AsyncClient,
    cache: TTLCache,
) -> list[dict[str, Any]]:
    async def _fetch() -> list[dict[str, Any]]:
        resp = await client.get(NOAA_VOS_URL)
        resp.raise_for_status()
        parsed = parse_noaa_vos_html(resp.text)
        if not parsed:
            raise RuntimeError("No NOAA VOS ship observations parsed")
        return parsed

    return await cache.get_or_fetch(
        "noaa_vos_ships",
        MARITIME_VOS_TTL,
        _fetch,
        stale_if_error=True,
        disk_filename="noaa_vos_ships.json",
    )


async def _fetch_digitraffic_vessels(client: httpx.AsyncClient, cache: TTLCache) -> dict[str, dict[str, Any]]:
    async def _fetch() -> dict[str, dict[str, Any]]:
        resp = await client.get(DIGITRAFFIC_VESSELS_URL, headers=DIGITRAFFIC_HEADERS)
        resp.raise_for_status()
        records = resp.json()
        by_mmsi: dict[str, dict[str, Any]] = {}
        if isinstance(records, list):
            for rec in records:
                mmsi = rec.get("mmsi")
                if mmsi is None:
                    continue
                by_mmsi[str(mmsi)] = {
                    "name": str(rec.get("name") or "").strip(),
                    "callsign": str(rec.get("callSign") or "").strip(),
                    "ship_type": rec.get("shipType"),
                    "destination": str(rec.get("destination") or "").strip(),
                }
        return by_mmsi

    return await cache.get_or_fetch(
        "digitraffic_vessels",
        MARITIME_VESSELS_TTL,
        _fetch,
        stale_if_error=True,
        disk_filename="digitraffic_vessels.json",
    )


async def _fetch_digitraffic_locations(client: httpx.AsyncClient, cache: TTLCache) -> dict[str, Any]:
    async def _fetch() -> dict[str, Any]:
        resp = await client.get(DIGITRAFFIC_LOCATIONS_URL, headers=DIGITRAFFIC_HEADERS)
        resp.raise_for_status()
        data = resp.json()
        if not isinstance(data, dict) or data.get("type") != "FeatureCollection":
            raise RuntimeError("Invalid Digitraffic AIS GeoJSON response")
        return data

    return await cache.get_or_fetch(
        "digitraffic_locations",
        MARITIME_LOCATIONS_TTL,
        _fetch,
        stale_if_error=True,
        disk_filename="digitraffic_locations.json",
    )


async def get_digitraffic_ships(
    client: httpx.AsyncClient,
    cache: TTLCache,
) -> dict[int, dict[str, Any]]:
    vessels_meta = await _fetch_digitraffic_vessels(client, cache)
    locations = await _fetch_digitraffic_locations(client, cache)
    raw_features = locations.get("features") or []

    newest_ts = 0
    for feat in raw_features:
        ts = feat.get("properties", {}).get("timestampExternal")
        if isinstance(ts, (int, float)) and ts > newest_ts:
            newest_ts = int(ts)

    cutoff = newest_ts - DIGITRAFFIC_MAX_AGE_MS if newest_ts else 0
    result: dict[int, dict[str, Any]] = {}

    for feat in raw_features:
        geom = feat.get("geometry") or {}
        coords = geom.get("coordinates")
        props = feat.get("properties") or {}
        mmsi = props.get("mmsi")
        if not coords or len(coords) < 2 or mmsi is None:
            continue

        ts = props.get("timestampExternal")
        if cutoff and isinstance(ts, (int, float)) and ts < cutoff:
            continue

        meta = vessels_meta.get(str(mmsi), {})
        ship_type = meta.get("ship_type")
        category, type_label = classify_ship_type(ship_type)
        clean_sog, clean_cog, clean_heading = sanitize_ais_kinematics(
            props.get("sog"),
            props.get("cog"),
            props.get("heading"),
        )

        mmsi_int = int(mmsi)
        result[mmsi_int] = {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [float(coords[0]), float(coords[1])]},
            "properties": {
                "mmsi": mmsi_int,
                "name": meta.get("name") or f"MMSI {mmsi_int}",
                "callsign": meta.get("callsign") or None,
                "type": ship_type if ship_type is not None else 0,
                "category": category,
                "type_label": type_label,
                "speed": clean_sog,
                "course": clean_cog,
                "heading": clean_heading,
                "destination": meta.get("destination") or "Unknown",
                "source": "digitraffic",
            },
        }

    return result


async def get_combined_ships(
    client: httpx.AsyncClient,
    cache: TTLCache,
    ais: AISStreamManager,
) -> dict[str, Any]:
    ais.touch()
    ais_status = ais.get_status()
    ais_by_mmsi = ais.get_features_by_mmsi()

    by_mmsi: dict[int, dict[str, Any]] = {}
    vos_features: list[dict[str, Any]] = []
    sources: list[str] = []

    if not ais.enabled or len(ais_by_mmsi) < 50:
        dt_res, vos_res = await asyncio.gather(
            get_digitraffic_ships(client, cache),
            get_noaa_vos_ships(client, cache),
            return_exceptions=True,
        )
        if not isinstance(vos_res, Exception) and vos_res:
            vos_features = vos_res
            sources.append("noaa_vos")
        elif isinstance(vos_res, Exception):
            logger.warning("NOAA VOS ships feed failed: %s", vos_res)

        if not isinstance(dt_res, Exception) and dt_res:
            by_mmsi.update(dt_res)
            sources.append("digitraffic")
        elif isinstance(dt_res, Exception):
            logger.warning("Digitraffic AIS fallback failed: %s", dt_res)

    if ais_by_mmsi:
        by_mmsi.update(ais_by_mmsi)  # AISStream takes precedence when both report an MMSI
        sources.append("aisstream")

    features = [*by_mmsi.values(), *vos_features]
    source_label = "+".join(sources) if sources else ("aisstream" if ais.enabled else "noaa_vos+digitraffic")

    return {
        "type": "FeatureCollection",
        "features": features,
        "metadata": {
            "source": source_label,
            "count": len(features),
            "aisstream_enabled": ais.enabled,
            "aisstream_connected": bool(ais_status.get("connected")),
            "updated_at": datetime.now(UTC).isoformat(),
        },
    }
