import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type {
    ClockSettings,
    FocusLocation,
    LayerKey,
    LayerVisibilityState,
    MapProjectionId,
    MapStyleId
} from '../types/telemetry';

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
    dayNightMode: boolean;
    tvMode: boolean;
    showTicker: boolean;
    showSpaceWeather: boolean;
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
    toggleLayer: (key: LayerKey) => void;
    setDayNightMode: (enabled: boolean) => void;
    toggleDayNightMode: () => void;
    toggleTvMode: () => void;
    toggleTicker: () => void;
    toggleSpaceWeather: () => void;
    setShowSpaceWeather: (open: boolean) => void;
    toggleTimezones: () => void;
    toggleDateLine: () => void;
    toggleClockSetting: (key: 'showStardate' | 'use24Hour') => void;
    toggleTimezone: (tz: string) => void;
    locate: (lat: number, lon: number, zoom?: number) => void;
    applyUrlOverrides: (searchString: string) => void;
}

export type DashboardStore = DashboardState & DashboardActions;

type PersistedDashboardSlice = Pick<
    DashboardState,
    | 'mapStyle'
    | 'projection'
    | 'dayNightMode'
    | 'tvMode'
    | 'showTicker'
    | 'showSpaceWeather'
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
            dayNightMode: false,
            tvMode: detectInitialTvMode(),
            showTicker: true,
            showSpaceWeather: false,
            showTimezones: false,
            showDateLine: true,
            layers: { ...DEFAULT_LAYERS },
            clockSettings: {
                showStardate: true,
                use24Hour: false,
                activeTimezones: [...DEFAULT_TIMEZONES]
            },
            focusLocation: null,

            setMapStyle: (mapStyle) => {
                if (VALID_STYLES.has(mapStyle)) {
                    set({ mapStyle });
                }
            },

            setProjection: (projection) => {
                if (projection === 'mercator' || projection === 'globe') {
                    set({ projection });
                }
            },

            toggleProjection: () =>
                set((state) => ({
                    projection: state.projection === 'globe' ? 'mercator' : 'globe'
                })),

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
                    return { layers: nextLayers };
                }),

            setDayNightMode: (enabled) =>
                set((state) => ({
                    dayNightMode: Boolean(enabled),
                    layers: enabled
                        ? { ...state.layers, night: true, cityLights: true }
                        : state.layers
                })),

            toggleDayNightMode: () =>
                set((state) => {
                    const next = !state.dayNightMode;
                    return {
                        dayNightMode: next,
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

            locate: (lat, lon, zoom = 4) =>
                set({
                    focusLocation: { lat, lon, zoom, timestamp: Date.now() }
                }),

            applyUrlOverrides: (searchString) => {
                if (!searchString) return;
                const params = new URLSearchParams(searchString);
                const patch: Partial<DashboardState> = {};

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
                            .filter(Boolean);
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
                dayNightMode: state.dayNightMode,
                tvMode: state.tvMode,
                showTicker: state.showTicker,
                showSpaceWeather: state.showSpaceWeather,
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
                        ...(persisted.clockSettings ?? {})
                    },
                    focusLocation: null
                };
            }
        }
    )
);
