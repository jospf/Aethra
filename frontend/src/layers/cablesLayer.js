import { EMPTY_FC, setLayerVisibility, setSourceData } from './icons';

// Lazy-loaded only on the first toggle so 2.0 MB cables.json stays out of the JS bundle
let cablesLoaded = false;

export const cablesLayer = {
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
                    'line-width': 1,
                    'line-opacity': 0.7
                },
                layout: { visibility: 'none' }
            });
        }
    },
    update(map, state) {
        const visible = Boolean(state.layers.cables);
        if (visible && !cablesLoaded) {
            cablesLoaded = true;
            setSourceData(map, 'cables', '/assets/cables.json');
        }
        setLayerVisibility(map, 'cables-layer', visible);
    }
};
