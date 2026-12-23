import { EMPTY_FC, setLayerVisibility, setSourceData } from './icons';

export const terminatorLayer = {
    id: 'terminator',
    init(map) {
        if (!map.getSource('twilight')) {
            map.addSource('twilight', {
                type: 'geojson',
                data: EMPTY_FC
            });
        }

        // Graduated cumulative shading: civil (0°), nautical (-6°), astronomical/core (-12°)
        const bands = [
            { id: 'night-civil-layer', band: 'civil', opacity: 0.18 },
            { id: 'night-nautical-layer', band: 'nautical', opacity: 0.2 },
            { id: 'night-core-layer', band: 'night', opacity: 0.24 }
        ];

        for (const { id, band, opacity } of bands) {
            if (!map.getLayer(id)) {
                map.addLayer({
                    id,
                    type: 'fill',
                    source: 'twilight',
                    filter: ['==', ['get', 'band'], band],
                    paint: {
                        'fill-color': '#020617',
                        'fill-opacity': opacity
                    },
                    layout: { visibility: 'none' }
                });
            }
        }
    },
    update(map, state, data) {
        const showStandardNight = Boolean(state.layers.night && !state.dayNightMode);
        if (data.twilightCollection) {
            setSourceData(map, 'twilight', data.twilightCollection);
        }
        setLayerVisibility(map, 'night-civil-layer', showStandardNight);
        setLayerVisibility(map, 'night-nautical-layer', showStandardNight);
        setLayerVisibility(map, 'night-core-layer', showStandardNight);
    }
};
