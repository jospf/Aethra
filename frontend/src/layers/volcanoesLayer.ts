import type { MapLayerController } from '../types/telemetry';
import { EMPTY_FC, setLayerVisibility, setSourceData, setupVolcanoIcons } from './icons';

export const volcanoesLayer: MapLayerController = {
    id: 'volcanoes',
    init(map) {
        if (!map.getSource('volcanoes')) {
            map.addSource('volcanoes', { type: 'geojson', data: EMPTY_FC });
        }
        setupVolcanoIcons(map);
        if (!map.getLayer('volcanoes-layer')) {
            map.addLayer({
                id: 'volcanoes-layer',
                type: 'symbol',
                source: 'volcanoes',
                layout: {
                    'icon-image': [
                        'match',
                        ['get', 'alert_level'],
                        'high', 'volcano-high',
                        'medium', 'volcano-medium',
                        'volcano-low'
                    ],
                    'icon-size': [
                        'match',
                        ['get', 'alert_level'],
                        'high', 1.0,
                        'medium', 0.85,
                        0.7
                    ],
                    'icon-allow-overlap': true,
                    visibility: 'none'
                }
            });
        }
    },
    update(map, state, data) {
        if (data.volcanoData) {
            setSourceData(map, 'volcanoes', data.volcanoData);
        }
        setLayerVisibility(map, 'volcanoes-layer', Boolean(state.layers.volcanoes));
    }
};
