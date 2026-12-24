import type { LayerVisibilityState, MapProjectionId, MapStyleId, SceneId } from '../types/telemetry';

export interface DashboardScenePreset {
    id: SceneId;
    name: string;
    shortName: string;
    description: string;
    mapStyle: MapStyleId;
    projection: MapProjectionId;
    dayNightMode: boolean;
    showDateLine: boolean;
    showSpaceWeather: boolean;
    enabledLayers: Array<keyof LayerVisibilityState>;
}

export const DASHBOARD_SCENES: readonly DashboardScenePreset[] = [
    {
        id: 'geochron',
        name: 'Classic Geochron',
        shortName: 'Geochron',
        description: 'Day/night city lights, sun, moon & date line',
        mapStyle: 'satellite',
        projection: 'mercator',
        dayNightMode: true,
        showDateLine: true,
        showSpaceWeather: false,
        enabledLayers: ['night', 'cityLights', 'sun', 'moon']
    },
    {
        id: 'orbital',
        name: 'Orbital Command',
        shortName: 'Orbital',
        description: '3D globe, stations, footprints, Starlink & solar disk',
        mapStyle: 'dark',
        projection: 'globe',
        dayNightMode: false,
        showDateLine: false,
        showSpaceWeather: true,
        enabledLayers: [
            'night',
            'moon',
            'iss',
            'issTrack',
            'tiangong',
            'hubble',
            'satFootprints',
            'starlink'
        ]
    },
    {
        id: 'earth',
        name: 'Dynamic Earth',
        shortName: 'Earth',
        description: 'Radar, IR clouds, aurora, quakes, volcanoes & wildfires',
        mapStyle: 'satellite',
        projection: 'mercator',
        dayNightMode: false,
        showDateLine: false,
        showSpaceWeather: false,
        enabledLayers: [
            'night',
            'precipitation',
            'cloudCover',
            'aurora',
            'earthquakes',
            'volcanoes',
            'wildfires'
        ]
    },
    {
        id: 'traffic',
        name: 'Global Traffic',
        shortName: 'Traffic',
        description: 'Live global flights, maritime fleet & submarine cables',
        mapStyle: 'dark',
        projection: 'mercator',
        dayNightMode: false,
        showDateLine: true,
        showSpaceWeather: false,
        enabledLayers: ['night', 'flights', 'ships', 'cables']
    }
];

const SCENE_MAP = new Map<SceneId, DashboardScenePreset>(
    DASHBOARD_SCENES.map((scene) => [scene.id, scene])
);

export function getScenePreset(id: string | null | undefined): DashboardScenePreset | null {
    if (!id) return null;
    return SCENE_MAP.get(id.toLowerCase() as SceneId) ?? null;
}

export function getNextSceneId(current: SceneId | null): SceneId {
    if (!current) return DASHBOARD_SCENES[0].id;
    const idx = DASHBOARD_SCENES.findIndex((s) => s.id === current);
    return DASHBOARD_SCENES[(idx + 1) % DASHBOARD_SCENES.length].id;
}
