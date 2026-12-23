import maplibregl from 'maplibre-gl';
import type { SubsolarPoint } from '../types/telemetry';
import { getSubsolarPoint } from '../utils/terminator';

const PROTOCOL_NAME = 'nightlights';
const TIME_BUCKET_MS = 180000;
const GRID_SIZE = 65;
const TILE_SIZE = 256;
const MAX_CACHE_ENTRIES = 160;

export const BLACK_MARBLE_WMTS_BASE =
    'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8';
export const BLACK_MARBLE_TILE_TEMPLATE = `${BLACK_MARBLE_WMTS_BASE}/{z}/{y}/{x}.png`;

const DAY_SIN_ALT = Math.sin((1.5 * Math.PI) / 180);
const NIGHT_SIN_ALT = Math.sin((-9.0 * Math.PI) / 180);

const TRANSPARENT_1X1_PNG = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),
    (c) => c.charCodeAt(0)
).buffer;

const tileCache = new Map<string, ArrayBuffer>();
let isRegistered = false;

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

function lruGet(key: string): ArrayBuffer | undefined {
    const val = tileCache.get(key);
    if (val === undefined) return undefined;
    tileCache.delete(key);
    tileCache.set(key, val);
    return val;
}

function lruSet(key: string, val: ArrayBuffer): void {
    if (tileCache.has(key)) {
        tileCache.delete(key);
    } else if (tileCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = tileCache.keys().next().value;
        if (oldestKey !== undefined) {
            tileCache.delete(oldestKey);
        }
    }
    tileCache.set(key, val);
}

/**
 * Builds a NASA GIBS WMTS tile URL using `{TileMatrix}/{TileRow}/{TileCol}` (`{z}/{y}/{x}`) ordering.
 */
export function buildBlackMarbleTileUrl(z: number, x: number, y: number): string {
    const worldTiles = 1 << z;
    const wrappedX = ((x % worldTiles) + worldTiles) % worldTiles;
    return `${BLACK_MARBLE_WMTS_BASE}/${z}/${y}/${wrappedX}.png`;
}

async function fetchRawBlackMarbleTile(
    z: number,
    x: number,
    y: number,
    signal?: AbortSignal
): Promise<ArrayBuffer> {
    const worldTiles = 1 << z;
    const wrappedX = ((x % worldTiles) + worldTiles) % worldTiles;
    const key = `${z}/${y}/${wrappedX}`;
    const cached = lruGet(key);
    if (cached) return cached;

    const url = buildBlackMarbleTileUrl(z, x, y);
    const response = await fetch(url, { signal });
    if (!response.ok) {
        return TRANSPARENT_1X1_PNG;
    }
    const buf = await response.arrayBuffer();
    lruSet(key, buf);
    return buf;
}

export function computeTileAlphaGrid(
    z: number,
    x: number,
    y: number,
    sunVec: SubsolarPoint
): { alphas: Uint8Array; minAlpha: number; maxAlpha: number } {
    const n = 1 << z;
    const { sx, sy, sz } = sunVec;
    const alphas = new Uint8Array(GRID_SIZE * GRID_SIZE);

    const lonTerms = new Float64Array(GRID_SIZE);
    for (let c = 0; c < GRID_SIZE; c++) {
        const lonDeg = ((x + c / (GRID_SIZE - 1)) / n) * 360 - 180;
        const lonRad = (lonDeg * Math.PI) / 180;
        lonTerms[c] = Math.cos(lonRad) * sx + Math.sin(lonRad) * sy;
    }

    let minAlpha = 255;
    let maxAlpha = 0;

    for (let r = 0; r < GRID_SIZE; r++) {
        const mercY = Math.PI - (2 * Math.PI * (y + r / (GRID_SIZE - 1))) / n;
        const latRad = Math.atan(Math.sinh(mercY));
        const sinLatSz = Math.sin(latRad) * sz;
        const cosLat = Math.cos(latRad);
        const rowOffset = r * GRID_SIZE;

        for (let c = 0; c < GRID_SIZE; c++) {
            const sinAlt = cosLat * lonTerms[c] + sinLatSz;
            const weight = 1 - smoothstep(NIGHT_SIN_ALT, DAY_SIN_ALT, sinAlt);
            const alpha = Math.round(weight * 255);
            alphas[rowOffset + c] = alpha;
            if (alpha < minAlpha) minAlpha = alpha;
            if (alpha > maxAlpha) maxAlpha = alpha;
        }
    }

    return { alphas, minAlpha, maxAlpha };
}

function createCanvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
    if (typeof OffscreenCanvas !== 'undefined') {
        return new OffscreenCanvas(width, height);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

async function canvasToPngBuffer(canvas: OffscreenCanvas | HTMLCanvasElement): Promise<ArrayBuffer> {
    if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
        const blob = await canvas.convertToBlob({ type: 'image/png' });
        return blob.arrayBuffer();
    }
    return new Promise((resolve, reject) => {
        (canvas as HTMLCanvasElement).toBlob((blob) => {
            if (!blob) {
                reject(new Error('Failed to encode masked night tile'));
                return;
            }
            blob.arrayBuffer().then(resolve, reject);
        }, 'image/png');
    });
}

async function renderMaskedTile(rawBuf: ArrayBuffer, alphas: Uint8Array): Promise<ArrayBuffer> {
    const blob = new Blob([rawBuf.slice(0)], { type: 'image/png' });
    const bitmap = await createImageBitmap(blob);

    try {
        const maskCanvas = createCanvas(GRID_SIZE, GRID_SIZE);
        const maskCtx = maskCanvas.getContext('2d') as
            | CanvasRenderingContext2D
            | OffscreenCanvasRenderingContext2D
            | null;
        if (!maskCtx) {
            return rawBuf.slice(0);
        }
        const imgData = maskCtx.createImageData(GRID_SIZE, GRID_SIZE);
        const data = imgData.data;

        for (let i = 0; i < alphas.length; i++) {
            const off = i * 4;
            data[off] = 255;
            data[off + 1] = 255;
            data[off + 2] = 255;
            data[off + 3] = alphas[i];
        }
        maskCtx.putImageData(imgData, 0, 0);

        const outCanvas = createCanvas(TILE_SIZE, TILE_SIZE);
        const outCtx = outCanvas.getContext('2d') as
            | CanvasRenderingContext2D
            | OffscreenCanvasRenderingContext2D
            | null;
        if (!outCtx) {
            return rawBuf.slice(0);
        }
        outCtx.drawImage(bitmap, 0, 0, TILE_SIZE, TILE_SIZE);
        outCtx.globalCompositeOperation = 'destination-in';
        outCtx.imageSmoothingEnabled = true;
        outCtx.drawImage(maskCanvas, 0, 0, TILE_SIZE, TILE_SIZE);
        outCtx.globalCompositeOperation = 'source-over';

        return await canvasToPngBuffer(outCanvas);
    } finally {
        if (typeof bitmap.close === 'function') {
            bitmap.close();
        }
    }
}

export function getNightLightsTileTemplate(date: Date = new Date()): string {
    const bucket = Math.floor(date.getTime() / TIME_BUCKET_MS);
    return `${PROTOCOL_NAME}://tiles/{z}/{x}/{y}.png?b=${bucket}`;
}

export function registerNightLightsProtocol(): void {
    if (isRegistered) return;
    isRegistered = true;
    tileCache.clear();

    maplibregl.addProtocol(PROTOCOL_NAME, async (params, abortController) => {
        const match = params.url.match(
            /nightlights:\/\/tiles\/(\d+)\/(-?\d+)\/(\d+)\.png(?:\?b=(\d+))?/
        );
        if (!match) {
            return { data: TRANSPARENT_1X1_PNG.slice(0) };
        }

        const z = Number.parseInt(match[1], 10);
        const x = Number.parseInt(match[2], 10);
        const y = Number.parseInt(match[3], 10);
        const bucket = match[4]
            ? Number.parseInt(match[4], 10)
            : Math.floor(Date.now() / TIME_BUCKET_MS);

        if (y < 0 || y >= 1 << z) {
            return { data: TRANSPARENT_1X1_PNG.slice(0) };
        }

        const sunVec = getSubsolarPoint(new Date(bucket * TIME_BUCKET_MS));
        const { alphas, minAlpha, maxAlpha } = computeTileAlphaGrid(z, x, y, sunVec);

        if (maxAlpha <= 1) {
            return { data: TRANSPARENT_1X1_PNG.slice(0) };
        }

        const rawBuf = await fetchRawBlackMarbleTile(z, x, y, abortController?.signal);

        if (minAlpha >= 254 || rawBuf === TRANSPARENT_1X1_PNG) {
            return { data: rawBuf.slice(0) };
        }

        const maskedBuf = await renderMaskedTile(rawBuf, alphas);
        return { data: maskedBuf };
    });
}
