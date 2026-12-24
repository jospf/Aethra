import type { MapLayerController } from '../types/telemetry';
import { setLayerVisibility } from './icons';

interface CloudTileSource {
    id: string;
    layerId: string;
    url: string;
    opacity: number;
    saturation?: number;
    contrast?: number;
}

const GIBS_BASE = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';

// Global cloud cover: MODIS Aqua global baseline + 10-min geostationary Clean IR (GOES-West/East & Himawari).
// NASA GIBS WMTS always uses {z}/{y}/{x} (TileRow before TileCol).
const CLOUD_SOURCES: readonly CloudTileSource[] = [
    {
        id: 'clouds-modis-aqua',
        layerId: 'clouds-modis-aqua-layer',
        url: `${GIBS_BASE}/MODIS_Aqua_Cloud_Fraction_Day/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
        opacity: 0.42
    },
    {
        id: 'clouds-goes-west',
        layerId: 'clouds-goes-west-layer',
        url: `${GIBS_BASE}/GOES-West_ABI_Band13_Clean_Infrared/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
        opacity: 0.46,
        saturation: -0.35,
        contrast: 0.15
    },
    {
        id: 'clouds-goes-east',
        layerId: 'clouds-goes-east-layer',
        url: `${GIBS_BASE}/GOES-East_ABI_Band13_Clean_Infrared/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
        opacity: 0.46,
        saturation: -0.35,
        contrast: 0.15
    },
    {
        id: 'clouds-himawari',
        layerId: 'clouds-himawari-layer',
        url: `${GIBS_BASE}/Himawari_AHI_Band13_Clean_Infrared/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
        opacity: 0.46,
        saturation: -0.35,
        contrast: 0.15
    }
];

export const cloudCoverLayer: MapLayerController = {
    id: 'cloudCover',
    init(map) {
        for (const src of CLOUD_SOURCES) {
            if (!map.getSource(src.id)) {
                map.addSource(src.id, {
                    type: 'raster',
                    tiles: [src.url],
                    tileSize: 256,
                    maxzoom: 6,
                    attribution: '© NASA GIBS / NOAA GOES / JMA Himawari'
                });
            }
            if (!map.getLayer(src.layerId)) {
                map.addLayer({
                    id: src.layerId,
                    type: 'raster',
                    source: src.id,
                    minzoom: 0,
                    maxzoom: 18,
                    paint: {
                        'raster-opacity': src.opacity,
                        'raster-fade-duration': 0,
                        ...(src.saturation !== undefined ? { 'raster-saturation': src.saturation } : {}),
                        ...(src.contrast !== undefined ? { 'raster-contrast': src.contrast } : {})
                    },
                    layout: { visibility: 'none' }
                });
            }
        }
    },
    update(map, state) {
        const visible = Boolean(state.layers.cloudCover);
        for (const src of CLOUD_SOURCES) {
            setLayerVisibility(map, src.layerId, visible);
        }
    }
};
