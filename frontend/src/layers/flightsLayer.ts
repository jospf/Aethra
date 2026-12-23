import type { MapLayerController } from '../types/telemetry';
import { EMPTY_FC, setLayerVisibility, setSourceData, setupFlightIcons } from './icons';

export const flightsLayer: MapLayerController = {
    id: 'flights',
    init(map) {
        if (!map.getSource('flights')) {
            map.addSource('flights', { type: 'geojson', data: EMPTY_FC });
        }
        setupFlightIcons(map);
        if (!map.getLayer('flights-layer')) {
            map.addLayer({
                id: 'flights-layer',
                type: 'symbol',
                source: 'flights',
                layout: {
                    'icon-image': [
                        'match',
                        ['get', 'altitude_band'],
                        'high', 'plane-high',
                        'mid', 'plane-mid',
                        'plane-low'
                    ],
                    'icon-size': ['interpolate', ['linear'], ['zoom'], 1, 0.72, 6, 1.05, 10, 1.25],
                    'icon-rotate': ['coalesce', ['get', 'heading'], 0],
                    'icon-allow-overlap': true,
                    'icon-rotation-alignment': 'map',
                    visibility: 'none'
                }
            });
        }
    },
    update(map, state, data) {
        if (data.flightData) {
            setSourceData(map, 'flights', data.flightData);
        }
        setLayerVisibility(map, 'flights-layer', Boolean(state.layers.flights));
    }
};
