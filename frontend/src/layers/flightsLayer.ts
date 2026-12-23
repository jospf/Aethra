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
                    'icon-image': 'plane-icon',
                    'icon-size': 0.8,
                    'icon-rotate': ['get', 'heading'],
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
