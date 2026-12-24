import type { MapLayerController } from '../types/telemetry';
import { EMPTY_FC, setLayerVisibility, setSourceData, setupHomePinIcon } from './icons';

export const homeLayer: MapLayerController = {
    id: 'home',
    init(map) {
        if (!map.getSource('home')) {
            map.addSource('home', { type: 'geojson', data: EMPTY_FC });
        }
        setupHomePinIcon(map);

        if (!map.getLayer('home-glow')) {
            map.addLayer({
                id: 'home-glow',
                type: 'circle',
                source: 'home',
                paint: {
                    'circle-radius': 14,
                    'circle-color': '#10b981',
                    'circle-opacity': 0.28,
                    'circle-blur': 0.8
                },
                layout: { visibility: 'none' }
            });
        }

        if (!map.getLayer('home-layer')) {
            map.addLayer({
                id: 'home-layer',
                type: 'symbol',
                source: 'home',
                layout: {
                    'icon-image': 'home-pin-icon',
                    'icon-size': 1.15,
                    'icon-anchor': 'bottom',
                    'icon-allow-overlap': true,
                    'text-field': ['get', 'label'],
                    'text-size': 10,
                    'text-offset': [0, 0.7],
                    'text-anchor': 'top',
                    'text-optional': true,
                    visibility: 'none'
                },
                paint: {
                    'text-color': '#6ee7b7',
                    'text-halo-color': '#020617',
                    'text-halo-width': 1.4
                }
            });
        }
    },
    update(map, _state, data) {
        const home = data.homeLocation;
        if (home) {
            setSourceData(map, 'home', {
                type: 'FeatureCollection',
                features: [
                    {
                        type: 'Feature',
                        geometry: {
                            type: 'Point',
                            coordinates: [home.lon, home.lat]
                        },
                        properties: {
                            label: home.label || 'HOME'
                        }
                    }
                ]
            });
        } else {
            setSourceData(map, 'home', EMPTY_FC);
        }

        const visible = Boolean(home);
        setLayerVisibility(map, 'home-glow', visible);
        setLayerVisibility(map, 'home-layer', visible);
    }
};
