import {
    EMPTY_FC,
    isMapAlive,
    loadISSImage,
    setLayerVisibility,
    setSourceData,
    setupTiangongIcon
} from './icons';

let latestSatState = null;
let latestSatData = null;

export const satellitesLayer = {
    id: 'satellites',
    init(map) {
        // Starlink point cloud
        if (!map.getSource('starlink')) {
            map.addSource('starlink', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('starlink-layer')) {
            map.addLayer({
                id: 'starlink-layer',
                type: 'circle',
                source: 'starlink',
                paint: {
                    'circle-radius': 1.8,
                    'circle-color': '#38bdf8',
                    'circle-opacity': 0.72
                },
                layout: { visibility: 'none' }
            });
        }

        // Iridium
        if (!map.getSource('iridium')) {
            map.addSource('iridium', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('iridium-layer')) {
            map.addLayer({
                id: 'iridium-layer',
                type: 'circle',
                source: 'iridium',
                paint: {
                    'circle-radius': 2.5,
                    'circle-color': '#ec4899',
                    'circle-opacity': 0.85
                },
                layout: { visibility: 'none' }
            });
        }

        // GPS
        if (!map.getSource('gps')) {
            map.addSource('gps', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('gps-layer')) {
            map.addLayer({
                id: 'gps-layer',
                type: 'circle',
                source: 'gps',
                paint: {
                    'circle-radius': 3.5,
                    'circle-color': '#facc15',
                    'circle-stroke-width': 1,
                    'circle-stroke-color': '#ffffff'
                },
                layout: { visibility: 'none' }
            });
        }

        // ISS orbit track
        if (!map.getSource('iss-track')) {
            map.addSource('iss-track', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('iss-track-layer')) {
            map.addLayer({
                id: 'iss-track-layer',
                type: 'line',
                source: 'iss-track',
                paint: {
                    'line-color': '#ff7a00',
                    'line-width': 2.5,
                    'line-opacity': 0.78,
                    'line-dasharray': [4, 4]
                },
                layout: { visibility: 'none' }
            });
        }

        // Tiangong (CSS)
        if (!map.getSource('tiangong')) {
            map.addSource('tiangong', { type: 'geojson', data: EMPTY_FC });
        }
        setupTiangongIcon(map);
        if (!map.getLayer('tiangong-layer')) {
            map.addLayer({
                id: 'tiangong-layer',
                type: 'symbol',
                source: 'tiangong',
                layout: {
                    'icon-image': 'tiangong-icon',
                    'icon-size': 0.85,
                    'icon-allow-overlap': true,
                    visibility: 'none'
                }
            });
        }

        // ISS
        if (!map.getSource('iss')) {
            map.addSource('iss', { type: 'geojson', data: EMPTY_FC });
        }
        loadISSImage(map).then(() => {
            if (!isMapAlive(map) || map.getLayer('iss-layer')) return;
            map.addLayer({
                id: 'iss-layer',
                type: 'symbol',
                source: 'iss',
                layout: {
                    'icon-image': 'iss-icon',
                    'icon-size': 0.6,
                    'icon-allow-overlap': true,
                    visibility: latestSatState?.layers?.iss ? 'visible' : 'none'
                }
            });
            if (latestSatData?.issData) {
                setSourceData(map, 'iss', {
                    type: 'FeatureCollection',
                    features: [
                        {
                            type: 'Feature',
                            geometry: {
                                type: 'Point',
                                coordinates: [latestSatData.issData.longitude, latestSatData.issData.latitude]
                            },
                            properties: {}
                        }
                    ]
                });
            }
        });
    },
    update(map, state, data) {
        latestSatState = state;
        latestSatData = data;
        const { constellations } = data;
        if (constellations?.starlink) setSourceData(map, 'starlink', constellations.starlink);
        if (constellations?.iridium) setSourceData(map, 'iridium', constellations.iridium);
        if (constellations?.gps) setSourceData(map, 'gps', constellations.gps);

        if (data.issTrack) {
            setSourceData(map, 'iss-track', data.issTrack);
        }

        if (data.issData && data.issData.latitude != null && data.issData.longitude != null) {
            setSourceData(map, 'iss', {
                type: 'FeatureCollection',
                features: [
                    {
                        type: 'Feature',
                        geometry: {
                            type: 'Point',
                            coordinates: [data.issData.longitude, data.issData.latitude]
                        },
                        properties: {}
                    }
                ]
            });
        }

        if (data.tiangongData && data.tiangongData.latitude != null && data.tiangongData.longitude != null) {
            setSourceData(map, 'tiangong', {
                type: 'FeatureCollection',
                features: [
                    {
                        type: 'Feature',
                        geometry: {
                            type: 'Point',
                            coordinates: [data.tiangongData.longitude, data.tiangongData.latitude]
                        },
                        properties: {}
                    }
                ]
            });
        }

        setLayerVisibility(map, 'starlink-layer', Boolean(state.layers.starlink));
        setLayerVisibility(map, 'iridium-layer', Boolean(state.layers.iridium));
        setLayerVisibility(map, 'gps-layer', Boolean(state.layers.gps));
        setLayerVisibility(map, 'iss-track-layer', Boolean(state.layers.issTrack));
        setLayerVisibility(map, 'tiangong-layer', Boolean(state.layers.tiangong));
        setLayerVisibility(map, 'iss-layer', Boolean(state.layers.iss));
    }
};
