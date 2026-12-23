import { setLayerVisibility } from './icons';

let lastRadarTileUrl = '';

export const precipitationLayer = {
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
                paint: { 'raster-opacity': 0.8 },
                layout: { visibility: 'none' }
            });
        }
    },
    update(map, state, data) {
        const visible = Boolean(state.layers.precipitation && data.radarPath);
        if (data.radarPath) {
            const tileUrl = `${data.radarHost || 'https://tilecache.rainviewer.com'}${data.radarPath}/512/{z}/{x}/{y}/2/1_1.png`;
            if (tileUrl !== lastRadarTileUrl) {
                lastRadarTileUrl = tileUrl;
                const src = map.getSource('rainviewer');
                if (src && typeof src.setTiles === 'function') {
                    src.setTiles([tileUrl]);
                }
            }
        }
        setLayerVisibility(map, 'rain-layer', visible);
    }
};
