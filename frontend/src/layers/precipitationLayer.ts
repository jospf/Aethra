import type { Map as MapLibreMap } from 'maplibre-gl';
import type { MapLayerController } from '../types/telemetry';
import { setLayerVisibility, setSourceTiles } from './icons';

const lastRadarTileByMap = new WeakMap<MapLibreMap, string>();

export const precipitationLayer: MapLayerController = {
    id: 'precipitation',
    init(map) {
        if (!map.getSource('rainviewer')) {
            map.addSource('rainviewer', {
                type: 'raster',
                tiles: ['https://tilecache.rainviewer.com/v2/radar/0/512/{z}/{x}/{y}/2/1_1.png'],
                tileSize: 256
            });
        }
        if (!map.getLayer('rain-layer')) {
            map.addLayer({
                id: 'rain-layer',
                type: 'raster',
                source: 'rainviewer',
                minzoom: 0,
                maxzoom: 18,
                paint: {
                    'raster-opacity': 0.8,
                    'raster-fade-duration': 0
                },
                layout: { visibility: 'none' }
            });
        }
    },
    update(map, state, data) {
        const path = data.activeRadarPath ?? data.radarPath;
        const visible = Boolean(state.layers.precipitation && path);
        if (path) {
            const tileUrl = `${data.radarHost || 'https://tilecache.rainviewer.com'}${path}/512/{z}/{x}/{y}/2/1_1.png`;
            if (lastRadarTileByMap.get(map) !== tileUrl) {
                lastRadarTileByMap.set(map, tileUrl);
                setSourceTiles(map, 'rainviewer', [tileUrl]);
            }
        }
        setLayerVisibility(map, 'rain-layer', visible);
    }
};
