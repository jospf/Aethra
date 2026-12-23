"""Hybrid maritime vessel service combining live AISStream with keyless Digitraffic Open AIS."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

import httpx

from app.cache import TTLCache
from app.config import MARITIME_LOCATIONS_TTL, MARITIME_VESSELS_TTL
from app.services.ais import AISStreamManager

logger = logging.getLogger(__name__)

DIGITRAFFIC_LOCATIONS_URL = "https://meri.digitraffic.fi/api/ais/v1/locations"
DIGITRAFFIC_VESSELS_URL = "https://meri.digitraffic.fi/api/ais/v1/vessels"
DIGITRAFFIC_HEADERS = {"Digitraffic-User": "Aethra/2.2"}
DIGITRAFFIC_MAX_AGE_MS = 2 * 60 * 60 * 1000  # 2 hours relative to newest report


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

    combined: dict[int, dict[str, Any]] = {}
    sources: list[str] = []

    if not ais.enabled or len(ais_by_mmsi) < 50:
        try:
            dt_ships = await get_digitraffic_ships(client, cache)
            combined.update(dt_ships)
            if dt_ships:
                sources.append("digitraffic")
        except Exception as exc:
            logger.warning("Digitraffic AIS fallback failed: %s", exc)

    if ais_by_mmsi:
        combined.update(ais_by_mmsi)  # AISStream takes precedence when both report an MMSI
        sources.append("aisstream")

    features = list(combined.values())
    source_label = "+".join(sources) if sources else ("aisstream" if ais.enabled else "digitraffic")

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
