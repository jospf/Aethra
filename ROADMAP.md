# Aethra Roadmap & Architectural Plan

Aethra is an ambient, Geochron 4K-inspired geospatial dashboard rendering real-time light, shadow, orbital mechanics, and global telemetry. Its primary targets are low-power always-on displays (**Raspberry Pi kiosks**, **Smart TV / Fire TV Silk browsers**) and **desktop HUD monitors**.

This document records the codebase audit, tech-stack decisions, phased refactoring plan, and prioritized feature roadmap.

---

## 1. Codebase Audit Findings

### A. Frontend Performance & Memory Bottlenecks (Critical for Pi & Fire TV)
1. **Dual WebGL Map Instances**: `frontend/src/components/Map.jsx` mounts **two full MapLibre GL instances** (`mapBottom` and `mapTop`), duplicating every GeoJSON source, vector layer, and procedural canvas icon across both maps while keeping `mapTop` alive at `opacity: 0` even when Day/Night Mode is off.
2. **Per-Frame DOM `clip-path` & React Re-Render Thrashing**:
   - `updateClipPath` projects a 540+ vertex polygon and serializes a large CSS `clip-path: polygon(...)` string on **every WebGL `render` event**.
   - `updateClocks` and `updateIdlDays` call React `setState` inside `map.on('render')`. Combined with the 60fps `requestAnimationFrame` earthquake pulse loop, the entire 1,573-line `Map` component re-renders **60 times per second**.
3. **Unconditional Background Polling & Eager Bundle Weight**:
   - Hooks polled continuously regardless of whether their layer toggles were active.
   - `frontend/src/data/cables.json` (2.0 MB) is statically imported into the main JS bundle even when Submarine Cables is disabled.

### B. Concrete Bugs Discovered
- **`Alt: NaN km` in ISS Ticker**: `Ticker.jsx` read `issData.altitude`, while `/api/iss` only returned `latitude` and `longitude`. Its truthy guard (`issData.latitude && issData.longitude`) also hid the ticker item at `0°` lat/lon.
- **Fabricated Space Weather Values**: `useSpaceWeather.js` fetched NOAA's Kp index but fabricated `solarWindSpeed` and `solarFlare` using a sine-wave formula instead of NOAA's live solar wind summary and GOES X-ray flare feeds.
- **11-Month-Stale `backend/stations.txt` TLE Bug**: Skyfield's `load.tle_file(url)` caches to disk indefinitely without `reload=True`, so the committed `backend/stations.txt` froze ISS orbital elements at January 2026 forever.
- **Frozen 24-Hour Earthquake Pulse Filter**: `twentyFourHoursAgo` in `Map.jsx` was computed once at initial map load and never refreshed on always-on displays.
- **Fragile Timezone Math**: `ClockWidget.jsx` re-parsed `new Date(time.toLocaleString('en-US', ...))` with a separate `setInterval` per card; floating meridian clocks mixed `getTimezoneOffset()` with `.getHours()` (vulnerable to DST transition errors).
- **Minor Typo**: `useWeather.js` contained `await await response.json()`.

### C. Backend Rate-Limiting & DevOps Debt
- **Upstream Rate Limiting**: `/api/iss`, `/api/iss/track`, and `/api/satellites/{group}` hit CelesTrak inside request handlers (`http://` instead of `https://`, no TTL caching); `/api/volcanoes` parsed the Smithsonian RSS feed synchronously on every request; `/api/flights` hit OpenSky uncached.
- **Deprecated APIs & Unpinned Deps**: Deprecated `@app.on_event("startup")`, `datetime.utcnow()`, sync `requests` in FastAPI, and unpinned `requirements.txt`.
- **Maintainability**: Monolithic `Map.jsx` (1,573 lines), 22 drilled props in `Sidebar.jsx`, `!important` Tailwind-chain CSS overrides for TV Mode, and EOL base images in dev Dockerfiles (`python:3.9-slim`, `node:18-alpine`).
- **Repo Hygiene**: Missing root `LICENSE` (only existed in `legacy/`), missing `.dockerignore`, self-ignoring `.gitignore`, duplicate legacy assets, and stray `backend/gp.php`.

---

## 2. Tech Stack Decisions

**Verdict: Keep the single-container Vite SPA + FastAPI topology.** Do **not** rewrite into Next.js/SSR, microservices, or CesiumJS—a lightweight SPA served by FastAPI is ideal for Docker, Raspberry Pi, and TV browsers.

| Layer | Current | Target | Rationale |
| :--- | :--- | :--- | :--- |
| **Frontend Core** | React 18 + Vite 5 (JS) | **React 18/19 + Vite 6 + TypeScript** | Incremental `.ts`/`.tsx` catches API/schema mismatches (like `issData.altitude`) at compile time. |
| **Map Engine** | MapLibre GL v4 (dual instance) | **MapLibre GL v5 (single WebGL context)** | Adds native 3D Globe projection + atmosphere while staying light on Pi/TV GPUs. |
| **Client State** | 22 drilled `useState` props | **Zustand** (`persist` + URL sync) | Minimal bundle (~1.5 KB), persists user configuration, isolates map canvas from HUD re-renders. |
| **Data Fetching** | Custom `setInterval` hooks | **Gated hooks → TanStack Query + SSE** | Stops polling hidden layers, adds retry/backoff, surfaces freshness metadata. |
| **Orbital Math** | Server-polled every 10s per client | **Hybrid: Backend TLE Cache + Client `satellite.js` Web Worker** | Backend fetches TLEs every 6h (no IP bans); worker propagates constellations smoothly offline at 1–30 Hz. |
| **Backend** | Single-file FastAPI + sync `requests` | **Modular FastAPI + `httpx` + async TTL cache + Pydantic v2** | Singleflight upstream caching, disk fallback, graceful offline degradation, non-blocking I/O. |
| **Testing & CI** | None | **Pytest + Vitest + Ruff + ESLint in GitHub Actions** | Gates GHCR multi-arch `:latest` builds on automated tests and lint checks. |

---

## 3. Phased Refactoring Plan

### Phase 0: Immediate Bug Fixes & Repository Hygiene
- [x] Bookmark legacy v1 codebase with local git tag `legacy-v1` and remove `legacy/` directory.
- [x] Promote `legacy/LICENSE` to root `LICENSE` and copy `assets/sun.png` to `frontend/public/assets/sun.png`.
- [x] Move `backend/volcanoes.json` → `backend/data/volcanoes.json` and `backend/stations.txt` → `backend/data/seed_stations.tle` (offline seed only); remove stray `backend/gp.php`.
- [x] Clean up `.gitignore` (remove self-ignore, add `.venv`, `.cache`, `tle_*.txt`, `frontend/dist`, `backend/dist`), add `.dockerignore`, and add `.env.example`.
- [x] Pin `backend/requirements.txt` version bounds and add `backend/requirements-dev.txt`.
- [x] Unify dev Dockerfiles on `python:3.12-slim` and `node:22-alpine` (`EXPOSE 3000`) and align `docker-compose.yml`.
- [x] Fix `Alt: NaN km` and `0°` coordinate guard in `Ticker.jsx` + return `altitude_km`/`altitude`/`velocity_kms` from `/api/iss`.
- [x] Replace fabricated solar wind and solar flare math with live NOAA SWPC summary & GOES X-ray endpoints (clearly flagging any offline fallback as `EST`).
- [x] Fix `ClockWidget.jsx` (`Intl.DateTimeFormat`, shared 1 Hz tick from `App.jsx`) and floating meridian clock UTC math in `Map.jsx`.
- [x] Fix frozen 24-hour earthquake pulse filter in `Map.jsx` and `await await` typo in `useWeather.js`.
- [x] Gate frontend polling hooks behind `enabled` flags so hidden layers stop polling.
- [x] Wire the header `"System Online"` badge to live `/api/status`.

### Phase 1: Modular Async FastAPI Gateway & Smart Caching
- [x] Split `backend/main.py` into `backend/app/{main.py, config.py, cache.py, schemas.py, routers/, services/}` using FastAPI `lifespan` (keeping `backend/main.py` as a backwards-compatible entrypoint).
- [x] Implement async singleflight `TTLCache` with atomic disk persistence and `stale_if_error` fallback.
- [x] Fix Skyfield working-directory & stale TLE bugs using `Loader(str(EPHEMERIS_DIR))` and HTTP-fetched TLEs parsed into cached `EarthSatellite` objects (6h TTL + `wheretheiss.at` secondary fallback + offline seed fallback).
- [x] Proxy and cache NOAA Space Weather, NOAA Aurora (pre-converted to GeoJSON), USGS Earthquakes, GVP Volcanoes (async RSS), RainViewer Radar (+ IR/nowcast metadata), and OpenSky Flights (optional auth + bbox).
- [x] Encapsulate `AISStreamManager` with lazy on-demand WebSocket connection (idle disconnect after 300s) and periodic pruning every 30s.
- [x] Add `GET /api/status` (cache/feed health + uptime + AIS status), `GET /api/tle/{group}`, and `GET /api/stream` (SSE telemetry stream).
- [x] Add deterministic `pytest` suite (`backend/tests/test_cache.py`, `backend/tests/test_api.py`).

### Phase 2: Single-WebGL Map Engine & Frontend Decomposition
- [x] Collapse `mapBottom` + `mapTop` into a single **MapLibre GL v5** instance.
- [x] Implement Day/Night Mode differential rendering inside one WebGL context (smooth twilight feathering via masked raster layer or custom shader).
- [x] Lazy-load `cables.json` and `timezones.json` only when enabled; move `visibleClocks` / `idlDays` updates out of React `setState` in `map.on('render')` into lightweight DOM refs (`translate3d`).
- [x] Split `Map.jsx` into a declarative plugin layer registry (`src/layers/{terminator,cityLights,sunMoon,satellites,precipitation,aurora,earthquakes,volcanoes,flights,ships,cables,timezones,dateLine}/`).
- [x] Introduce persisted **Zustand** store (`useDashboardStore`) with URL parameter sync to remove prop drilling.
- [x] Replace `!important` Tailwind-chain TV-mode CSS overrides with root `rem` scaling (`html.tv-mode`) and spatial D-pad/keyboard focus management.
- [x] Move orbital propagation for ISS, Tiangong, GPS, Iridium, and Starlink into a client-side **`satellite.js` Web Worker** fed by `/api/tle/{group}`.

### Phase 3: TypeScript, Testing & CI Hardening
- [ ] Migrate utils, API types, store, hooks, and components incrementally to TypeScript.
- [ ] Add `vitest` tests for terminator geometry, timezone clocks, stardate math, and Zustand store slices.
- [ ] Add `ruff`, `pytest`, `eslint`, `tsc --noEmit`, and `vite build` gates to `.github/workflows/deploy.yml` before pushing multi-arch GHCR images.

---

## 4. Additional Feature Roadmap

### Tier 1: Authentic Geochron & Astronomical Features
1. **2D Geochron ↔ 3D Globe Toggle** (MapLibre GL v5 `globe` projection with atmospheric glow and optional slow auto-rotation).
2. **Subsolar Point, Graduated Twilight & Solar Analemma** (live Sun marker using `/assets/sun.png`, Civil `-6°` / Nautical `-12°` / Astronomical `-18°` twilight bands, optional figure-8 analemma).
3. **Home Location Pin & Local Sky Card** (sunrise/sunset, golden hour, moonrise/moonset, countdown to next visible overhead ISS pass).
4. **Time Machine Scrubber & Eclipses** (play/scrub seasonal terminator shifts, orbital tracks, and solar/lunar eclipse paths).

### Tier 2: Revived & Expanded Live Earth/Space Telemetry
5. **Interactive Map Inspection Cards** (click or D-pad-select earthquakes, volcanoes, ships, flights, cables, or satellites for glassmorphic telemetry cards).
6. **Expanded Satellite Constellations** (Tiangong/CSS, Hubble, GPS, Iridium, Starlink with ground footprint circles and WebGL point-cloud rendering).
7. **Revived Flight Traffic** (`api.airplanes.live` / `adsb.lol` primary/fallback alongside authenticated cached OpenSky with viewport filtering).
8. **New Planetary Layers** (NASA EONET/FIRMS active wildfires, animated RainViewer radar loop + IR satellite cloud cover, severe alert banner for M6.0+ quakes / tsunami advisories / G3+ geomagnetic storms).
9. **Expanded Space Weather Panel** (real DSCOVR solar wind speed/`Bt`/`Bz`, Kp sparkline, GOES X-ray flux, live NASA SDO / NOAA SUVI solar disk thumbnail).

### Tier 3: Wall-Display, Raspberry Pi & Smart TV Experience
10. **Dashboard Presets ("Scenes") & Kiosk Auto-Tour** (*Classic Geochron*, *Orbital Command*, *Dynamic Earth*, *Maritime & Aviation* with optional timed cycling).
11. **Zero-Touch URL Config** (e.g., `?scene=geochron&tv=1&kiosk=1&tz=UTC,America/Chicago` for headless kiosk boots).
12. **Searchable Full IANA World Clock Picker & 12h/24h Toggle** (`Intl.supportedValuesOf('timeZone')` with custom city labels).
13. **OLED Burn-In Protection & Night Schedule** (subtle HUD pixel-shift, auto-hiding controls, scheduled night dimming).
14. **Live Feed Health Popover** (click the status badge to inspect per-feed freshness, cache age, and AIS connection state from `/api/status`).
