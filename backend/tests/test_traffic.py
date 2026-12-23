"""Unit tests for multi-provider flight traffic and hybrid maritime AIS services."""

from __future__ import annotations

from pathlib import Path

import httpx
import pytest

from app.cache import TTLCache
from app.services import flights, maritime
from app.services.ais import AISStreamManager


def test_classify_altitude_band() -> None:
    assert flights.classify_altitude_band(None) == "low"
    assert flights.classify_altitude_band(500) == "low"
    assert flights.classify_altitude_band(4500) == "mid"
    assert flights.classify_altitude_band(10500) == "high"


def test_classify_ship_type_and_sanitize_kinematics() -> None:
    assert maritime.classify_ship_type(70) == ("cargo", "Cargo / Container")
    assert maritime.classify_ship_type(81) == ("tanker", "Tanker")
    assert maritime.classify_ship_type(60) == ("passenger", "Passenger / Ferry")
    assert maritime.classify_ship_type(30) == ("special", "Fishing")
    assert maritime.classify_ship_type(52) == ("special", "Tug / Service / Patrol")
    assert maritime.classify_ship_type(37) == ("other", "Sailing / Pleasure")
    assert maritime.classify_ship_type(None) == ("other", "Vessel")

    # ITU sentinels: SOG>=102.2 -> 0.0, COG>=360 -> 0.0, heading=511 -> fallback to COG
    assert maritime.sanitize_ais_kinematics(102.3, 360.0, 511) == (0.0, 0.0, 0.0)
    assert maritime.sanitize_ais_kinematics(12.46, 219.64, 511) == (12.5, 219.6, 219.6)
    assert maritime.sanitize_ais_kinematics(8.0, 180.0, 175.2) == (8.0, 180.0, 175.2)


def test_parse_opensky_filters_ground_and_samples_evenly() -> None:
    states = [
        ["a1", "AIR1 ", "US", 0, 0, -73.9, 40.7, 11000, False, 240.0, 90.0, 0.5],
        ["a2", "GND1 ", "US", 0, 0, -73.8, 40.6, 10, True, 0.0, 0.0, 0.0],
        ["a3", "NULL ", "UK", 0, 0, None, 51.5, 9000, False, 220.0, 180.0, 0.0],
        ["a4", "LOW1 ", "DE", 0, 0, 13.4, 52.5, 1500, False, 110.0, 270.0, -4.0],
    ]
    feats, total = flights._parse_opensky_states(states)
    assert total == 2
    assert len(feats) == 2
    assert feats[0]["properties"]["callsign"] == "AIR1"
    assert feats[0]["properties"]["altitude_band"] == "high"
    assert feats[1]["properties"]["altitude_band"] == "low"


def test_parse_adsb_skips_ground_string_and_dedups() -> None:
    seen: set[str] = set()
    records = [
        {"hex": "abc123", "lat": 40.7, "lon": -74.0, "alt_baro": "ground", "gs": 0},
        {
            "hex": "DEF456",
            "flight": "DAL42 ",
            "lat": 40.8,
            "lon": -73.9,
            "alt_baro": 34000,
            "gs": 460,
            "track": 85.2,
            "baro_rate": 64,
            "t": "A359",
            "r": "N501DN",
        },
        {"hex": "def456", "lat": 40.8, "lon": -73.9, "alt_baro": 34000, "gs": 460},
    ]
    feats = flights._parse_adsb_aircraft(records, "adsb.fi", seen)
    assert len(feats) == 1
    p = feats[0]["properties"]
    assert p["icao24"] == "def456"
    assert p["callsign"] == "DAL42"
    assert p["altitude_ft"] == 34000
    assert p["altitude_band"] == "high"
    assert p["aircraft_type"] == "A359"
    assert p["registration"] == "N501DN"


@pytest.mark.asyncio
async def test_flights_fallback_to_adsb_when_opensky_429(tmp_path: Path) -> None:
    def transport(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "opensky-network.org" in url:
            return httpx.Response(429, text="rate limited")
        if "opendata.adsb.fi" in url:
            return httpx.Response(
                200,
                json={
                    "aircraft": [
                        {
                            "hex": "aaa111",
                            "flight": "BAW1",
                            "lat": 51.5,
                            "lon": -0.1,
                            "alt_baro": 28000,
                            "gs": 430,
                            "track": 270,
                        }
                    ]
                },
            )
        if "api.adsb.lol/v2/mil" in url:
            return httpx.Response(200, json={"ac": []})
        return httpx.Response(404)

    async with httpx.AsyncClient(transport=httpx.MockTransport(transport)) as client:
        cache = TTLCache(cache_dir=tmp_path)
        result = await flights.get_flights(client, cache)

    assert result["type"] == "FeatureCollection"
    assert len(result["features"]) == 1
    assert result["metadata"]["source"] == "adsb.fi"
    assert result["features"][0]["properties"]["altitude_band"] == "mid"


@pytest.mark.asyncio
async def test_maritime_digitraffic_join_and_stale_filter(tmp_path: Path) -> None:
    newest = 1_800_000_000_000
    stale = newest - (3 * 60 * 60 * 1000)

    def transport(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/vessels"):
            return httpx.Response(
                200,
                json=[
                    {
                        "mmsi": 230629000,
                        "name": "BALTIC PRINCESS",
                        "callSign": "OJNL",
                        "shipType": 60,
                        "destination": "STOCKHOLM",
                    }
                ],
            )
        if url.endswith("/locations"):
            return httpx.Response(
                200,
                json={
                    "type": "FeatureCollection",
                    "features": [
                        {
                            "type": "Feature",
                            "geometry": {"type": "Point", "coordinates": [22.1, 59.9]},
                            "properties": {
                                "mmsi": 230629000,
                                "sog": 17.1,
                                "cog": 248.2,
                                "heading": 511,
                                "timestampExternal": newest,
                            },
                        },
                        {
                            "type": "Feature",
                            "geometry": {"type": "Point", "coordinates": [25.0, 60.1]},
                            "properties": {
                                "mmsi": 999999999,
                                "sog": 102.3,
                                "cog": 360.0,
                                "heading": 511,
                                "timestampExternal": stale,
                            },
                        },
                    ],
                },
            )
        return httpx.Response(404)

    async with httpx.AsyncClient(transport=httpx.MockTransport(transport)) as client:
        cache = TTLCache(cache_dir=tmp_path)
        ais = AISStreamManager(api_key="")
        result = await maritime.get_combined_ships(client, cache, ais)

    assert len(result["features"]) == 1
    p = result["features"][0]["properties"]
    assert p["name"] == "BALTIC PRINCESS"
    assert p["category"] == "passenger"
    assert p["heading"] == 248.2  # fell back from sentinel 511 to COG
    assert result["metadata"]["source"] == "digitraffic"
    assert result["metadata"]["aisstream_enabled"] is False


def test_parse_noaa_vos_html_and_ocean_region() -> None:
    sample_html = (
        "<pre>"
        "<span>SHIP 03 41.9 11.3 70 5.7 - - - 1014.0 - 13.5 16.8 12.3 20.4 4</span>"
        "<span>SHIP 02 41.9 11.3 80 6.0 - - - 1013.0 - 13.0 16.5 12.0 20.0 4</span>"
        "<span>SHIP 03 59.9 24.9 90 4.0 - - - 1010.0 - 2.0 3.0 1.0 - -</span>"
        "<span>WDC1234 03 21.3 -157.9 70 4.1 - - - 1016.2 - 27.0 25.5 20.0 - -</span>"
        "</pre>"
    )
    features = maritime.parse_noaa_vos_html(sample_html)
    # Row 2 deduped against row 1; row 3 skipped (Baltic Digitraffic box)
    assert len(features) == 2

    med = features[0]["properties"]
    assert med["name"] == "VOS Merchant Vessel"
    assert med["mmsi"] is None
    assert med["destination"] == "Mediterranean Sea"
    assert med["report_hour_utc"] == "03:00 UTC"
    assert "1014.0 hPa" in med["weather_summary"]
    assert "Air 13.5°C" in med["weather_summary"]
    assert "Sea 16.8°C" in med["weather_summary"]
    assert "Wind 11 kt" in med["weather_summary"]

    pac = features[1]["properties"]
    assert pac["name"] == "WDC1234"
    assert pac["callsign"] == "WDC1234"
    assert pac["destination"] == "North Pacific"
    assert maritime.classify_ocean_region(27.6, -92.0) == "Gulf of Mexico"
    assert maritime.classify_ocean_region(-13.1, 114.2) == "Indian Ocean"
    assert maritime.classify_ocean_region(43.8, -77.0) == "Great Lakes"
