import type { Feature, FeatureCollection, MultiLineString, Point, Polygon } from 'geojson';
import type {
    MapLayerController,
    MapLayerData,
    MapLayerState,
    OrbitalPosition,
    SatelliteCategory
} from '../types/telemetry';
import { computeFootprintGeometry, computeFootprintRadiusKm } from '../utils/orbital';
import {
    EMPTY_FC,
    isMapAlive,
    loadISSImage,
    setLayerVisibility,
    setSourceData,
    setupHubbleIcon,
    setupTiangongIcon
} from './icons';

const CATEGORY_COLORS: Record<SatelliteCategory, string> = {
    station: '#fb923c',
    telescope: '#a78bfa',
    gps: '#facc15',
    iridium: '#ec4899',
    starlink: '#38bdf8'
};

let latestSatState: MapLayerState | null = null;
let latestSatData: MapLayerData | null = null;

function toStationFeature(
    pos: OrbitalPosition,
    fallbackName: string,
    fallbackId: number,
    category: 'station' | 'telescope'
): FeatureCollection<Point> {
    const altitudeKm = Number.isFinite(pos.altitude_km) ? pos.altitude_km : pos.altitude;
    return {
        type: 'FeatureCollection',
        features: [
            {
                type: 'Feature',
                geometry: {
                    type: 'Point',
                    coordinates: [pos.longitude, pos.latitude]
                },
                properties: {
                    name: pos.name ?? fallbackName,
                    id: pos.id ?? fallbackId,
                    category,
                    altitude_km: altitudeKm,
                    velocity_kms: pos.velocity_kms ?? null,
                    inclination_deg: pos.inclination_deg ?? null,
                    period_min: pos.period_min ?? null,
                    footprint_radius_km: pos.footprint_radius_km ?? computeFootprintRadiusKm(altitudeKm)
                }
            }
        ]
    };
}

export const satellitesLayer: MapLayerController = {
    id: 'satellites',
    init(map) {
        if (!map.getSource('sat-footprints-fill')) {
            map.addSource('sat-footprints-fill', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('sat-footprints-fill')) {
            map.addLayer({
                id: 'sat-footprints-fill',
                type: 'fill',
                source: 'sat-footprints-fill',
                paint: {
                    'fill-color': ['get', 'color'],
                    'fill-opacity': ['case', ['boolean', ['get', 'selected'], false], 0.14, 0.07]
                },
                layout: { visibility: 'none' }
            });
        }

        if (!map.getSource('sat-footprints-line')) {
            map.addSource('sat-footprints-line', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('sat-footprints-line')) {
            map.addLayer({
                id: 'sat-footprints-line',
                type: 'line',
                source: 'sat-footprints-line',
                paint: {
                    'line-color': ['get', 'color'],
                    'line-width': ['case', ['boolean', ['get', 'selected'], false], 2.2, 1.35],
                    'line-opacity': ['case', ['boolean', ['get', 'selected'], false], 0.95, 0.72]
                },
                layout: { visibility: 'none' }
            });
        }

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

        if (!map.getSource('sat-selected')) {
            map.addSource('sat-selected', { type: 'geojson', data: EMPTY_FC });
        }
        if (!map.getLayer('sat-selected-ring')) {
            map.addLayer({
                id: 'sat-selected-ring',
                type: 'circle',
                source: 'sat-selected',
                paint: {
                    'circle-radius': 10,
                    'circle-color': ['get', 'color'],
                    'circle-opacity': 0.22,
                    'circle-stroke-width': 2,
                    'circle-stroke-color': '#ffffff'
                },
                layout: { visibility: 'none' }
            });
        }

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

        if (!map.getSource('hubble')) {
            map.addSource('hubble', { type: 'geojson', data: EMPTY_FC });
        }
        setupHubbleIcon(map);
        if (!map.getLayer('hubble-layer')) {
            map.addLayer({
                id: 'hubble-layer',
                type: 'symbol',
                source: 'hubble',
                layout: {
                    'icon-image': 'hubble-icon',
                    'icon-size': 0.88,
                    'icon-allow-overlap': true,
                    visibility: 'none'
                }
            });
        }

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

        if (!map.getSource('iss')) {
            map.addSource('iss', { type: 'geojson', data: EMPTY_FC });
        }
        void loadISSImage(map).then(() => {
            if (!isMapAlive(map) || map.getLayer('iss-layer')) return;
            map.addLayer({
                id: 'iss-layer',
                type: 'symbol',
                source: 'iss',
                layout: {
                    'icon-image': 'iss-icon',
                    'icon-size': 0.6,
                    'icon-allow-overlap': true,
                    visibility: latestSatState?.layers.iss ? 'visible' : 'none'
                }
            });
            if (latestSatData?.issData) {
                setSourceData(
                    map,
                    'iss',
                    toStationFeature(latestSatData.issData, 'ISS (ZARYA)', 25544, 'station')
                );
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

        if (data.issData) {
            setSourceData(map, 'iss', toStationFeature(data.issData, 'ISS (ZARYA)', 25544, 'station'));
        }

        if (data.tiangongData) {
            setSourceData(
                map,
                'tiangong',
                toStationFeature(data.tiangongData, 'CSS (TIANHE)', 48274, 'station')
            );
        }

        if (data.hubbleData) {
            setSourceData(
                map,
                'hubble',
                toStationFeature(data.hubbleData, 'HST', 20580, 'telescope')
            );
        }

        const selectedSat = data.selectedEntity?.kind === 'satellite' ? data.selectedEntity : null;
        const selectedSatId = selectedSat ? String(selectedSat.properties.id) : null;

        const ringFeatures: Feature<MultiLineString>[] = [];
        const fillFeatures: Feature<Polygon>[] = [];
        const addedIds = new Set<string>();

        const pushFootprint = (
            id: string,
            name: string,
            lat: number,
            lon: number,
            altKm: number,
            color: string,
            selected: boolean
        ) => {
            if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(altKm) || altKm <= 0) {
                return;
            }
            const { ring, fill } = computeFootprintGeometry(lat, lon, altKm, {
                id,
                name,
                color,
                selected
            });
            ringFeatures.push(ring);
            fillFeatures.push(fill);
            addedIds.add(id);
        };

        if (state.layers.satFootprints) {
            if (state.layers.iss && data.issData) {
                const id = String(data.issData.id ?? 25544);
                pushFootprint(
                    id,
                    data.issData.name ?? 'ISS (ZARYA)',
                    data.issData.latitude,
                    data.issData.longitude,
                    data.issData.altitude_km,
                    CATEGORY_COLORS.station,
                    selectedSatId === id
                );
            }
            if (state.layers.tiangong && data.tiangongData) {
                const id = String(data.tiangongData.id ?? 48274);
                pushFootprint(
                    id,
                    data.tiangongData.name ?? 'CSS (TIANHE)',
                    data.tiangongData.latitude,
                    data.tiangongData.longitude,
                    data.tiangongData.altitude_km,
                    '#2dd4bf',
                    selectedSatId === id
                );
            }
            if (state.layers.hubble && data.hubbleData) {
                const id = String(data.hubbleData.id ?? 20580);
                pushFootprint(
                    id,
                    data.hubbleData.name ?? 'HST',
                    data.hubbleData.latitude,
                    data.hubbleData.longitude,
                    data.hubbleData.altitude_km,
                    CATEGORY_COLORS.telescope,
                    selectedSatId === id
                );
            }
        }

        if (selectedSat && selectedSatId && !addedIds.has(selectedSatId)) {
            const [lon, lat] = selectedSat.coordinates;
            pushFootprint(
                selectedSatId,
                selectedSat.properties.name,
                lat,
                lon,
                selectedSat.properties.altitude_km,
                CATEGORY_COLORS[selectedSat.properties.category] ?? '#38bdf8',
                true
            );
        }

        setSourceData(map, 'sat-footprints-fill', {
            type: 'FeatureCollection',
            features: fillFeatures
        });
        setSourceData(map, 'sat-footprints-line', {
            type: 'FeatureCollection',
            features: ringFeatures
        });

        if (selectedSat) {
            setSourceData(map, 'sat-selected', {
                type: 'FeatureCollection',
                features: [
                    {
                        type: 'Feature',
                        geometry: {
                            type: 'Point',
                            coordinates: selectedSat.coordinates
                        },
                        properties: {
                            color: CATEGORY_COLORS[selectedSat.properties.category] ?? '#38bdf8'
                        }
                    }
                ]
            });
            setLayerVisibility(map, 'sat-selected-ring', true);
        } else {
            setSourceData(map, 'sat-selected', EMPTY_FC);
            setLayerVisibility(map, 'sat-selected-ring', false);
        }

        const hasFootprints = ringFeatures.length > 0;
        setLayerVisibility(map, 'sat-footprints-fill', hasFootprints);
        setLayerVisibility(map, 'sat-footprints-line', hasFootprints);
        setLayerVisibility(map, 'starlink-layer', Boolean(state.layers.starlink));
        setLayerVisibility(map, 'iridium-layer', Boolean(state.layers.iridium));
        setLayerVisibility(map, 'gps-layer', Boolean(state.layers.gps));
        setLayerVisibility(map, 'iss-track-layer', Boolean(state.layers.issTrack));
        setLayerVisibility(map, 'hubble-layer', Boolean(state.layers.hubble));
        setLayerVisibility(map, 'tiangong-layer', Boolean(state.layers.tiangong));
        setLayerVisibility(map, 'iss-layer', Boolean(state.layers.iss));
    }
};
