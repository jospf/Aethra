import type { MapLayerController } from '../types/telemetry';
import { EMPTY_FC, setLayerVisibility, setSourceData } from './icons';

let timezonesLoaded = false;

export const timezonesLayer: MapLayerController = {
    id: 'timezones',
    init(map) {
        timezonesLoaded = false;
        if (!map.getSource('timezone-boundaries')) {
            map.addSource('timezone-boundaries', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('timezone-boundaries-layer')) {
            map.addLayer({
                id: 'timezone-boundaries-layer',
                type: 'line',
                source: 'timezone-boundaries',
                paint: {
                    'line-color': '#06b6d4',
                    'line-width': 1.2,
                    'line-opacity': 0.35
                },
                layout: { visibility: 'none' }
            });
        }
    },
    update(map, state) {
        const visible = Boolean(state.showTimezones);
        if (visible && !timezonesLoaded) {
            timezonesLoaded = true;
            setSourceData(map, 'timezone-boundaries', '/assets/timezones.json');
        }
        setLayerVisibility(map, 'timezone-boundaries-layer', visible);
    }
};
