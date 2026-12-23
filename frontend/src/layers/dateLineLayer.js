import dateLineGeoJson from '../data/dateLine.json';
import { setLayerVisibility } from './icons';

export const dateLineLayer = {
    id: 'dateLine',
    init(map) {
        if (!map.getSource('date-line')) {
            map.addSource('date-line', {
                type: 'geojson',
                data: dateLineGeoJson
            });
        }
        if (!map.getLayer('date-line-layer')) {
            map.addLayer({
                id: 'date-line-layer',
                type: 'line',
                source: 'date-line',
                paint: {
                    'line-color': '#f0abfc',
                    'line-width': 2,
                    'line-dasharray': [2, 4]
                },
                layout: { visibility: 'none' }
            });
        }
    },
    update(map, state) {
        setLayerVisibility(map, 'date-line-layer', Boolean(state.showDateLine));
    }
};
