import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type {
    ClockSettings,
    FocusLocation,
    HomeLocation,
    LayerKey,
    LayerVisibilityState,
    MapProjectionId,
    MapStyleId,
    SceneId
} from '../types/telemetry';
import { getScenePreset } from '../utils/scenes';
import { isValidIanaTimezone } from '../utils/timezones';

const VALID_STYLES = new Set<MapStyleId>(['satellite', 'dark', 'light', 'grey']);
const DEFAULT_TIMEZONES: string[] = [
    'UTC',
    'America/New_York',
    'America/Los_Angeles',
    'Europe/London',
    'Asia/Tokyo',
    'Australia/Sydney'
];

export const DEFAULT_LAYERS: LayerVisibilityState = {
    night: true,
    cityLights: false,
    moon: true,
    sun: false,
    iss: false,
    issTrack: false,
    tiangong: false,
    hubble: false,
    satFootprints: true,
    gps: false,
    iridium: false,
    starlink: false,
    precipitation: false,
    cloudCover: false,
    aurora: false,
    earthquakes: false,
    volcanoes: false,
    wildfires: false,
    ships: false,
    flights: false,
    cables: false
};

const VALID_LAYER_KEYS = new Set<string>(Object.keys(DEFAULT_LAYERS));

function createSafeStorage(): StateStorage {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        return window.localStorage;
    }
    const memory = new Map<string, string>();
    return {
        getItem: (name: string) => memory.get(name) ?? null,
        setItem: (name: string, value: string) => {
            memory.set(name, value);
        },
        removeItem: (name: string) => {
            memory.delete(name);
        }
    };
}

function detectInitialTvMode(): boolean {
    if (typeof window === 'undefined') return false;
    try {
        const legacy = window.localStorage?.getItem('tvMode');
        if (legacy === 'true' || legacy === 'false') {
            return legacy === 'true';
        }
    } catch {
        // ignore storage errors
    }
    const ua = (typeof navigator !== 'undefined' ? navigator.userAgent : '').toLowerCase();
    return (
        ua.includes('smarttv') ||
        ua.includes('googletv') ||
        ua.includes('appletv') ||
        ua.includes('firetv') ||
        ua.includes('firestick') ||
        ua.includes('silk/') ||
        ua.includes('xbox') ||
        ua.includes('playstation') ||
        ua.includes('dlna')
    );
}

function parseBoolParam(val: string | null): boolean | null {
    if (val === null) return null;
    const lower = val.toLowerCase();
    if (lower === '1' || lower === 'true' || lower === 'yes' || lower === 'on') return true;
    if (lower === '0' || lower === 'false' || lower === 'no' || lower === 'off') return false;
    return null;
}

export interface DashboardState {
    mapStyle: MapStyleId;
    projection: MapProjectionId;
    activeScene: SceneId | null;
    kioskTour: boolean;
    kioskIntervalSec: number;
    dayNightMode: boolean;
    tvMode: boolean;
    showTicker: boolean;
    showSpaceWeather: boolean;
    showLocalSky: boolean;
    pickingHomeLocation: boolean;
    homeLocation: HomeLocation | null;
    showTimezones: boolean;
    showDateLine: boolean;
    layers: LayerVisibilityState;
    clockSettings: ClockSettings;
    focusLocation: FocusLocation | null;
}

export interface DashboardActions {
    setMapStyle: (mapStyle: MapStyleId) => void;
    setProjection: (projection: MapProjectionId) => void;
    toggleProjection: () => void;
    applyScene: (sceneId: SceneId) => void;
    toggleKioskTour: () => void;
    setKioskTour: (enabled: boolean) => void;
    setKioskIntervalSec: (seconds: number) => void;
    toggleLayer: (key: LayerKey) => void;
    setDayNightMode: (enabled: boolean) => void;
    toggleDayNightMode: () => void;
    toggleTvMode: () => void;
    toggleTicker: () => void;
    toggleSpaceWeather: () => void;
    setShowSpaceWeather: (open: boolean) => void;
    toggleLocalSky: () => void;
    setShowLocalSky: (open: boolean) => void;
    setHomeLocation: (location: HomeLocation | null) => void;
    setPickingHomeLocation: (picking: boolean) => void;
    toggleTimezones: () => void;
    toggleDateLine: () => void;
    toggleClockSetting: (key: 'showStardate' | 'use24Hour') => void;
    toggleTimezone: (tz: string) => void;
    removeTimezone: (tz: string) => void;
    setTimezoneLabel: (tz: string, label: string) => void;
    locate: (lat: number, lon: number, zoom?: number) => void;
    applyUrlOverrides: (searchString: string) => void;
}

export type DashboardStore = DashboardState & DashboardActions;

type PersistedDashboardSlice = Pick<
    DashboardState,
    | 'mapStyle'
    | 'projection'
    | 'activeScene'
    | 'kioskTour'
    | 'kioskIntervalSec'
    | 'dayNightMode'
    | 'tvMode'
    | 'showTicker'
    | 'showSpaceWeather'
    | 'showLocalSky'
    | 'homeLocation'
    | 'showTimezones'
    | 'showDateLine'
    | 'layers'
    | 'clockSettings'
>;

export const useDashboardStore = create<DashboardStore>()(
    persist(
        (set) => ({
            mapStyle: 'satellite',
            projection: 'mercator',
            activeScene: null,
            kioskTour: false,
            kioskIntervalSec: 60,
            dayNightMode: false,
            tvMode: detectInitialTvMode(),
            showTicker: true,
            showSpaceWeather: false,
            showLocalSky: false,
            pickingHomeLocation: false,
            homeLocation: null,
            showTimezones: false,
            showDateLine: true,
            layers: { ...DEFAULT_LAYERS },
            clockSettings: {
                showStardate: true,
                use24Hour: false,
                activeTimezones: [...DEFAULT_TIMEZONES],
                customLabels: {}
            },
            focusLocation: null,

            setMapStyle: (mapStyle) => {
                if (VALID_STYLES.has(mapStyle)) {
                    set({ mapStyle, activeScene: null });
                }
            },

            setProjection: (projection) => {
                if (projection === 'mercator' || projection === 'globe') {
                    set({ projection, activeScene: null });
                }
            },

            toggleProjection: () =>
                set((state) => ({
                    projection: state.projection === 'globe' ? 'mercator' : 'globe',
                    activeScene: null
                })),

            applyScene: (sceneId) => {
                const preset = getScenePreset(sceneId);
                if (!preset) return;
                const enabledSet = new Set<LayerKey>(preset.enabledLayers);
                const nextLayers: LayerVisibilityState = { ...DEFAULT_LAYERS };
                for (const key of Object.keys(DEFAULT_LAYERS) as LayerKey[]) {
                    nextLayers[key] = enabledSet.has(key);
                }
                set({
                    activeScene: preset.id,
                    mapStyle: preset.mapStyle,
                    projection: preset.projection,
                    dayNightMode: preset.dayNightMode,
                    showDateLine: preset.showDateLine,
                    showSpaceWeather: preset.showSpaceWeather,
                    layers: nextLayers
                });
            },

            toggleKioskTour: () => set((state) => ({ kioskTour: !state.kioskTour })),
            setKioskTour: (enabled) => set({ kioskTour: Boolean(enabled) }),
            setKioskIntervalSec: (seconds) => {
                if (Number.isFinite(seconds) && seconds >= 10 && seconds <= 600) {
                    set({ kioskIntervalSec: Math.round(seconds) });
                }
            },

            toggleLayer: (key) =>
                set((state) => {
                    if (!VALID_LAYER_KEYS.has(key)) return state;
                    const nextVal = !state.layers[key];
                    const nextLayers: LayerVisibilityState = {
                        ...state.layers,
                        [key]: nextVal
                    };
                    if (key === 'iss' && nextVal && !state.layers.issTrack) {
                        nextLayers.issTrack = true;
                    }
                    return { layers: nextLayers, activeScene: null };
                }),

            setDayNightMode: (enabled) =>
                set((state) => ({
                    dayNightMode: Boolean(enabled),
                    activeScene: null,
                    layers: enabled
                        ? { ...state.layers, night: true, cityLights: true }
                        : state.layers
                })),

            toggleDayNightMode: () =>
                set((state) => {
                    const next = !state.dayNightMode;
                    return {
                        dayNightMode: next,
                        activeScene: null,
                        layers: next
                            ? { ...state.layers, night: true, cityLights: true }
                            : state.layers
                    };
                }),

            toggleTvMode: () =>
                set((state) => {
                    const next = !state.tvMode;
                    try {
                        window.localStorage?.setItem('tvMode', String(next));
                    } catch {
                        // ignore storage quota errors
                    }
                    return { tvMode: next };
                }),

            toggleTicker: () => set((state) => ({ showTicker: !state.showTicker })),
            toggleSpaceWeather: () =>
                set((state) => ({ showSpaceWeather: !state.showSpaceWeather })),
            setShowSpaceWeather: (open) => set({ showSpaceWeather: Boolean(open) }),
            toggleLocalSky: () => set((state) => ({ showLocalSky: !state.showLocalSky })),
            setShowLocalSky: (open) => set({ showLocalSky: Boolean(open) }),
            setHomeLocation: (location) =>
                set((state) => ({
                    homeLocation: location,
                    pickingHomeLocation: false,
                    showLocalSky: location ? true : state.showLocalSky
                })),
            setPickingHomeLocation: (picking) => set({ pickingHomeLocation: Boolean(picking) }),
            toggleTimezones: () => set((state) => ({ showTimezones: !state.showTimezones })),
            toggleDateLine: () => set((state) => ({ showDateLine: !state.showDateLine })),

            toggleClockSetting: (key) =>
                set((state) => ({
                    clockSettings: {
                        ...state.clockSettings,
                        [key]: !state.clockSettings[key]
                    }
                })),

            toggleTimezone: (tz) =>
                set((state) => {
                    if (!isValidIanaTimezone(tz)) return state;
                    const active = state.clockSettings.activeTimezones;
                    const next = active.includes(tz)
                        ? active.filter((item) => item !== tz)
                        : [...active, tz];
                    return {
                        clockSettings: {
                            ...state.clockSettings,
                            activeTimezones: next
                        }
                    };
                }),

            removeTimezone: (tz) =>
                set((state) => ({
                    clockSettings: {
                        ...state.clockSettings,
                        activeTimezones: state.clockSettings.activeTimezones.filter(
                            (item) => item !== tz
                        )
                    }
                })),

            setTimezoneLabel: (tz, label) =>
                set((state) => {
                    const nextLabels = { ...(state.clockSettings.customLabels ?? {}) };
                    const trimmed = label.trim();
                    if (trimmed) {
                        nextLabels[tz] = trimmed;
                    } else {
                        delete nextLabels[tz];
                    }
                    return {
                        clockSettings: {
                            ...state.clockSettings,
                            customLabels: nextLabels
                        }
                    };
                }),

            locate: (lat, lon, zoom = 4) =>
                set({
                    focusLocation: { lat, lon, zoom, timestamp: Date.now() }
                }),

            applyUrlOverrides: (searchString) => {
                if (!searchString) return;
                const params = new URLSearchParams(searchString);
                const patch: Partial<DashboardState> = {};

                const scenePreset = getScenePreset(params.get('scene'));
                if (scenePreset) {
                    const enabledSet = new Set<LayerKey>(scenePreset.enabledLayers);
                    const sceneLayers: LayerVisibilityState = { ...DEFAULT_LAYERS };
                    for (const key of Object.keys(DEFAULT_LAYERS) as LayerKey[]) {
                        sceneLayers[key] = enabledSet.has(key);
                    }
                    patch.activeScene = scenePreset.id;
                    patch.mapStyle = scenePreset.mapStyle;
                    patch.projection = scenePreset.projection;
                    patch.dayNightMode = scenePreset.dayNightMode;
                    patch.showDateLine = scenePreset.showDateLine;
                    patch.showSpaceWeather = scenePreset.showSpaceWeather;
                    patch.layers = sceneLayers;
                }

                const kiosk = parseBoolParam(params.get('kiosk'));
                if (kiosk !== null) {
                    patch.kioskTour = kiosk;
                }

                const kioskInt = params.get('kioskInterval');
                if (kioskInt) {
                    const parsedSec = Number(kioskInt);
                    if (Number.isFinite(parsedSec) && parsedSec >= 10 && parsedSec <= 600) {
                        patch.kioskIntervalSec = Math.round(parsedSec);
                    }
                }

                const homeParam = params.get('home');
                if (homeParam) {
                    const parts = homeParam.split(',').map((s) => s.trim());
                    const lat = Number(parts[0]);
                    const lon = Number(parts[1]);
                    if (
                        Number.isFinite(lat) &&
                        Number.isFinite(lon) &&
                        lat >= -90 &&
                        lat <= 90 &&
                        lon >= -180 &&
                        lon <= 180
                    ) {
                        patch.homeLocation = {
                            lat,
                            lon,
                            label: parts.slice(2).join(', ') || 'Home'
                        };
                    }
                }

                const sky = parseBoolParam(params.get('sky'));
                if (sky !== null) {
                    patch.showLocalSky = sky;
                }

                const style = params.get('style')?.toLowerCase() as MapStyleId | undefined;
                if (style && VALID_STYLES.has(style)) {
                    patch.mapStyle = style;
                }

                const globe = parseBoolParam(params.get('globe'));
                if (globe !== null) {
                    patch.projection = globe ? 'globe' : 'mercator';
                }

                const daynight = parseBoolParam(params.get('daynight'));
                if (daynight !== null) {
                    patch.dayNightMode = daynight;
                }

                const tv = parseBoolParam(params.get('tv'));
                if (tv !== null) {
                    patch.tvMode = tv;
                }

                const ticker = parseBoolParam(params.get('ticker'));
                if (ticker !== null) {
                    patch.showTicker = ticker;
                }

                const spaceweather = parseBoolParam(params.get('spaceweather'));
                if (spaceweather !== null) {
                    patch.showSpaceWeather = spaceweather;
                }

                const tzgrid = parseBoolParam(params.get('tzgrid'));
                if (tzgrid !== null) {
                    patch.showTimezones = tzgrid;
                }

                const idl = parseBoolParam(params.get('idl'));
                if (idl !== null) {
                    patch.showDateLine = idl;
                }

                const layersParam = params.get('layers');
                const tzParam = params.get('tz');

                if (Object.keys(patch).length === 0 && layersParam === null && tzParam === null) {
                    return;
                }

                set((state) => {
                    const nextState: Partial<DashboardState> = { ...patch };

                    if (layersParam !== null) {
                        const requested = new Set(
                            layersParam
                                .split(',')
                                .map((s) => s.trim())
                                .filter((s) => VALID_LAYER_KEYS.has(s))
                        );
                        const nextLayers: LayerVisibilityState = { ...DEFAULT_LAYERS };
                        for (const key of Object.keys(DEFAULT_LAYERS) as LayerKey[]) {
                            nextLayers[key] = requested.has(key);
                        }
                        if (nextState.dayNightMode) {
                            nextLayers.night = true;
                            nextLayers.cityLights = true;
                        }
                        nextState.layers = nextLayers;
                    } else if (nextState.dayNightMode) {
                        nextState.layers = {
                            ...state.layers,
                            night: true,
                            cityLights: true
                        };
                    }

                    if (tzParam !== null) {
                        const zones = tzParam
                            .split(',')
                            .map((s) => s.trim())
                            .filter((z) => isValidIanaTimezone(z));
                        if (zones.length > 0) {
                            nextState.clockSettings = {
                                ...state.clockSettings,
                                activeTimezones: zones
                            };
                        }
                    }

                    return nextState;
                });
            }
        }),
        {
            name: 'aethra-dashboard-state',
            version: 1,
            storage: createJSONStorage(createSafeStorage),
            partialize: (state): PersistedDashboardSlice => ({
                mapStyle: state.mapStyle,
                projection: state.projection,
                activeScene: state.activeScene,
                kioskTour: state.kioskTour,
                kioskIntervalSec: state.kioskIntervalSec,
                dayNightMode: state.dayNightMode,
                tvMode: state.tvMode,
                showTicker: state.showTicker,
                showSpaceWeather: state.showSpaceWeather,
                showLocalSky: state.showLocalSky,
                homeLocation: state.homeLocation,
                showTimezones: state.showTimezones,
                showDateLine: state.showDateLine,
                layers: state.layers,
                clockSettings: state.clockSettings
            }),
            merge: (persistedState, currentState): DashboardStore => {
                const persisted = persistedState as Partial<PersistedDashboardSlice> | undefined;
                if (!persisted || typeof persisted !== 'object') {
                    return currentState;
                }
                return {
                    ...currentState,
                    ...persisted,
                    layers: {
                        ...DEFAULT_LAYERS,
                        ...(persisted.layers ?? {})
                    },
                    clockSettings: {
                        ...currentState.clockSettings,
                        ...(persisted.clockSettings ?? {}),
                        customLabels: {
                            ...(currentState.clockSettings.customLabels ?? {}),
                            ...(persisted.clockSettings?.customLabels ?? {})
                        }
                    },
                    pickingHomeLocation: false,
                    focusLocation: null
                };
            }
        }
    )
);
