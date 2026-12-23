import type { MapLayerController } from '../types/telemetry';
import { EMPTY_FC, setLayerVisibility, setSourceData, setupShipIcons } from './icons';

export const shipsLayer: MapLayerController = {
    id: 'ships',
    init(map) {
        if (!map.getSource('ships')) {
            map.addSource('ships', { type: 'geojson', data: EMPTY_FC });
        }
        setupShipIcons(map);
        if (!map.getLayer('ships-layer')) {
            map.addLayer({
                id: 'ships-layer',
                type: 'symbol',
                source: 'ships',
                layout: {
                    'icon-image': 'ship-icon',
                    'icon-size': 0.7,
                    'icon-rotate': ['get', 'heading'],
                    'icon-allow-overlap': true,
                    'icon-rotation-alignment': 'map',
                    visibility: 'none'
                }
            });
        }
    },
    update(map, state, data) {
        if (data.shipData) {
            setSourceData(map, 'ships', data.shipData);
        }
        setLayerVisibility(map, 'ships-layer', Boolean(state.layers.ships));
    }
};
