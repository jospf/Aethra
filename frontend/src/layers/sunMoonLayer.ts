import type { Map as MapLibreMap } from 'maplibre-gl';
import type {
    MapLayerController,
    MapLayerData,
    MapLayerState,
    MoonTelemetry
} from '../types/telemetry';
import {
    getCachedRealMoonTexture,
    loadRealMoonTexture,
    MOON_DYNAMIC_ICON_ID,
    phaseAngleFromPhaseName,
    renderMoonPhaseSprite
} from '../utils/moonRenderer';
import { EMPTY_FC, isMapAlive, loadSunImage, setLayerVisibility, setSourceData } from './icons';

let latestCelestialState: MapLayerState | null = null;
let latestCelestialData: MapLayerData | null = null;
const renderedMoonKeyByMap = new WeakMap<MapLibreMap, string>();

function computeMoonGlowOpacity(illumination?: number | null): number {
    const safeIllum = Number.isFinite(illumination) ? (illumination as number) : 0.5;
    const clamped = Math.max(0, Math.min(1, safeIllum));
    return Number((0.04 + 0.15 * clamped).toFixed(3));
}

function syncMoonPhaseImage(map: MapLibreMap, moonData?: MoonTelemetry | null): void {
    if (!isMapAlive(map)) return;

    const rawAngle =
        moonData && Number.isFinite(moonData.phase_angle)
            ? moonData.phase_angle
            : phaseAngleFromPhaseName(moonData?.phase_name);
    const quantized = Math.round(rawAngle * 2) / 2;
    const texture = getCachedRealMoonTexture();
    const key = `${quantized}:${texture ? 'real' : 'proc'}`;

    if (!map.hasImage(MOON_DYNAMIC_ICON_ID)) {
        const sprite = renderMoonPhaseSprite(quantized, texture);
        map.addImage(MOON_DYNAMIC_ICON_ID, sprite, { pixelRatio: 2 });
        renderedMoonKeyByMap.set(map, key);
        return;
    }

    if (renderedMoonKeyByMap.get(map) !== key) {
        const sprite = renderMoonPhaseSprite(quantized, texture);
        map.updateImage(MOON_DYNAMIC_ICON_ID, sprite);
        renderedMoonKeyByMap.set(map, key);
        map.triggerRepaint();
    }
}

export const sunMoonLayer: MapLayerController = {
    id: 'sunMoon',
    init(map) {
        if (!map.getSource('moon')) {
            map.addSource('moon', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('moon-glow')) {
            map.addLayer({
                id: 'moon-glow',
                type: 'circle',
                source: 'moon',
                paint: {
                    'circle-radius': 17,
                    'circle-color': '#cbd5e1',
                    'circle-opacity': computeMoonGlowOpacity(
                        latestCelestialData?.moonData?.illumination
                    ),
                    'circle-blur': 0.9
                },
                layout: { visibility: 'none' }
            });
        }

        syncMoonPhaseImage(map, latestCelestialData?.moonData);
        if (!map.getLayer('moon-layer')) {
            map.addLayer({
                id: 'moon-layer',
                type: 'symbol',
                source: 'moon',
                layout: {
                    'icon-image': MOON_DYNAMIC_ICON_ID,
                    'icon-size': ['interpolate', ['linear'], ['zoom'], 1, 0.54, 4, 0.64, 8, 0.75],
                    'icon-allow-overlap': true,
                    'icon-anchor': 'center',
                    visibility: latestCelestialState?.layers.moon ? 'visible' : 'none'
                }
            });
        }

        void loadRealMoonTexture().then((tex) => {
            if (tex && isMapAlive(map)) {
                syncMoonPhaseImage(map, latestCelestialData?.moonData);
            }
        });

        if (!map.getSource('sun')) {
            map.addSource('sun', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('sun-glow')) {
            map.addLayer({
                id: 'sun-glow',
                type: 'circle',
                source: 'sun',
                paint: {
                    'circle-radius': 44,
                    'circle-color': '#fde047',
                    'circle-opacity': 0.45,
                    'circle-blur': 0.75
                },
                layout: { visibility: 'none' }
            });
        }

        void loadSunImage(map).then(() => {
            if (!isMapAlive(map) || map.getLayer('sun-layer')) return;
            const beforeId = map.getLayer('starlink-layer') ? 'starlink-layer' : undefined;
            map.addLayer(
                {
                    id: 'sun-layer',
                    type: 'symbol',
                    source: 'sun',
                    layout: {
                        'icon-image': 'sun-icon',
                        'icon-size': 0.45,
                        'icon-allow-overlap': true,
                        'icon-anchor': 'center',
                        visibility: latestCelestialState?.layers.sun ? 'visible' : 'none'
                    }
                },
                beforeId
            );
        });
    },
    update(map, state, data) {
        latestCelestialState = state;
        latestCelestialData = data;
        if (data.moonData) {
            setSourceData(map, 'moon', {
                type: 'FeatureCollection',
                features: [
                    {
                        type: 'Feature',
                        geometry: {
                            type: 'Point',
                            coordinates: [data.moonData.longitude, data.moonData.latitude]
                        },
                        properties: {}
                    }
                ]
            });
            syncMoonPhaseImage(map, data.moonData);
            if (isMapAlive(map) && map.getLayer('moon-glow')) {
                map.setPaintProperty(
                    'moon-glow',
                    'circle-opacity',
                    computeMoonGlowOpacity(data.moonData.illumination)
                );
            }
        }

        if (data.subsolarPoint) {
            setSourceData(map, 'sun', {
                type: 'FeatureCollection',
                features: [
                    {
                        type: 'Feature',
                        geometry: {
                            type: 'Point',
                            coordinates: [data.subsolarPoint.longitude, data.subsolarPoint.latitude]
                        },
                        properties: {}
                    }
                ]
            });
        }

        setLayerVisibility(map, 'moon-glow', Boolean(state.layers.moon));
        setLayerVisibility(map, 'moon-layer', Boolean(state.layers.moon));
        setLayerVisibility(map, 'sun-glow', Boolean(state.layers.sun));
        setLayerVisibility(map, 'sun-layer', Boolean(state.layers.sun));
    }
};
