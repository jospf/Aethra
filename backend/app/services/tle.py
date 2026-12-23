"""Cached TLE fetching, parsing, and SGP4 satellite propagation via Skyfield."""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import numpy as np
from skyfield.api import EarthSatellite, Timescale, wgs84

from app.cache import TTLCache
from app.config import TLE_TTL

logger = logging.getLogger(__name__)

TLE_GROUP_URLS: dict[str, list[str]] = {
    "stations": [
        "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=tle",
    ],
    "hubble": [
        "https://celestrak.org/NORAD/elements/gp.php?CATNR=20580&FORMAT=tle",
    ],
    "gps": [
        "https://celestrak.org/NORAD/elements/gp.php?GROUP=gps-ops&FORMAT=tle",
    ],
    "iridium": [
        "https://celestrak.org/NORAD/elements/gp.php?GROUP=iridium-NEXT&FORMAT=tle",
        "https://celestrak.org/NORAD/elements/gp.php?GROUP=iridium&FORMAT=tle",
    ],
    "starlink": [
        "https://celestrak.org/NORAD/elements/gp.php?GROUP=starlink&FORMAT=tle",
    ],
}

WHERETHEISS_ISS_TLE_URL = "https://api.wheretheiss.at/v1/satellites/25544/tles"


def parse_tle_text(raw_tle: str, ts: Timescale) -> list[EarthSatellite]:
    """Parse standard 3-line (or 2-line) TLE text into Skyfield EarthSatellite objects."""
    lines = [line.strip() for line in raw_tle.splitlines() if line.strip()]
    satellites: list[EarthSatellite] = []
    idx = 0
    while idx < len(lines):
        if lines[idx].startswith("1 ") and idx + 1 < len(lines) and lines[idx + 1].startswith("2 "):
            line1, line2 = lines[idx], lines[idx + 1]
            sat_num = line1[2:7].strip()
            name = f"SAT-{sat_num}"
            idx += 2
        elif (
            idx + 2 < len(lines)
            and lines[idx + 1].startswith("1 ")
            and lines[idx + 2].startswith("2 ")
        ):
            name, line1, line2 = lines[idx], lines[idx + 1], lines[idx + 2]
            idx += 3
        else:
            idx += 1
            continue

        try:
            satellites.append(EarthSatellite(line1, line2, name, ts))
        except Exception as exc:
            logger.debug("Skipping malformed TLE entry '%s': %s", name, exc)

    return satellites


class TLEService:
    """Fetches TLE sets with TTL caching + fallbacks and propagates positions/tracks."""

    def __init__(
        self,
        ts: Timescale,
        cache: TTLCache,
        client: httpx.AsyncClient,
        data_dir: Path,
    ) -> None:
        self.ts = ts
        self.cache = cache
        self.client = client
        self.data_dir = data_dir
        self._sat_cache: dict[str, tuple[str, list[EarthSatellite]]] = {}

    async def _fetch_group_payload(self, group: str) -> dict[str, Any]:
        urls = TLE_GROUP_URLS[group]
        errors: list[str] = []

        for url in urls:
            try:
                resp = await self.client.get(url)
                resp.raise_for_status()
                text = resp.text.strip()
                if text and parse_tle_text(text, self.ts):
                    return {
                        "raw_tle": text,
                        "source": url,
                        "fetched_at": datetime.now(UTC).isoformat(),
                    }
                errors.append(f"{url}: empty or invalid TLE payload")
            except Exception as exc:
                errors.append(f"{url}: {exc}")

        if group == "stations":
            try:
                resp = await self.client.get(WHERETHEISS_ISS_TLE_URL)
                resp.raise_for_status()
                data = resp.json()
                header = str(data.get("header") or "ISS (ZARYA)").strip()
                line1 = str(data["line1"]).strip()
                line2 = str(data["line2"]).strip()
                raw_tle = f"{header}\n{line1}\n{line2}"
                if parse_tle_text(raw_tle, self.ts):
                    return {
                        "raw_tle": raw_tle,
                        "source": WHERETHEISS_ISS_TLE_URL,
                        "fetched_at": datetime.now(UTC).isoformat(),
                    }
            except Exception as exc:
                errors.append(f"{WHERETHEISS_ISS_TLE_URL}: {exc}")

            seed_path = self.data_dir / "seed_stations.tle"
            if seed_path.exists():
                seed_text = seed_path.read_text(encoding="utf-8").strip()
                if seed_text and parse_tle_text(seed_text, self.ts):
                    logger.warning("Using bundled offline seed_stations.tle; upstream errors: %s", errors)
                    return {
                        "raw_tle": seed_text,
                        "source": "seed_stations.tle",
                        "fetched_at": datetime.now(UTC).isoformat(),
                    }

        if group == "hubble":
            seed_path = self.data_dir / "seed_stations.tle"
            if seed_path.exists():
                seed_text = seed_path.read_text(encoding="utf-8").strip()
                lines = [line.strip() for line in seed_text.splitlines() if line.strip()]
                hubble_block: str | None = None
                for idx in range(len(lines) - 2):
                    is_hst = lines[idx].upper().startswith(("HST", "HUBBLE"))
                    if is_hst and lines[idx + 1].startswith("1 20580"):
                        hubble_block = "\n".join(lines[idx : idx + 3])
                        break
                candidate = hubble_block or seed_text
                if candidate and parse_tle_text(candidate, self.ts):
                    logger.warning(
                        "Using bundled offline seed_stations.tle for hubble; upstream errors: %s",
                        errors,
                    )
                    return {
                        "raw_tle": candidate,
                        "source": "seed_stations.tle",
                        "fetched_at": datetime.now(UTC).isoformat(),
                    }

        raise RuntimeError(f"Unable to fetch TLE group '{group}': {'; '.join(errors)}")

    async def get_raw_tle(self, group: str) -> dict[str, Any]:
        if group not in TLE_GROUP_URLS:
            raise ValueError(f"Invalid satellite group '{group}'. Options: {', '.join(TLE_GROUP_URLS)}")

        payload = await self.cache.get_or_fetch(
            f"tle_{group}",
            TLE_TTL,
            lambda: self._fetch_group_payload(group),
            stale_if_error=True,
            disk_filename=f"tle_{group}.json",
        )
        satellites = self._get_parsed_satellites(group, payload)
        return {
            "group": group,
            "count": len(satellites),
            "source": payload.get("source", "unknown"),
            "fetched_at": payload.get("fetched_at", datetime.now(UTC).isoformat()),
            "raw_tle": payload["raw_tle"],
        }

    def _get_parsed_satellites(self, group: str, payload: dict[str, Any]) -> list[EarthSatellite]:
        raw_tle = payload["raw_tle"]
        cached = self._sat_cache.get(group)
        if cached is not None and cached[0] == raw_tle:
            return cached[1]
        satellites = parse_tle_text(raw_tle, self.ts)
        self._sat_cache[group] = (raw_tle, satellites)
        return satellites

    async def _get_iss(self) -> tuple[EarthSatellite, str]:
        payload = await self.cache.get_or_fetch(
            "tle_stations",
            TLE_TTL,
            lambda: self._fetch_group_payload("stations"),
            stale_if_error=True,
            disk_filename="tle_stations.json",
        )
        satellites = self._get_parsed_satellites("stations", payload)
        by_name = {sat.name.upper(): sat for sat in satellites}
        iss = by_name.get("ISS (ZARYA)")
        if iss is None:
            for sat in satellites:
                if getattr(sat.model, "satnum", None) == 25544:
                    iss = sat
                    break
        if iss is None:
            raise RuntimeError("ISS (NORAD 25544) not found in stations TLE data")
        return iss, str(payload.get("source", "unknown"))

    async def get_iss_position(self) -> dict[str, Any]:
        iss, source = await self._get_iss()
        now = datetime.now(UTC)
        t = self.ts.from_datetime(now)

        geocentric = iss.at(t)
        subpoint = wgs84.subpoint(geocentric)
        altitude_km = round(float(subpoint.elevation.km), 2)
        velocity_kms = round(float(np.linalg.norm(geocentric.velocity.km_per_s)), 2)

        return {
            "latitude": float(subpoint.latitude.degrees),
            "longitude": float(subpoint.longitude.degrees),
            "altitude_km": altitude_km,
            "altitude": altitude_km,
            "velocity_kms": velocity_kms,
            "timestamp": now.isoformat(),
            "tle_source": source,
        }

    async def get_iss_track(self) -> dict[str, Any]:
        iss, _ = await self._get_iss()
        now = datetime.now(UTC)
        times = [now + timedelta(minutes=offset_min) for offset_min in range(-45, 48)]
        t_arr = self.ts.from_datetimes(times)

        geocentric = iss.at(t_arr)
        subpoint = wgs84.subpoint(geocentric)
        lats = subpoint.latitude.degrees
        lons = subpoint.longitude.degrees

        segments: list[list[list[float]]] = []
        current_segment: list[list[float]] = []

        for lon, lat in zip(lons, lats, strict=True):
            lon_f = float(lon)
            lat_f = float(lat)
            if not (np.isfinite(lon_f) and np.isfinite(lat_f)):
                continue

            if not current_segment:
                current_segment.append([lon_f, lat_f])
            else:
                prev_lon = current_segment[-1][0]
                if abs(lon_f - prev_lon) > 180:
                    segments.append(current_segment)
                    current_segment = [[lon_f, lat_f]]
                else:
                    current_segment.append([lon_f, lat_f])

        if current_segment:
            segments.append(current_segment)

        return {
            "type": "Feature",
            "geometry": {
                "type": "MultiLineString",
                "coordinates": segments,
            },
            "properties": {
                "name": "ISS Orbit Track",
                "timestamp": now.isoformat(),
            },
        }

    async def get_satellite_group(self, group: str) -> dict[str, Any]:
        if group not in TLE_GROUP_URLS:
            raise ValueError(f"Invalid satellite group '{group}'. Options: {', '.join(TLE_GROUP_URLS)}")

        payload = await self.cache.get_or_fetch(
            f"tle_{group}",
            TLE_TTL,
            lambda: self._fetch_group_payload(group),
            stale_if_error=True,
            disk_filename=f"tle_{group}.json",
        )
        satellites = self._get_parsed_satellites(group, payload)
        t = self.ts.from_datetime(datetime.now(UTC))

        features: list[dict[str, Any]] = []
        for sat in satellites:
            try:
                geocentric = sat.at(t)
                subpoint = wgs84.subpoint(geocentric)
                lat = float(subpoint.latitude.degrees)
                lon = float(subpoint.longitude.degrees)
                alt = float(subpoint.elevation.km)
                if not (np.isfinite(lat) and np.isfinite(lon) and np.isfinite(alt)):
                    continue
                features.append(
                    {
                        "type": "Feature",
                        "geometry": {"type": "Point", "coordinates": [lon, lat]},
                        "properties": {
                            "name": sat.name,
                            "id": int(sat.model.satnum),
                            "altitude_km": round(alt, 2),
                        },
                    }
                )
            except Exception:
                continue

        return {"type": "FeatureCollection", "features": features}
