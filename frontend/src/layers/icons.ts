import type { FeatureCollection } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap, RasterTileSource } from 'maplibre-gl';

export const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };

type InternalMap = MapLibreMap & { _removed?: boolean; style?: unknown };

export function isMapAlive(map: MapLibreMap | null | undefined): map is MapLibreMap {
    const internal = map as InternalMap | null | undefined;
    return Boolean(internal && internal.style && !internal._removed);
}

export function setLayerVisibility(
    map: MapLibreMap | null | undefined,
    layerId: string,
    visible: boolean
): void {
    if (isMapAlive(map) && map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
    }
}

export function setSourceData(
    map: MapLibreMap | null | undefined,
    sourceId: string,
    data: FeatureCollection | GeoJSON.GeoJSON | string | null | undefined
): void {
    if (!isMapAlive(map) || !data) return;
    const source = map.getSource(sourceId);
    if (source && 'setData' in source && typeof (source as GeoJSONSource).setData === 'function') {
        (source as GeoJSONSource).setData(data as GeoJSON.GeoJSON | string);
    }
}

export function setSourceTiles(
    map: MapLibreMap | null | undefined,
    sourceId: string,
    tiles: string[]
): void {
    if (!isMapAlive(map)) return;
    const source = map.getSource(sourceId);
    if (source && 'setTiles' in source && typeof (source as RasterTileSource).setTiles === 'function') {
        (source as RasterTileSource).setTiles(tiles);
    }
}

export function setupVolcanoIcons(map: MapLibreMap): void {
    const createTriangleIcon = (fillColor: string, borderColor: string, iconName: string) => {
        if (!isMapAlive(map) || map.hasImage(iconName)) return;
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = fillColor;
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(size / 2, 2);
        ctx.lineTo(size - 2, size - 2);
        ctx.lineTo(2, size - 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        map.addImage(iconName, ctx.getImageData(0, 0, size, size));
    };

    createTriangleIcon('#dc2626', '#7f1d1d', 'volcano-high');
    createTriangleIcon('#f97316', '#c2410c', 'volcano-medium');
    createTriangleIcon('#9ca3af', '#6b7280', 'volcano-low');
}

export function setupFlightIcons(map: MapLibreMap): void {
    const createPlaneIcon = (fillColor: string, iconName: string) => {
        if (!isMapAlive(map) || map.hasImage(iconName)) return;
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = fillColor;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.25;

        ctx.beginPath();
        ctx.moveTo(12, 2);
        ctx.lineTo(14.5, 9);
        ctx.lineTo(22, 13.5);
        ctx.lineTo(14.5, 13.5);
        ctx.lineTo(14, 19);
        ctx.lineTo(17, 21.5);
        ctx.lineTo(12, 20);
        ctx.lineTo(7, 21.5);
        ctx.lineTo(10, 19);
        ctx.lineTo(9.5, 13.5);
        ctx.lineTo(2, 13.5);
        ctx.lineTo(9.5, 9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        map.addImage(iconName, ctx.getImageData(0, 0, size, size), { pixelRatio: 2 });
    };

    createPlaneIcon('#34d399', 'plane-low');
    createPlaneIcon('#38bdf8', 'plane-mid');
    createPlaneIcon('#c084fc', 'plane-high');
}

export function setupShipIcons(map: MapLibreMap): void {
    const createShipIcon = (fillColor: string, iconName: string) => {
        if (!isMapAlive(map) || map.hasImage(iconName)) return;
        const size = 20;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = fillColor;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.1;

        ctx.beginPath();
        ctx.moveTo(10, 2);
        ctx.lineTo(16, 18);
        ctx.lineTo(10, 15.5);
        ctx.lineTo(4, 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        map.addImage(iconName, ctx.getImageData(0, 0, size, size), { pixelRatio: 2 });
    };

    createShipIcon('#22c55e', 'ship-cargo');
    createShipIcon('#f87171', 'ship-tanker');
    createShipIcon('#38bdf8', 'ship-passenger');
    createShipIcon('#fbbf24', 'ship-special');
    createShipIcon('#06b6d4', 'ship-other');
}

export function setupTiangongIcon(map: MapLibreMap): void {
    if (!isMapAlive(map) || map.hasImage('tiangong-icon')) return;
    const size = 28;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(2, 11, 8, 6);
    ctx.fillRect(18, 11, 8, 6);

    ctx.fillStyle = '#2dd4bf';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(14, 5);
    ctx.lineTo(19, 14);
    ctx.lineTo(14, 23);
    ctx.lineTo(9, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    map.addImage('tiangong-icon', ctx.getImageData(0, 0, size, size), { pixelRatio: 1.5 });
}

export function setupHubbleIcon(map: MapLibreMap): void {
    if (!isMapAlive(map) || map.hasImage('hubble-icon')) return;
    const size = 28;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Twin solar wing panels
    ctx.fillStyle = '#c084fc';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 0.8;
    ctx.fillRect(1, 11, 8, 6);
    ctx.strokeRect(1, 11, 8, 6);
    ctx.fillRect(19, 11, 8, 6);
    ctx.strokeRect(19, 11, 8, 6);

    // Metallic optical tube
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#7c3aed';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(10.5, 4, 7, 20, 2.5);
    ctx.fill();
    ctx.stroke();

    // Aperture ring accent
    ctx.fillStyle = '#7c3aed';
    ctx.fillRect(11.5, 5.5, 5, 3);

    // Crisp outer highlight dot on aft dome
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(14, 19.5, 1.4, 0, Math.PI * 2);
    ctx.fill();

    map.addImage('hubble-icon', ctx.getImageData(0, 0, size, size), { pixelRatio: 1.5 });
}

export function setupWildfireIcon(map: MapLibreMap): void {
    if (!isMapAlive(map) || map.hasImage('wildfire-icon')) return;
    const size = 24;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Outer crimson-orange flame silhouette
    ctx.fillStyle = '#ea580c';
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(12, 2);
    ctx.bezierCurveTo(15.5, 6.5, 19.5, 9.5, 19.5, 14.5);
    ctx.bezierCurveTo(19.5, 19, 16.2, 22, 12, 22);
    ctx.bezierCurveTo(7.8, 22, 4.5, 19, 4.5, 14.5);
    ctx.bezierCurveTo(4.5, 11.2, 6.5, 8.2, 8.2, 6.8);
    ctx.bezierCurveTo(8, 9.2, 9.2, 10.2, 10, 10.2);
    ctx.bezierCurveTo(9.2, 6.8, 10.6, 4.2, 12, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner bright amber-yellow flame core
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(12, 10);
    ctx.bezierCurveTo(14.5, 12.6, 15.8, 14.8, 15.5, 17);
    ctx.bezierCurveTo(15.2, 19.3, 13.8, 20.5, 12, 20.5);
    ctx.bezierCurveTo(10.2, 20.5, 8.8, 19.3, 8.5, 17);
    ctx.bezierCurveTo(8.2, 14.8, 9.5, 12.6, 12, 10);
    ctx.closePath();
    ctx.fill();

    map.addImage('wildfire-icon', ctx.getImageData(0, 0, size, size), { pixelRatio: 2 });
}

export function setupHomePinIcon(map: MapLibreMap): void {
    if (!isMapAlive(map) || map.hasImage('home-pin-icon')) return;
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Outer map-pin teardrop in emerald
    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(16, 12, 9, Math.PI, 0, false);
    ctx.quadraticCurveTo(25, 19, 16, 29);
    ctx.quadraticCurveTo(7, 19, 7, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner bright home dot
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(16, 12, 3.5, 0, Math.PI * 2);
    ctx.fill();

    map.addImage('home-pin-icon', ctx.getImageData(0, 0, size, size), { pixelRatio: 2 });
}

function loadImageIntoMap(map: MapLibreMap, imageName: string, url: string): Promise<boolean> {
    return new Promise((resolve) => {
        if (!isMapAlive(map) || map.hasImage(imageName)) {
            resolve(true);
            return;
        }

        const img = new Image();
        img.onload = () => {
            if (isMapAlive(map) && !map.hasImage(imageName)) {
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = img.naturalWidth || img.width || 64;
                    canvas.height = img.naturalHeight || img.height || 64;
                    const ctx = canvas.getContext('2d');
                    if (ctx) {
                        ctx.drawImage(img, 0, 0);
                        map.addImage(imageName, ctx.getImageData(0, 0, canvas.width, canvas.height));
                    }
                } catch (err) {
                    console.error(`Error adding image ${imageName}:`, err);
                }
            }
            resolve(true);
        };
        img.onerror = () => resolve(false);
        img.src = url;
    });
}

export function loadISSImage(map: MapLibreMap): Promise<boolean> {
    return loadImageIntoMap(map, 'iss-icon', '/assets/iss.png?v=2');
}

export function loadSunImage(map: MapLibreMap): Promise<boolean> {
    return loadImageIntoMap(map, 'sun-icon', '/assets/sun.png?v=2');
}
