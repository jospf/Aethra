import type { MapLayerController, MapLayerData, MapLayerState } from '../types/telemetry';
import {
    EMPTY_FC,
    isMapAlive,
    loadMoonImages,
    loadSunImage,
    setLayerVisibility,
    setSourceData
} from './icons';

let latestCelestialState: MapLayerState | null = null;
let latestCelestialData: MapLayerData | null = null;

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
                    'circle-radius': 36,
                    'circle-color': '#ffffff',
                    'circle-opacity': 0.35,
                    'circle-blur': 0.6
                },
                layout: { visibility: 'none' }
            });
        }

        void loadMoonImages(map).then(() => {
            if (!isMapAlive(map) || map.getLayer('moon-layer')) return;
            const phaseName = latestCelestialData?.moonData?.phase_name || 'moon-new-moon';
            map.addLayer({
                id: 'moon-layer',
                type: 'symbol',
                source: 'moon',
                layout: {
                    'icon-image': phaseName,
                    'icon-size': 0.6,
                    'icon-allow-overlap': true,
                    'icon-anchor': 'center',
                    visibility: latestCelestialState?.layers.moon ? 'visible' : 'none'
                }
            });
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
            map.addLayer({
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
            });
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
            if (isMapAlive(map) && map.getLayer('moon-layer') && data.moonData.phase_name) {
                map.setLayoutProperty('moon-layer', 'icon-image', data.moonData.phase_name);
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
