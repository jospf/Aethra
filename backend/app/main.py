"""FastAPI application factory with lifespan-managed async services."""

from __future__ import annotations

import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.cache import TTLCache
from app.config import (
    AISSTREAM_API_KEY,
    APP_VERSION,
    CACHE_DIR,
    DATA_DIR,
    EPHEMERIS_DIR,
    FRONTEND_DIST_DIR,
    USER_AGENT,
)
from app.routers import celestial, health, telemetry
from app.services.ais import AISStreamManager
from app.services.ephemeris import EphemerisService
from app.services.tle import TLEService


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.started_at = time.monotonic()
    app.state.http = httpx.AsyncClient(
        headers={"User-Agent": USER_AGENT},
        timeout=httpx.Timeout(12.0, connect=6.0),
        follow_redirects=True,
    )
    app.state.cache = TTLCache(cache_dir=CACHE_DIR)
    app.state.ephemeris = EphemerisService(EPHEMERIS_DIR)
    app.state.tle = TLEService(
        ts=app.state.ephemeris.ts,
        cache=app.state.cache,
        client=app.state.http,
        data_dir=DATA_DIR,
    )
    app.state.ais = AISStreamManager(api_key=AISSTREAM_API_KEY)

    try:
        yield
    finally:
        await app.state.ais.stop()
        await app.state.http.aclose()


def create_app() -> FastAPI:
    application = FastAPI(
        title="Aethra API",
        version=APP_VERSION,
        lifespan=lifespan,
    )

    application.include_router(health.router)
    application.include_router(celestial.router)
    application.include_router(telemetry.router)

    if FRONTEND_DIST_DIR.exists():
        application.mount(
            "/",
            StaticFiles(directory=str(FRONTEND_DIST_DIR), html=True),
            name="frontend",
        )
    else:
        @application.get("/")
        def read_root() -> dict[str, str]:
            return {"message": "Aethra Backend Online", "version": APP_VERSION}

    return application


app = create_app()
