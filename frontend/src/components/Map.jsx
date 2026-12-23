import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useDashboardStore } from '../store/useDashboardStore';
import { useTerminator } from '../hooks/useTerminator';
import { useWeather } from '../hooks/useWeather';
import { useAurora } from '../hooks/useAurora';
import { useShips } from '../hooks/useShips';
import { useFlights } from '../hooks/useFlights';
import { useTvNavigation } from '../hooks/useTvNavigation';
import { registerNightLightsProtocol } from '../layers/nightLightsProtocol';
import { MAP_LAYERS } from '../layers';
import { isMapAlive, setLayerVisibility } from '../layers/icons';
import MapHudOverlays from './overlays/MapHudOverlays';

// Register custom nightlights:// protocol once before any map initializes
registerNightLightsProtocol();

const BASE_STYLES = ['satellite', 'dark', 'light', 'grey'];

function buildInitialStyle(initialStyle, initialProjection) {
    return {
        version: 8,
        projection: { type: initialProjection },
        glyphs: 'https://fonts.openmaptiles.org/{fontstack}/{range}.pbf',
        sources: {
            satellite: {
                type: 'raster',
                tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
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

export default function Map({
    moonData,
    issData,
    issTrack,
    tiangongData,
    constellations,
    earthquakeData,
    volcanoData
}) {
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
    const { shipData } = useShips(layers.ships);
    const { flightData } = useFlights(layers.flights);

    const containerRef = useRef(null);
    const mapRef = useRef(null);
    const [mapInstance, setMapInstance] = useState(null);
    const [isMapLoaded, setIsMapLoaded] = useState(false);

    useTvNavigation(mapInstance);

    // Initialize single WebGL MapLibre GL v5 instance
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

    // Switch between 2D Mercator and 3D Globe projection
    useEffect(() => {
        const map = mapRef.current;
        if (!isMapLoaded || !isMapAlive(map)) return;
        try {
            map.setProjection({ type: projection });
        } catch (err) {
            console.warn('Failed to switch map projection:', err);
        }
    }, [projection, isMapLoaded]);

    // Sync base map styles and all registered overlay layers
    useEffect(() => {
        const map = mapRef.current;
        if (!isMapLoaded || !isMapAlive(map)) return;

        BASE_STYLES.forEach((id) => {
            setLayerVisibility(map, `${id}-layer`, mapStyle === id);
        });

        const state = { layers, dayNightMode, showDateLine, showTimezones };
        const data = {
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

    // Periodic refresh of the day/night tile bucket (every 60s check, rotates every 3 min)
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

    // Smooth earthquake pulse animation — only active while earthquakes layer is visible
    useEffect(() => {
        if (!isMapLoaded || !layers.earthquakes) return;

        let animationId;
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
            if (animationId) cancelAnimationFrame(animationId);
        };
    }, [isMapLoaded, layers.earthquakes]);

    // Handle flyTo locate requests from Sidebar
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

    return (
        <div className="map-wrap relative w-full h-full bg-[#0b0e14]">
            <div ref={containerRef} className="w-full h-full absolute inset-0" />
            <MapHudOverlays mapInstance={mapInstance} isMapLoaded={isMapLoaded} />
        </div>
    );
}
