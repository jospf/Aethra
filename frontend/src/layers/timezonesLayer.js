import { EMPTY_FC, setLayerVisibility, setSourceData } from './icons';

// Lazy-loaded only on first toggle so 750 KB timezones.json is not fetched when unused
let timezonesLoaded = false;

export const timezonesLayer = {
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
