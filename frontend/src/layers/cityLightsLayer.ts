import type { MapLayerController } from '../types/telemetry';
import { setLayerVisibility, setSourceTiles } from './icons';
import { getNightLightsTileTemplate } from './nightLightsProtocol';

const BLACK_MARBLE_URL =
    'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png';

let lastBucketTemplate = '';

export const cityLightsLayer: MapLayerController = {
    id: 'cityLights',
    init(map) {
        if (!map.getSource('city-lights')) {
            map.addSource('city-lights', {
                type: 'raster',
                tiles: [BLACK_MARBLE_URL],
                tileSize: 256,
                maxzoom: 8,
                attribution: 'NASA Earth Observatory'
            });
        }
        if (!map.getLayer('city-lights-layer')) {
            map.addLayer({
                id: 'city-lights-layer',
                type: 'raster',
                source: 'city-lights',
                paint: { 'raster-opacity': 0.9 },
                layout: { visibility: 'none' }
            });
        }

        const template = getNightLightsTileTemplate();
        lastBucketTemplate = template;

        if (!map.getSource('day-night-lights')) {
            map.addSource('day-night-lights', {
                type: 'raster',
                tiles: [template],
                tileSize: 256,
                maxzoom: 8,
                attribution: 'NASA Earth Observatory'
            });
        }
        if (!map.getLayer('day-night-lights-layer')) {
            map.addLayer({
                id: 'day-night-lights-layer',
                type: 'raster',
                source: 'day-night-lights',
                paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 200 },
                layout: { visibility: 'none' }
            });
        }
    },
    update(map, state) {
        const useDifferential = Boolean(state.dayNightMode);
        setLayerVisibility(map, 'day-night-lights-layer', useDifferential);
        setLayerVisibility(
            map,
            'city-lights-layer',
            !useDifferential && Boolean(state.layers.cityLights)
        );

        if (useDifferential) {
            const template = getNightLightsTileTemplate();
            if (template !== lastBucketTemplate) {
                lastBucketTemplate = template;
                setSourceTiles(map, 'day-night-lights', [template]);
            }
        }
    }
};
