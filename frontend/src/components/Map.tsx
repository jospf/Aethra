import type { Feature, FeatureCollection, MultiLineString, Point } from 'geojson';
import maplibregl, {
    type Map as MapLibreMap,
    type MapLayerMouseEvent,
    type StyleSpecification
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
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
    FlightProperties,
    MapLayerData,
    MapLayerState,
    MapProjectionId,
    MapStyleId,
    MoonTelemetry,
    OrbitalPosition,
    SelectedTrafficEntity,
    ShipProperties
} from '../types/telemetry';
import MapHudOverlays from './overlays/MapHudOverlays';
import TrafficDetailCard from './overlays/TrafficDetailCard';

registerNightLightsProtocol();

const BASE_STYLES: readonly MapStyleId[] = ['satellite', 'dark', 'light', 'grey'];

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

interface MapProps {
    moonData: MoonTelemetry | null;
    issData: OrbitalPosition | null;
    issTrack: Feature<MultiLineString> | null;
    tiangongData: OrbitalPosition | null;
    constellations: ConstellationMap;
    earthquakeData: FeatureCollection | null;
    volcanoData: FeatureCollection | null;
    flightData: FeatureCollection | null;
    shipData: FeatureCollection | null;
}

export default function Map({
    moonData,
    issData,
    issTrack,
    tiangongData,
    constellations,
    earthquakeData,
    volcanoData,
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

    const { twilightCollection, subsolarPoint } = useTerminator();
    const { radarPath, host: radarHost } = useWeather(layers.precipitation);
    const { auroraData } = useAurora(layers.aurora);

    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<MapLibreMap | null>(null);
    const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null);
    const [isMapLoaded, setIsMapLoaded] = useState(false);
    const [selectedEntity, setSelectedEntity] = useState<SelectedTrafficEntity | null>(null);

    useTvNavigation(mapInstance);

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
            radarHost,
            auroraData,
            earthquakeData,
            volcanoData,
            shipData,
            flightData,
            moonData,
            issData,
            issTrack,
            tiangongData,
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
        radarHost,
        auroraData,
        earthquakeData,
        volcanoData,
        shipData,
        flightData,
        moonData,
        issData,
        issTrack,
        tiangongData,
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

    // Interactive click & hover inspection for flights and ships
    useEffect(() => {
        const map = mapRef.current;
        if (!isMapLoaded || !isMapAlive(map)) return;

        const interactiveLayers = ['flights-layer', 'ships-layer'];

        const onMouseEnter = () => {
            map.getCanvas().style.cursor = 'pointer';
        };
        const onMouseLeave = () => {
            map.getCanvas().style.cursor = '';
        };
        const onFlightClick = (event: MapLayerMouseEvent) => {
            const feature = event.features?.[0];
            if (!feature) return;
            const coords = (feature.geometry as Point).coordinates;
            setSelectedEntity({
                kind: 'flight',
                coordinates: [coords[0], coords[1]],
                properties: feature.properties as unknown as FlightProperties
            });
        };
        const onShipClick = (event: MapLayerMouseEvent) => {
            const feature = event.features?.[0];
            if (!feature) return;
            const coords = (feature.geometry as Point).coordinates;
            setSelectedEntity({
                kind: 'ship',
                coordinates: [coords[0], coords[1]],
                properties: feature.properties as unknown as ShipProperties
            });
        };
        const onMapClick = (event: MapLayerMouseEvent) => {
            const hits = map.queryRenderedFeatures(event.point, {
                layers: interactiveLayers.filter((id) => Boolean(map.getLayer(id)))
            });
            if (hits.length === 0) {
                setSelectedEntity(null);
            }
        };

        interactiveLayers.forEach((layerId) => {
            if (!map.getLayer(layerId)) return;
            map.on('mouseenter', layerId, onMouseEnter);
            map.on('mouseleave', layerId, onMouseLeave);
        });
        if (map.getLayer('flights-layer')) map.on('click', 'flights-layer', onFlightClick);
        if (map.getLayer('ships-layer')) map.on('click', 'ships-layer', onShipClick);
        map.on('click', onMapClick);

        return () => {
            interactiveLayers.forEach((layerId) => {
                map.off('mouseenter', layerId, onMouseEnter);
                map.off('mouseleave', layerId, onMouseLeave);
            });
            map.off('click', 'flights-layer', onFlightClick);
            map.off('click', 'ships-layer', onShipClick);
            map.off('click', onMapClick);
        };
    }, [isMapLoaded]);

    // Dismiss detail card if its layer is toggled off
    useEffect(() => {
        if (selectedEntity?.kind === 'flight' && !layers.flights) {
            setSelectedEntity(null);
        } else if (selectedEntity?.kind === 'ship' && !layers.ships) {
            setSelectedEntity(null);
        }
    }, [layers.flights, layers.ships, selectedEntity]);

    return (
        <div className="map-wrap relative w-full h-full bg-[#0b0e14]">
            <div ref={containerRef} className="w-full h-full absolute inset-0" />
            <MapHudOverlays mapInstance={mapInstance} isMapLoaded={isMapLoaded} />
            <TrafficDetailCard
                entity={selectedEntity}
                onClose={() => setSelectedEntity(null)}
            />
        </div>
    );
}
