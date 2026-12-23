import type { MapLayerController } from '../types/telemetry';
import { EMPTY_FC, isMapAlive, setLayerVisibility, setSourceData } from './icons';

let cablesLoaded = false;

export const cablesLayer: MapLayerController = {
    id: 'cables',
    init(map) {
        cablesLoaded = false;
        if (!map.getSource('cables')) {
            map.addSource('cables', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('cables-layer')) {
            map.addLayer({
                id: 'cables-layer',
                type: 'line',
                source: 'cables',
                paint: {
                    'line-color': '#10b981',
                    'line-width': 1.3,
                    'line-opacity': 0.7
                },
                layout: { visibility: 'none' }
            });
        }
        if (!map.getLayer('cables-highlight-layer')) {
            map.addLayer({
                id: 'cables-highlight-layer',
                type: 'line',
                source: 'cables',
                filter: ['==', ['get', 'id'], ''],
                paint: {
                    'line-color': '#34d399',
                    'line-width': 3.2,
                    'line-opacity': 0.95
                },
                layout: { visibility: 'none' }
            });
        }
        if (!map.getLayer('cables-hit-layer')) {
            map.addLayer({
                id: 'cables-hit-layer',
                type: 'line',
                source: 'cables',
                paint: {
                    'line-color': '#10b981',
                    'line-width': 11,
                    'line-opacity': 0.01
                },
                layout: { visibility: 'none' }
            });
        }
    },
    update(map, state, data) {
        const visible = Boolean(state.layers.cables);
        if (visible && !cablesLoaded) {
            cablesLoaded = true;
            setSourceData(map, 'cables', '/assets/cables.json');
        }
        setLayerVisibility(map, 'cables-layer', visible);
        setLayerVisibility(map, 'cables-highlight-layer', visible);
        setLayerVisibility(map, 'cables-hit-layer', visible);

        if (isMapAlive(map) && map.getLayer('cables-highlight-layer')) {
            const selectedCableId =
                data.selectedEntity?.kind === 'cable' ? data.selectedEntity.properties.id : '';
            map.setFilter('cables-highlight-layer', ['==', ['get', 'id'], selectedCableId]);
        }
    }
};
