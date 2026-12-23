import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const VALID_STYLES = new Set(['satellite', 'dark', 'light', 'grey']);
const DEFAULT_TIMEZONES = [
    'UTC',
    'America/New_York',
    'America/Los_Angeles',
    'Europe/London',
    'Asia/Tokyo',
    'Australia/Sydney'
];

const DEFAULT_LAYERS = {
    night: true,
    cityLights: false,
    moon: true,
    sun: false,
    iss: false,
    issTrack: false,
    tiangong: false,
    gps: false,
    iridium: false,
    starlink: false,
    precipitation: false,
    aurora: false,
    earthquakes: false,
    volcanoes: false,
    ships: false,
    flights: false,
    cables: false
};

const VALID_LAYER_KEYS = new Set(Object.keys(DEFAULT_LAYERS));

function detectInitialTvMode() {
    if (typeof window === 'undefined') return false;
    const legacy = window.localStorage?.getItem('tvMode');
    if (legacy === 'true' || legacy === 'false') {
        return legacy === 'true';
    }
    const ua = (navigator.userAgent || '').toLowerCase();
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

function parseBoolParam(val) {
    if (val == null) return null;
    const lower = val.toLowerCase();
    if (lower === '1' || lower === 'true' || lower === 'yes' || lower === 'on') return true;
    if (lower === '0' || lower === 'false' || lower === 'no' || lower === 'off') return false;
    return null;
}

export const useDashboardStore = create(
    persist(
        (set) => ({
            mapStyle: 'satellite',
            projection: 'mercator',
            dayNightMode: false,
            tvMode: detectInitialTvMode(),
            showTicker: true,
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
                    const nextLayers = {
                        ...state.layers,
                        [key]: nextVal
                    };
                    // Auto-enable orbit track when turning on ISS tracker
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
                const patch = {};

                const style = params.get('style')?.toLowerCase();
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
                    const nextState = { ...patch };

                    if (layersParam !== null) {
                        const requested = layersParam
                            .split(',')
                            .map((s) => s.trim())
                            .filter((s) => VALID_LAYER_KEYS.has(s));
                        const nextLayers = {};
                        for (const key of VALID_LAYER_KEYS) {
                            nextLayers[key] = requested.includes(key);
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
            partialize: (state) => ({
                mapStyle: state.mapStyle,
                projection: state.projection,
                dayNightMode: state.dayNightMode,
                tvMode: state.tvMode,
                showTicker: state.showTicker,
                showTimezones: state.showTimezones,
                showDateLine: state.showDateLine,
                layers: state.layers,
                clockSettings: state.clockSettings
            }),
            merge: (persistedState, currentState) => {
                if (!persistedState || typeof persistedState !== 'object') {
                    return currentState;
                }
                return {
                    ...currentState,
                    ...persistedState,
                    layers: {
                        ...DEFAULT_LAYERS,
                        ...(persistedState.layers || {})
                    },
                    clockSettings: {
                        ...currentState.clockSettings,
                        ...(persistedState.clockSettings || {})
                    },
                    focusLocation: null
                };
            }
        }
    )
);
