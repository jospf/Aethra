"""Skyfield ephemeris service anchored to EPHEMERIS_DIR."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from skyfield import almanac
from skyfield.api import Loader, wgs84
from skyfield.framelib import ecliptic_frame

MOON_PHASES = [
    "moon-new-moon",         # 0
    "moon-waxing-crescent",  # 1
    "moon-first-quarter",    # 2
    "moon-waxing-gibbous",   # 3
    "moon-full-moon",        # 4
    "moon-waning-gibbous",   # 5
    "moon-last-quarter",     # 6
    "moon-waning-crescent",  # 7
]


class EphemerisService:
    """Computes celestial subpoints and lunar phase telemetry."""

    def __init__(self, ephemeris_dir: Path) -> None:
        self.loader = Loader(str(ephemeris_dir))
        self.ts = self.loader.timescale()
        self.ephemeris = self.loader("de421.bsp")
        self.earth = self.ephemeris["earth"]
        self.sun = self.ephemeris["sun"]
        self.moon = self.ephemeris["moon"]

    def get_moon_telemetry(self) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        t = self.ts.from_datetime(now)

        earth_at = self.earth.at(t)
        moon_obs = earth_at.observe(self.moon)
        subpoint = wgs84.subpoint(moon_obs)

        _, sun_lon, _ = earth_at.observe(self.sun).apparent().frame_latlon(ecliptic_frame)
        _, moon_lon, _ = moon_obs.apparent().frame_latlon(ecliptic_frame)

        phase_angle = float((moon_lon.degrees - sun_lon.degrees) % 360.0)
        phase_idx = int((phase_angle + 22.5) / 45.0) % 8
        phase_name = MOON_PHASES[phase_idx]

        illumination = float(almanac.fraction_illuminated(self.ephemeris, "moon", t))

        return {
            "latitude": float(subpoint.latitude.degrees),
            "longitude": float(subpoint.longitude.degrees),
            "phase_name": phase_name,
            "illumination": illumination,
            "phase_angle": phase_angle,
            "timestamp": now.isoformat(),
        }
