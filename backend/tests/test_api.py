"""Deterministic API tests for Aethra FastAPI gateway."""

from __future__ import annotations

import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.cache import TTLCache  # noqa: E402
from app.main import create_app  # noqa: E402

SAMPLE_ISS_TLE = (
    "ISS (ZARYA)\n"
    "1 25544U 98067A   26355.96305320  .00003915  00000+0  76697-4 0  9995\n"
    "2 25544  51.6326  90.7088 0006854 153.8566 206.2770 15.49944934600860\n"
)

SAMPLE_HUBBLE_TLE = (
    "HST\n"
    "1 20580U 90037B   26357.02635352  .00002228  00000+0  61436-4 0  9990\n"
    "2 20580  28.4716 228.0377 0002373  83.4559 276.6308 15.32674273817551\n"
)

SAMPLE_GVP_RSS = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>GVP Weekly Volcanic Activity Report</title>
    <item>
      <title>Kilauea (United States) - Ongoing eruption</title>
    </item>
  </channel>
</rss>
"""


def _mock_transport(request: httpx.Request) -> httpx.Response:
    url = str(request.url)

    if "CATNR=20580" in url:
        return httpx.Response(200, text=SAMPLE_HUBBLE_TLE)
    if "celestrak.org" in url:
        return httpx.Response(200, text=SAMPLE_ISS_TLE)
    if "planetary_k_index_1m.json" in url:
        return httpx.Response(
            200,
            json=[{"time_tag": "2026-12-22T21:44:00", "kp_index": 3, "estimated_kp": 3.33}],
        )
    if "noaa-planetary-k-index.json" in url:
        return httpx.Response(
            200,
            json=[
                {"time_tag": "2026-12-22T15:00:00", "Kp": 2.67},
                {"time_tag": "2026-12-22T18:00:00", "Kp": 3.33},
            ],
        )
    if "solar-wind-speed.json" in url:
        return httpx.Response(200, json=[{"proton_speed": 412, "time_tag": "2026-12-22T21:43:00Z"}])
    if "solar-wind-mag-field.json" in url:
        return httpx.Response(200, json=[{"bt": 6.5, "bz_gsm": -2.1, "time_tag": "2026-12-22T21:43:00Z"}])
    if "xray-flares-latest.json" in url:
        return httpx.Response(200, json=[{"current_class": "C1.8", "max_class": "C4.2"}])
    if "xrays-6-hour.json" in url:
        return httpx.Response(
            200,
            json=[
                {"time_tag": "2026-12-22T18:00:00Z", "energy": "0.1-0.8nm", "flux": 1.2e-6},
                {"time_tag": "2026-12-22T21:00:00Z", "energy": "0.1-0.8nm", "flux": 1.8e-6},
            ],
        )
    if "sdo.gsfc.nasa.gov" in url:
        return httpx.Response(
            200,
            content=b"\xff\xd8\xff\xe0fakejpeg",
            headers={"content-type": "image/jpeg"},
        )
    if "eonet.gsfc.nasa.gov" in url:
        return httpx.Response(
            200,
            json={
                "events": [
                    {
                        "id": "EONET_999",
                        "title": "Test Wildfire, California",
                        "sources": [{"id": "IRWIN", "url": "https://example.com/fire/999"}],
                        "geometry": [
                            {
                                "type": "Point",
                                "coordinates": [-120.5, 38.2],
                                "date": "2026-12-23T12:00:00Z",
                                "magnitudeValue": 1450.0,
                                "magnitudeUnit": "acres",
                            }
                        ],
                    }
                ]
            },
            headers={"content-type": "application/rss+xml; charset=utf-8"},
        )
    if "ovation_aurora_latest.json" in url:
        return httpx.Response(200, json={"coordinates": [[10, 65, 0], [15, 68, 42], [-20, 70, 88]]})
    if "earthquake.usgs.gov" in url:
        return httpx.Response(
            200,
            json={
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "id": "eq1",
                        "geometry": {"type": "Point", "coordinates": [-155.3, 19.4, 5.0]},
                        "properties": {"mag": 4.5, "place": "Hawaii", "time": 1797970000000},
                    }
                ],
            },
        )
    if "WeeklyVolcanoRSS.xml" in url:
        return httpx.Response(200, text=SAMPLE_GVP_RSS)
    if "weather-maps.json" in url:
        return httpx.Response(
            200,
            json={
                "generated": 1797976000,
                "host": "https://tilecache.rainviewer.com",
                "radar": {
                    "past": [{"time": 1797975400, "path": "/v2/radar/12345"}],
                    "nowcast": [{"time": 1797976000, "path": "/v2/radar/12346"}],
                },
                "satellite": {
                    "infrared": [{"time": 1797975400, "path": "/v2/satellite/ir1"}],
                },
            },
        )
    if "meri.digitraffic.fi/api/ais/v1/vessels" in url:
        return httpx.Response(200, json=[])
    if "meri.digitraffic.fi/api/ais/v1/locations" in url:
        return httpx.Response(200, json={"type": "FeatureCollection", "features": []})
    if "ndbc.noaa.gov/ship_obs.php" in url:
        return httpx.Response(
            200,
            text=(
                "<span>SHIP     03  21.3 -157.9   70   4.1     -     -     - 1016.2"
                "     -  27.0  25.5  20.0     -    -     -     -      -     -     -"
                "      -  ---- -----</span>"
            ),
        )
    if "opensky-network.org" in url:
        return httpx.Response(
            200,
            json={
                "states": [
                    ["abc001", "UAL123 ", "US", 0, 0, -73.9, 40.7, 10000, False, 250.0, 90.0, 0.0]
                ]
            },
        )
    return httpx.Response(404, json={"detail": f"Unhandled mock URL: {url}"})


@pytest.fixture()
def client(tmp_path: Path):
    application = create_app()
    with TestClient(application) as test_client:
        mock_http = httpx.AsyncClient(transport=httpx.MockTransport(_mock_transport))
        old_http = application.state.http
        application.state.http = mock_http
        application.state.tle.client = mock_http
        application.state.cache = TTLCache(cache_dir=tmp_path)
        application.state.tle.cache = application.state.cache
        application.state.ais.api_key = ""
        try:
            yield test_client
        finally:
            import asyncio

            asyncio.run(mock_http.aclose())
            application.state.http = old_http


def test_health_and_status(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "healthy"}

    status = client.get("/api/status")
    assert status.status_code == 200
    body = status.json()
    assert body["status"] == "online"
    assert "uptime_seconds" in body
    assert "ais" in body
    assert "feeds" in body


def test_moon_endpoint(client: TestClient) -> None:
    res = client.get("/api/moon")
    assert res.status_code == 200
    data = res.json()
    assert -90 <= data["latitude"] <= 90
    assert -180 <= data["longitude"] <= 180
    assert data["phase_name"].startswith("moon-")
    assert 0 <= data["illumination"] <= 1


def test_iss_position_and_track(client: TestClient) -> None:
    res = client.get("/api/iss")
    assert res.status_code == 200
    data = res.json()
    assert -90 <= data["latitude"] <= 90
    assert -180 <= data["longitude"] <= 180
    assert data["altitude_km"] > 300
    assert data["altitude"] == data["altitude_km"]
    assert data["velocity_kms"] > 7.0

    track_res = client.get("/api/iss/track")
    assert track_res.status_code == 200
    track = track_res.json()
    assert track["type"] == "Feature"
    assert track["geometry"]["type"] == "MultiLineString"
    assert len(track["geometry"]["coordinates"]) >= 1


def test_tle_endpoint_and_invalid_group(client: TestClient) -> None:
    res = client.get("/api/tle/stations")
    assert res.status_code == 200
    data = res.json()
    assert data["group"] == "stations"
    assert data["count"] == 1
    assert "ISS (ZARYA)" in data["raw_tle"]

    hubble = client.get("/api/tle/hubble")
    assert hubble.status_code == 200
    hubble_data = hubble.json()
    assert hubble_data["group"] == "hubble"
    assert hubble_data["count"] == 1
    assert "HST" in hubble_data["raw_tle"]

    bad = client.get("/api/tle/unknown")
    assert bad.status_code == 400


def test_space_weather_endpoint(client: TestClient) -> None:
    res = client.get("/api/space-weather")
    assert res.status_code == 200
    data = res.json()
    assert data["kp_index"] == 3.33
    assert data["solar_wind_speed"] == 412.0
    assert data["bt"] == 6.5
    assert data["bz_gsm"] == -2.1
    assert data["solar_flare_class"] == "C1.8"
    assert data["xray_flux"] == pytest.approx(1.8e-6)
    assert len(data["kp_history"]) == 2
    assert len(data["xray_history"]) == 2
    assert data["solar_disk_urls"]["193"] == "/api/space-weather/solar-disk?channel=193"
    assert data["geomagnetic_storm_level"] == "Nominal"
    assert data["is_simulated"] is False

    disk = client.get("/api/space-weather/solar-disk?channel=193")
    assert disk.status_code == 200
    assert disk.headers["content-type"].startswith("image/jpeg")
    assert len(disk.content) > 0


def test_earth_feeds_endpoints(client: TestClient) -> None:
    aurora = client.get("/api/aurora")
    assert aurora.status_code == 200
    assert aurora.json()["type"] == "FeatureCollection"
    assert len(aurora.json()["features"]) == 2  # intensity 0 filtered out

    quakes = client.get("/api/earthquakes")
    assert quakes.status_code == 200
    assert len(quakes.json()["features"]) == 1

    volcanoes = client.get("/api/volcanoes")
    assert volcanoes.status_code == 200
    assert volcanoes.json()["type"] == "FeatureCollection"
    assert len(volcanoes.json()["features"]) > 0

    wildfires = client.get("/api/wildfires")
    assert wildfires.status_code == 200
    wf_data = wildfires.json()
    assert wf_data["type"] == "FeatureCollection"
    assert len(wf_data["features"]) == 1
    assert wf_data["features"][0]["properties"]["title"] == "Test Wildfire, California"
    assert wf_data["features"][0]["properties"]["magnitude_value"] == 1450.0

    radar = client.get("/api/weather/radar")
    assert radar.status_code == 200
    radar_data = radar.json()
    assert radar_data["radarPath"] == "/v2/radar/12345"
    assert radar_data["infraredPath"] == "/v2/satellite/ir1"
    assert len(radar_data["nowcastFrames"]) == 1

    ships = client.get("/api/ships")
    assert ships.status_code == 200
    assert ships.json()["type"] == "FeatureCollection"
    assert "metadata" in ships.json()

    flights_res = client.get("/api/flights")
    assert flights_res.status_code == 200
    assert flights_res.json()["type"] == "FeatureCollection"
    assert len(flights_res.json()["features"]) == 1
    assert flights_res.json()["metadata"]["source"] == "opensky"
