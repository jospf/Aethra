"""Lazy, on-demand AisStream.io WebSocket manager with periodic pruning."""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any

import websockets

from app.config import (
    AIS_IDLE_TIMEOUT_SECONDS,
    AIS_MAX_SHIPS,
    AIS_PRUNE_INTERVAL_SECONDS,
    AIS_STALE_SECONDS,
)

logger = logging.getLogger(__name__)

AISSTREAM_WS_URL = "wss://stream.aisstream.io/v0/stream"


class AISStreamManager:
    """Manages an optional AisStream.io connection that disconnects when idle."""

    def __init__(self, api_key: str) -> None:
        self.api_key = api_key
        self._ships: dict[int, dict[str, Any]] = {}
        self._task: asyncio.Task[None] | None = None
        self._prune_task: asyncio.Task[None] | None = None
        self._connected = False
        self._last_demand = 0.0
        self._stopping = False

    @property
    def enabled(self) -> bool:
        return bool(self.api_key)

    @property
    def active(self) -> bool:
        return self._task is not None and not self._task.done()

    def touch(self) -> None:
        """Signal that a client requested maritime data; lazily connects if enabled."""
        if not self.enabled or self._stopping:
            return
        self._last_demand = time.monotonic()
        if not self.active:
            self._task = asyncio.create_task(self._run_loop())
        if self._prune_task is None or self._prune_task.done():
            self._prune_task = asyncio.create_task(self._prune_loop())

    async def stop(self) -> None:
        self._stopping = True
        self._connected = False
        for task in (self._task, self._prune_task):
            if task is not None and not task.done():
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass
        self._task = None
        self._prune_task = None

    def _prune_stale(self) -> None:
        now = time.time()
        cutoff = now - AIS_STALE_SECONDS
        stale_keys = [mmsi for mmsi, data in self._ships.items() if data.get("timestamp", 0) < cutoff]
        for mmsi in stale_keys:
            self._ships.pop(mmsi, None)

        if len(self._ships) > AIS_MAX_SHIPS:
            newest = sorted(
                self._ships.items(),
                key=lambda item: item[1].get("timestamp", 0),
                reverse=True,
            )[:AIS_MAX_SHIPS]
            self._ships = dict(newest)

    async def _prune_loop(self) -> None:
        while not self._stopping:
            await asyncio.sleep(AIS_PRUNE_INTERVAL_SECONDS)
            self._prune_stale()
            idle_for = time.monotonic() - self._last_demand
            if idle_for > AIS_IDLE_TIMEOUT_SECONDS:
                logger.info("AISStream idle for %.0fs; disconnecting until next demand", idle_for)
                if self._task is not None and not self._task.done():
                    self._task.cancel()
                break

    async def _run_loop(self) -> None:
        subscription_message = {
            "APIKey": self.api_key,
            "BoundingBoxes": [[[-90, -180], [90, 180]]],
            "FilterMessageTypes": ["PositionReport", "ShipStaticData"],
            "FilterShipMMSI": [],
        }

        while not self._stopping:
            idle_for = time.monotonic() - self._last_demand
            if idle_for > AIS_IDLE_TIMEOUT_SECONDS:
                break

            try:
                async with websockets.connect(AISSTREAM_WS_URL) as websocket:
                    await websocket.send(json.dumps(subscription_message))
                    self._connected = True
                    logger.info("Connected to AisStream.io WebSocket")

                    async for message_json in websocket:
                        idle = (time.monotonic() - self._last_demand) > AIS_IDLE_TIMEOUT_SECONDS
                        if self._stopping or idle:
                            break
                        self._handle_message(message_json)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                self._connected = False
                logger.warning("AisStream WebSocket error: %s; reconnecting in 10s", exc)
                await asyncio.sleep(10)
            finally:
                self._connected = False

    def _handle_message(self, message_json: str) -> None:
        try:
            message = json.loads(message_json)
            msg_type = message.get("MessageType")
            now = time.time()

            if msg_type == "PositionReport":
                report = message["Message"]["PositionReport"]
                mmsi = report["UserID"]
                entry = self._ships.setdefault(mmsi, {})
                entry.update(
                    {
                        "mmsi": mmsi,
                        "lat": report["Latitude"],
                        "lon": report["Longitude"],
                        "sog": report.get("Sog", 0),
                        "cog": report.get("Cog", 0),
                        "true_heading": report.get("TrueHeading"),
                        "timestamp": now,
                    }
                )
            elif msg_type == "ShipStaticData":
                report = message["Message"]["ShipStaticData"]
                mmsi = report["UserID"]
                entry = self._ships.setdefault(mmsi, {})
                entry.update(
                    {
                        "name": report.get("Name", "Unknown").strip(),
                        "ship_type": report.get("Type", 0),
                        "callsign": report.get("CallSign", "").strip(),
                        "destination": report.get("Destination", "").strip(),
                        "timestamp": now,
                    }
                )
        except Exception:
            # Ignore malformed frames
            return

    def get_features_by_mmsi(self) -> dict[int, dict[str, Any]]:
        from app.services.maritime import classify_ship_type, sanitize_ais_kinematics

        self.touch()
        cutoff = time.time() - AIS_STALE_SECONDS
        features: dict[int, dict[str, Any]] = {}
        for data in list(self._ships.values()):
            if data.get("timestamp", 0) < cutoff:
                continue
            if "lat" not in data or "lon" not in data:
                continue
            mmsi = int(data["mmsi"])
            ship_type = data.get("ship_type", 0)
            category, type_label = classify_ship_type(ship_type)
            clean_sog, clean_cog, clean_heading = sanitize_ais_kinematics(
                data.get("sog"),
                data.get("cog"),
                data.get("true_heading"),
            )
            features[mmsi] = {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [data["lon"], data["lat"]]},
                "properties": {
                    "mmsi": mmsi,
                    "name": data.get("name") or f"MMSI {mmsi}",
                    "callsign": data.get("callsign") or None,
                    "type": ship_type,
                    "category": category,
                    "type_label": type_label,
                    "speed": clean_sog,
                    "course": clean_cog,
                    "heading": clean_heading,
                    "destination": data.get("destination") or "Unknown",
                    "source": "aisstream",
                },
            }
        return features

    def get_geojson(self) -> dict[str, Any]:
        return {"type": "FeatureCollection", "features": list(self.get_features_by_mmsi().values())}

    def get_status(self) -> dict[str, Any]:
        return {
            "enabled": self.enabled,
            "connected": self._connected,
            "active": self.active,
            "tracked_ships": len(self._ships),
        }
