"""Configuration constants and filesystem paths anchored to backend root."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

APP_VERSION = "2.2.0"

# Always anchor to backend/ (or /app in Docker) regardless of working directory.
BACKEND_ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIST_DIR = BACKEND_ROOT / "dist"
EPHEMERIS_DIR = BACKEND_ROOT
DATA_DIR = BACKEND_ROOT / "data"
CACHE_DIR = Path(os.getenv("AETHRA_CACHE_DIR", str(BACKEND_ROOT / ".cache")))

USER_AGENT = f"Aethra/{APP_VERSION} (+https://github.com/jospf/Aethra)"

# Upstream cache TTLs (seconds)
TLE_TTL = 21600                 # 6 hours (CelesTrak rate-limit friendly)
VOLCANOES_TTL = 1800            # 30 minutes
WILDFIRES_TTL = 900             # 15 minutes
SOLAR_DISK_TTL = 600            # 10 minutes
AURORA_TTL = 600                # 10 minutes
WEATHER_TTL = 300               # 5 minutes
EARTHQUAKES_TTL = 180           # 3 minutes
SPACE_WEATHER_TTL = 180         # 3 minutes
FLIGHTS_TTL = 20                # 20 seconds (legacy default)
FLIGHTS_AUTH_TTL = 20           # 20 seconds when authenticated
FLIGHTS_ANON_TTL = 90           # 90 seconds anonymous (OpenSky keyless budget friendly)
MARITIME_LOCATIONS_TTL = 60     # 60 seconds for Digitraffic live positions
MARITIME_VESSELS_TTL = 900      # 15 minutes for Digitraffic vessel metadata
MARITIME_VOS_TTL = 300          # 5 minutes for NOAA NDBC global VOS ship reports

# AISStream settings
AIS_IDLE_TIMEOUT_SECONDS = 300
AIS_STALE_SECONDS = 600
AIS_MAX_SHIPS = 3000
AIS_PRUNE_INTERVAL_SECONDS = 30

AISSTREAM_API_KEY = os.getenv("AISSTREAM_API_KEY", "").strip()
OPENSKY_CLIENT_ID = os.getenv("OPENSKY_CLIENT_ID", "").strip()
OPENSKY_CLIENT_SECRET = os.getenv("OPENSKY_CLIENT_SECRET", "").strip()
OPENSKY_USERNAME = os.getenv("OPENSKY_USERNAME", "").strip()
OPENSKY_PASSWORD = os.getenv("OPENSKY_PASSWORD", "").strip()
AIRPLANES_LIVE_API_KEY = os.getenv("AIRPLANES_LIVE_API_KEY", "").strip()
