import type { FeatureCollection } from 'geojson';
import type { MapLayerController } from '../types/telemetry';
import { EMPTY_FC, isMapAlive, setLayerVisibility, setSourceData } from './icons';

const enrichedCache = new WeakMap<FeatureCollection, FeatureCollection>();

function enrichEarthquakesWithDepth(fc: FeatureCollection): FeatureCollection {
    const cached = enrichedCache.get(fc);
    if (cached) return cached;

    const enriched: FeatureCollection = {
        type: 'FeatureCollection',
        features: fc.features.map((feature) => {
            const coords =
                feature.geometry && feature.geometry.type === 'Point'
                    ? feature.geometry.coordinates
                    : null;
            const rawDepth = coords && coords.length >= 3 ? coords[2] : null;
            const depth_km =
                typeof rawDepth === 'number' && Number.isFinite(rawDepth)
                    ? Math.round(rawDepth * 10) / 10
                    : null;

            return {
                ...feature,
                properties: {
                    ...(feature.properties ?? {}),
                    depth_km
                }
            };
        })
    };

    enrichedCache.set(fc, enriched);
    return enriched;
}

export const earthquakesLayer: MapLayerController = {
    id: 'earthquakes',
    init(map) {
        if (!map.getSource('earthquakes')) {
            map.addSource('earthquakes', { type: 'geojson', data: EMPTY_FC });
        }
        const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
        if (!map.getLayer('earthquakes-pulse')) {
            map.addLayer({
                id: 'earthquakes-pulse',
                type: 'circle',
                source: 'earthquakes',
                filter: ['>=', ['get', 'time'], twentyFourHoursAgo],
                paint: {
                    'circle-radius': ['interpolate', ['linear'], ['get', 'mag'], 2, 15, 6, 30, 8, 50],
                    'circle-color': '#ff0000',
                    'circle-opacity': 0.5,
                    'circle-blur': 1.5
                },
                layout: { visibility: 'none' }
            });
        }
        if (!map.getLayer('earthquakes-layer')) {
            map.addLayer({
                id: 'earthquakes-layer',
                type: 'circle',
                source: 'earthquakes',
                paint: {
                    'circle-radius': ['interpolate', ['linear'], ['get', 'mag'], 2, 3, 6, 10, 8, 18],
                    'circle-color': [
                        'interpolate',
                        ['linear'],
                        ['get', 'mag'],
                        2, '#fb923c',
                        5, '#ef4444',
                        7, '#b91c1c'
                    ],
                    'circle-opacity': 0.85,
                    'circle-stroke-width': 1.5,
                    'circle-stroke-color': '#fff',
                    'circle-stroke-opacity': 0.9
                },
                layout: { visibility: 'none' }
            });
        }
    },
    update(map, state, data) {
        if (data.earthquakeData) {
            setSourceData(map, 'earthquakes', enrichEarthquakesWithDepth(data.earthquakeData));
        }
        const visible = Boolean(state.layers.earthquakes);
        setLayerVisibility(map, 'earthquakes-layer', visible);
        setLayerVisibility(map, 'earthquakes-pulse', visible);

        if (visible && isMapAlive(map) && map.getLayer('earthquakes-pulse')) {
            const cutoff = Date.now() - 24 * 60 * 60 * 1000;
            map.setFilter('earthquakes-pulse', ['>=', ['get', 'time'], cutoff]);
        }
    }
};
