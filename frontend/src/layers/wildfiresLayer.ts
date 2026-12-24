import type { MapLayerController } from '../types/telemetry';
import { EMPTY_FC, setLayerVisibility, setSourceData, setupWildfireIcon } from './icons';

export const wildfiresLayer: MapLayerController = {
    id: 'wildfires',
    init(map) {
        if (!map.getSource('wildfires')) {
            map.addSource('wildfires', { type: 'geojson', data: EMPTY_FC });
        }
        setupWildfireIcon(map);

        if (!map.getLayer('wildfires-glow')) {
            map.addLayer({
                id: 'wildfires-glow',
                type: 'circle',
                source: 'wildfires',
                paint: {
                    'circle-radius': 11,
                    'circle-color': '#f97316',
                    'circle-opacity': 0.3,
                    'circle-blur': 0.85
                },
                layout: { visibility: 'none' }
            });
        }

        if (!map.getLayer('wildfires-layer')) {
            map.addLayer({
                id: 'wildfires-layer',
                type: 'symbol',
                source: 'wildfires',
                layout: {
                    'icon-image': 'wildfire-icon',
                    'icon-size': 0.95,
                    'icon-allow-overlap': true,
                    visibility: 'none'
                }
            });
        }
    },
    update(map, state, data) {
        if (data.wildfireData) {
            setSourceData(map, 'wildfires', data.wildfireData);
        }
        const visible = Boolean(state.layers.wildfires);
        setLayerVisibility(map, 'wildfires-glow', visible);
        setLayerVisibility(map, 'wildfires-layer', visible);
    }
};
