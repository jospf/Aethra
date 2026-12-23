import type { MapLayerController } from '../types/telemetry';
import { EMPTY_FC, setLayerVisibility, setSourceData } from './icons';

export const auroraLayer: MapLayerController = {
    id: 'aurora',
    init(map) {
        if (!map.getSource('aurora')) {
            map.addSource('aurora', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('aurora-layer')) {
            map.addLayer({
                id: 'aurora-layer',
                type: 'heatmap',
                source: 'aurora',
                maxzoom: 9,
                paint: {
                    'heatmap-weight': ['interpolate', ['linear'], ['get', 'intensity'], 0, 0, 100, 1],
                    'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 1, 9, 3],
                    'heatmap-color': [
                        'interpolate',
                        ['linear'],
                        ['heatmap-density'],
                        0, 'rgba(0,0,0,0)',
                        0.2, 'rgba(0, 255, 128, 0.5)',
                        0.4, 'rgba(0, 255, 255, 0.6)',
                        0.6, 'rgba(0, 128, 255, 0.7)',
                        0.8, 'rgba(128, 0, 255, 0.8)',
                        1, 'rgba(255, 0, 128, 0.9)'
                    ],
                    'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 5, 9, 20],
                    'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 7, 1, 9, 0]
                },
                layout: { visibility: 'none' }
            });
        }
    },
    update(map, state, data) {
        if (data.auroraData) {
            setSourceData(map, 'aurora', data.auroraData);
        }
        setLayerVisibility(map, 'aurora-layer', Boolean(state.layers.aurora));
    }
};
