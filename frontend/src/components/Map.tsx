import type { Feature, FeatureCollection, MultiLineString } from 'geojson';
import maplibregl, {
    type Map as MapLibreMap,
    type MapLayerMouseEvent,
    type StyleSpecification
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAurora } from '../hooks/useAurora';
import { useTerminator } from '../hooks/useTerminator';
import { useTvNavigation } from '../hooks/useTvNavigation';
import { useWeather } from '../hooks/useWeather';
import { MAP_LAYERS } from '../layers';
import { isMapAlive, setLayerVisibility } from '../layers/icons';
import { registerNightLightsProtocol } from '../layers/nightLightsProtocol';
import { useDashboardStore } from '../store/useDashboardStore';
import type {
    ConstellationMap,
    LayerVisibilityState,
    MapLayerData,
    MapLayerState,
    MapProjectionId,
    MapStyleId,
    MoonTelemetry,
    OrbitalPosition,
    SelectedMapEntity
} from '../types/telemetry';
import { parseInspectableFeature } from '../utils/entityParser';
import { computeFootprintRadiusKm } from '../utils/orbital';
import EntityDetailCard from './overlays/EntityDetailCard';
import MapHudOverlays from './overlays/MapHudOverlays';
import RadarPlaybackBar from './overlays/RadarPlaybackBar';

registerNightLightsProtocol();

const BASE_STYLES: readonly MapStyleId[] = ['satellite', 'dark', 'light', 'grey'];

const INTERACTIVE_LAYER_PRIORITY = [
    'home-layer',
    'iss-layer',
    'tiangong-layer',
    'hubble-layer',
    'volcanoes-layer',
    'wildfires-layer',
    'earthquakes-layer',
    'flights-layer',
    'ships-layer',
    'gps-layer',
    'iridium-layer',
    'starlink-layer',
    'cables-hit-layer'
] as const;

function buildInitialStyle(
    initialStyle: MapStyleId,
    initialProjection: MapProjectionId
): StyleSpecification {
    return {
        version: 8,
        projection: { type: initialProjection },
        glyphs: 'https://fonts.openmaptiles.org/{fontstack}/{range}.pbf',
        sources: {
            satellite: {
                type: 'raster',
                tiles: [
                    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
                ],
                tileSize: 256,
                attribution: '© Esri, © USGS, © NOAA'
            },
            dark: {
                type: 'raster',
                tiles: ['https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'],
                tileSize: 256,
                attribution: '&copy; OpenStreetMap &copy; CARTO'
            },
            light: {
                type: 'raster',
                tiles: ['https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'],
                tileSize: 256,
                attribution: '&copy; OpenStreetMap &copy; CARTO'
            },
            grey: {
                type: 'raster',
                tiles: ['https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png'],
                tileSize: 256,
                attribution: '&copy; OpenStreetMap &copy; CARTO'
            }
        },
        layers: BASE_STYLES.map((id) => ({
            id: `${id}-layer`,
            type: 'raster',
            source: id,
            minzoom: 0,
            maxzoom: 19,
            layout: { visibility: initialStyle === id ? 'visible' : 'none' }
        }))
    };
}

function isEntityLayerVisible(entity: SelectedMapEntity, layers: LayerVisibilityState): boolean {
    switch (entity.kind) {
        case 'flight':
            return layers.flights;
        case 'ship':
            return layers.ships;
        case 'earthquake':
            return layers.earthquakes;
        case 'volcano':
            return layers.volcanoes;
        case 'wildfire':
            return layers.wildfires;
        case 'cable':
            return layers.cables;
        case 'satellite': {
            const idStr = String(entity.properties.id);
            if (idStr === '25544') return layers.iss;
            if (idStr === '48274') return layers.tiangong;
            if (idStr === '20580' || entity.properties.category === 'telescope') return layers.hubble;
            if (entity.properties.category === 'gps') return layers.gps;
            if (entity.properties.category === 'iridium') return layers.iridium;
            if (entity.properties.category === 'starlink') return layers.starlink;
            return layers.iss || layers.tiangong || layers.hubble;
        }
    }
}

interface MapProps {
    moonData: MoonTelemetry | null;
    issData: OrbitalPosition | null;
    issTrack: Feature<MultiLineString> | null;
    tiangongData: OrbitalPosition | null;
    hubbleData: OrbitalPosition | null;
    constellations: ConstellationMap;
    earthquakeData: FeatureCollection | null;
    volcanoData: FeatureCollection | null;
    wildfireData: FeatureCollection | null;
    flightData: FeatureCollection | null;
    shipData: FeatureCollection | null;
}

export default function Map({
    moonData,
    issData,
    issTrack,
    tiangongData,
    hubbleData,
    constellations,
    earthquakeData,
    volcanoData,
    wildfireData,
    flightData,
    shipData
}: MapProps) {
    const mapStyle = useDashboardStore((s) => s.mapStyle);
    const projection = useDashboardStore((s) => s.projection);
    const layers = useDashboardStore((s) => s.layers);
    const dayNightMode = useDashboardStore((s) => s.dayNightMode);
    const showDateLine = useDashboardStore((s) => s.showDateLine);
    const showTimezones = useDashboardStore((s) => s.showTimezones);
    const focusLocation = useDashboardStore((s) => s.focusLocation);
    const locate = useDashboardStore((s) => s.locate);
    const homeLocation = useDashboardStore((s) => s.homeLocation);
    const pickingHomeLocation = useDashboardStore((s) => s.pickingHomeLocation);
    const setHomeLocation = useDashboardStore((s) => s.setHomeLocation);
    const setPickingHomeLocation = useDashboardStore((s) => s.setPickingHomeLocation);
    const setShowLocalSky = useDashboardStore((s) => s.setShowLocalSky);

    const { twilightCollection, subsolarPoint } = useTerminator();
    const {
        radarPath,
        host: radarHost,
        pastFrames,
        nowcastFrames
    } = useWeather(layers.precipitation);
    const { auroraData } = useAurora(layers.aurora);

    const radarFrames = useMemo(
        () => [...pastFrames, ...nowcastFrames],
        [pastFrames, nowcastFrames]
    );
    const [radarFrameIndex, setRadarFrameIndex] = useState(0);
    const [isRadarPlaying, setIsRadarPlaying] = useState(true);

    useEffect(() => {
        if (radarFrames.length > 0) {
            setRadarFrameIndex(radarFrames.length - 1);
        }
    }, [radarFrames]);

    useEffect(() => {
        if (!layers.precipitation || !isRadarPlaying || radarFrames.length <= 1) return;
        const isLast = radarFrameIndex >= radarFrames.length - 1;
        const delay = isLast ? 1400 : 750;
        const timer = setTimeout(() => {
            setRadarFrameIndex((prev) => (prev + 1) % radarFrames.length);
        }, delay);
        return () => clearTimeout(timer);
    }, [layers.precipitation, isRadarPlaying, radarFrameIndex, radarFrames.length]);

    const activeRadarPath =
        radarFrames.length > 0
            ? (radarFrames[Math.min(radarFrameIndex, radarFrames.length - 1)]?.path ?? radarPath)
            : radarPath;

    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<MapLibreMap | null>(null);
    const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null);
    const [isMapLoaded, setIsMapLoaded] = useState(false);
    const [selectedEntity, setSelectedEntity] = useState<SelectedMapEntity | null>(null);

    useTvNavigation(mapInstance);

    const activeSelectedEntity = useMemo<SelectedMapEntity | null>(() => {
        if (!selectedEntity) return null;
        if (selectedEntity.kind !== 'satellite') return selectedEntity;

        const idStr = String(selectedEntity.properties.id);
        let live: OrbitalPosition | null = null;
        if (idStr === '25544' && issData) live = issData;
        else if (idStr === '48274' && tiangongData) live = tiangongData;
        else if (idStr === '20580' && hubbleData) live = hubbleData;

        if (!live) return selectedEntity;

        const altitudeKm = Number.isFinite(live.altitude_km) ? live.altitude_km : live.altitude;
        return {
            kind: 'satellite',
            coordinates: [live.longitude, live.latitude],
            properties: {
                ...selectedEntity.properties,
                altitude_km: altitudeKm,
                velocity_kms: live.velocity_kms ?? selectedEntity.properties.velocity_kms,
                inclination_deg: live.inclination_deg ?? selectedEntity.properties.inclination_deg,
                period_min: live.period_min ?? selectedEntity.properties.period_min,
                footprint_radius_km:
                    live.footprint_radius_km ?? computeFootprintRadiusKm(altitudeKm)
            }
        };
    }, [selectedEntity, issData, tiangongData, hubbleData]);

    useEffect(() => {
        if (mapRef.current || !containerRef.current) return;

        const initial = useDashboardStore.getState();
        const map = new maplibregl.Map({
            container: containerRef.current,
            renderWorldCopies: true,
            style: buildInitialStyle(initial.mapStyle, initial.projection),
            center: [0, 0],
            zoom: 1.5,
            attributionControl: false
        });

        map.addControl(new maplibregl.AttributionControl(), 'bottom-right');
        map.addControl(new maplibregl.NavigationControl(), 'top-right');

        map.on('load', () => {
            MAP_LAYERS.forEach((layerDef) => {
                try {
                    layerDef.init(map);
                } catch (err) {
                    console.error(`Failed to init layer '${layerDef.id}':`, err);
                }
            });
            setIsMapLoaded(true);
        });

        mapRef.current = map;
        setMapInstance(map);

        return () => {
            setIsMapLoaded(false);
            setMapInstance(null);
            map.remove();
            mapRef.current = null;
        };
    }, []);

    useEffect(() => {
        const map = mapRef.current;
        if (!isMapLoaded || !isMapAlive(map)) return;
        try {
            map.setProjection({ type: projection });
        } catch (err) {
            console.warn('Failed to switch map projection:', err);
        }
    }, [projection, isMapLoaded]);

    useEffect(() => {
        const map = mapRef.current;
        if (!isMapLoaded || !isMapAlive(map)) return;

        BASE_STYLES.forEach((id) => {
            setLayerVisibility(map, `${id}-layer`, mapStyle === id);
        });

        const state: MapLayerState = { layers, dayNightMode, showDateLine, showTimezones };
        const data: MapLayerData = {
            twilightCollection,
            subsolarPoint,
            radarPath,
            activeRadarPath,
            radarHost,
            auroraData,
            earthquakeData,
            volcanoData,
            wildfireData,
            shipData,
            flightData,
            moonData,
            issData,
            issTrack,
            tiangongData,
            hubbleData,
            homeLocation,
            selectedEntity: activeSelectedEntity,
            constellations
        };

        MAP_LAYERS.forEach((layerDef) => {
            try {
                layerDef.update(map, state, data);
            } catch (err) {
                console.error(`Failed to update layer '${layerDef.id}':`, err);
            }
        });
    }, [
        isMapLoaded,
        mapStyle,
        layers,
        dayNightMode,
        showDateLine,
        showTimezones,
        twilightCollection,
        subsolarPoint,
        radarPath,
        activeRadarPath,
        radarHost,
        auroraData,
        earthquakeData,
        volcanoData,
        wildfireData,
        shipData,
        flightData,
        moonData,
        issData,
        issTrack,
        tiangongData,
        hubbleData,
        homeLocation,
        activeSelectedEntity,
        constellations
    ]);

    useEffect(() => {
        if (!isMapLoaded || !dayNightMode) return;
        const interval = setInterval(() => {
            const map = mapRef.current;
            if (!isMapAlive(map)) return;
            const cityLayer = MAP_LAYERS.find((l) => l.id === 'cityLights');
            cityLayer?.update(map, { layers, dayNightMode, showDateLine, showTimezones }, {});
        }, 60000);
        return () => clearInterval(interval);
    }, [isMapLoaded, dayNightMode, layers, showDateLine, showTimezones]);

    useEffect(() => {
        if (!isMapLoaded || !layers.earthquakes) return;

        let animationId: number | undefined;
        let pulseFrame = 0;

        const animatePulse = () => {
            const map = mapRef.current;
            if (isMapAlive(map) && map.getLayer('earthquakes-pulse')) {
                pulseFrame += 0.05;
                const opacity = ((Math.sin(pulseFrame) + 1) / 2) * 0.7;
                map.setPaintProperty('earthquakes-pulse', 'circle-opacity', opacity);
            }
            animationId = requestAnimationFrame(animatePulse);
        };

        animationId = requestAnimationFrame(animatePulse);
        return () => {
            if (animationId !== undefined) cancelAnimationFrame(animationId);
        };
    }, [isMapLoaded, layers.earthquakes]);

    useEffect(() => {
        const map = mapRef.current;
        if (!isMapLoaded || !isMapAlive(map) || !focusLocation) return;
        map.flyTo({
            center: [focusLocation.lon, focusLocation.lat],
            zoom: focusLocation.zoom || 4,
            speed: 1.5,
            curve: 1
        });
    }, [focusLocation, isMapLoaded]);

    // Priority-ordered universal click & hover inspection (plus Home Pin pick mode)
    useEffect(() => {
        const map = mapRef.current;
        if (!isMapLoaded || !isMapAlive(map)) return;

        const getExistingLayers = () =>
            INTERACTIVE_LAYER_PRIORITY.filter((id) => Boolean(map.getLayer(id)));

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && useDashboardStore.getState().pickingHomeLocation) {
                setPickingHomeLocation(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);

        const onMapClick = (event: MapLayerMouseEvent) => {
            if (useDashboardStore.getState().pickingHomeLocation) {
                const existingLabel = useDashboardStore.getState().homeLocation?.label || 'Home';
                setHomeLocation({
                    lat: Math.round(event.lngLat.lat * 10000) / 10000,
                    lon: Math.round(event.lngLat.lng * 10000) / 10000,
                    label: existingLabel
                });
                return;
            }

            const queryLayers = getExistingLayers();
            if (queryLayers.length === 0) {
                setSelectedEntity(null);
                return;
            }
            const { x, y } = event.point;
            const hits = map.queryRenderedFeatures(
                [
                    [x - 6, y - 6],
                    [x + 6, y + 6]
                ],
                { layers: queryLayers }
            );
            if (hits.length === 0) {
                setSelectedEntity(null);
                return;
            }

            let bestFeature = hits[0];
            let bestRank = INTERACTIVE_LAYER_PRIORITY.indexOf(
                bestFeature.layer.id as (typeof INTERACTIVE_LAYER_PRIORITY)[number]
            );
            for (let i = 1; i < hits.length; i++) {
                const rank = INTERACTIVE_LAYER_PRIORITY.indexOf(
                    hits[i].layer.id as (typeof INTERACTIVE_LAYER_PRIORITY)[number]
                );
                if (rank !== -1 && (bestRank === -1 || rank < bestRank)) {
                    bestFeature = hits[i];
                    bestRank = rank;
                }
            }

            if (bestFeature.layer.id === 'home-layer') {
                setShowLocalSky(true);
                return;
            }

            const coords: [number, number] =
                bestFeature.geometry && bestFeature.geometry.type === 'Point'
                    ? [bestFeature.geometry.coordinates[0], bestFeature.geometry.coordinates[1]]
                    : [event.lngLat.lng, event.lngLat.lat];

            const parsed = parseInspectableFeature(
                bestFeature.layer.id,
                (bestFeature.properties ?? {}) as Record<string, unknown>,
                coords
            );
            setSelectedEntity(parsed);
        };

        const onMouseMove = (event: MapLayerMouseEvent) => {
            if (useDashboardStore.getState().pickingHomeLocation) {
                map.getCanvas().style.cursor = 'crosshair';
                return;
            }
            if (map.isMoving()) return;
            const queryLayers = getExistingLayers();
            if (queryLayers.length === 0) {
                map.getCanvas().style.cursor = '';
                return;
            }
            const { x, y } = event.point;
            const hits = map.queryRenderedFeatures(
                [
                    [x - 5, y - 5],
                    [x + 5, y + 5]
                ],
                { layers: queryLayers }
            );
            map.getCanvas().style.cursor = hits.length > 0 ? 'pointer' : '';
        };

        map.on('click', onMapClick);
        map.on('mousemove', onMouseMove);

        return () => {
            window.removeEventListener('keydown', onKeyDown);
            map.off('click', onMapClick);
            map.off('mousemove', onMouseMove);
            if (isMapAlive(map)) {
                map.getCanvas().style.cursor = '';
            }
        };
    }, [isMapLoaded, setHomeLocation, setPickingHomeLocation, setShowLocalSky]);

    // Dismiss detail card if its owning layer is toggled off
    useEffect(() => {
        if (selectedEntity && !isEntityLayerVisible(selectedEntity, layers)) {
            setSelectedEntity(null);
        }
    }, [layers, selectedEntity]);

    return (
        <div className="map-wrap relative w-full h-full bg-[#0b0e14]">
            <div ref={containerRef} className="w-full h-full absolute inset-0" />
            <MapHudOverlays mapInstance={mapInstance} isMapLoaded={isMapLoaded} />
            {pickingHomeLocation && (
                <div className="absolute top-28 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2 rounded-full bg-emerald-950/90 border border-emerald-400/60 backdrop-blur-xl text-xs font-mono text-emerald-200 shadow-2xl pointer-events-auto">
                    <span>Click anywhere on the map to place your Home Pin</span>
                    <button
                        type="button"
                        onClick={() => setPickingHomeLocation(false)}
                        className="text-emerald-400 hover:text-white uppercase text-[0.65rem]"
                    >
                        Cancel
                    </button>
                </div>
            )}
            {layers.precipitation && (
                <RadarPlaybackBar
                    frames={radarFrames}
                    pastCount={pastFrames.length}
                    activeIndex={radarFrameIndex}
                    isPlaying={isRadarPlaying}
                    onTogglePlay={() => setIsRadarPlaying((p) => !p)}
                    onSelectIndex={(idx) => {
                        setIsRadarPlaying(false);
                        setRadarFrameIndex(idx);
                    }}
                />
            )}
            <EntityDetailCard
                entity={activeSelectedEntity}
                onClose={() => setSelectedEntity(null)}
                onLocate={locate}
            />
        </div>
    );
}
