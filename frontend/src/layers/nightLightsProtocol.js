import maplibregl from 'maplibre-gl';
import { getSubsolarPoint } from '../utils/terminator';

const PROTOCOL_NAME = 'nightlights';
const TIME_BUCKET_MS = 180000; // 3-minute cache buckets
const GRID_SIZE = 65;
const TILE_SIZE = 256;
const MAX_CACHE_ENTRIES = 160;

// Smooth twilight transition between +1.5° (daylight fade-in) and -9.0° (full city lights)
const DAY_SIN_ALT = Math.sin((1.5 * Math.PI) / 180);
const NIGHT_SIN_ALT = Math.sin((-9.0 * Math.PI) / 180);

// Minimal 1x1 transparent PNG buffer for pure daylight tiles (zero network cost)
const TRANSPARENT_1X1_PNG = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),
    (c) => c.charCodeAt(0)
).buffer;

const tileCache = new Map();
let isRegistered = false;

function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

function lruGet(key) {
    const val = tileCache.get(key);
    if (val === undefined) return undefined;
    tileCache.delete(key);
    tileCache.set(key, val);
    return val;
}

function lruSet(key, val) {
    if (tileCache.has(key)) {
        tileCache.delete(key);
    } else if (tileCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = tileCache.keys().next().value;
        tileCache.delete(oldestKey);
    }
    tileCache.set(key, val);
}

async function fetchRawBlackMarbleTile(z, x, y, signal) {
    const worldTiles = 1 << z;
    const wrappedX = ((x % worldTiles) + worldTiles) % worldTiles;
    const key = `${z}/${wrappedX}/${y}`;
    const cached = lruGet(key);
    if (cached) return cached;

    const url = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/${z}/${wrappedX}/${y}.png`;
    const response = await fetch(url, { signal });
    if (!response.ok) {
        return TRANSPARENT_1X1_PNG;
    }
    const buf = await response.arrayBuffer();
    lruSet(key, buf);
    return buf;
}

function computeTileAlphaGrid(z, x, y, sunVec) {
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
            // 1.0 in deep night (sinAlt <= NIGHT_SIN_ALT), 0.0 in daylight (sinAlt >= DAY_SIN_ALT)
            const weight = 1 - smoothstep(NIGHT_SIN_ALT, DAY_SIN_ALT, sinAlt);
            const alpha = Math.round(weight * 255);
            alphas[rowOffset + c] = alpha;
            if (alpha < minAlpha) minAlpha = alpha;
            if (alpha > maxAlpha) maxAlpha = alpha;
        }
    }

    return { alphas, minAlpha, maxAlpha };
}

function createCanvas(width, height) {
    if (typeof OffscreenCanvas !== 'undefined') {
        return new OffscreenCanvas(width, height);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

async function canvasToPngBuffer(canvas) {
    if (typeof canvas.convertToBlob === 'function') {
        const blob = await canvas.convertToBlob({ type: 'image/png' });
        return blob.arrayBuffer();
    }
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (!blob) {
                reject(new Error('Failed to encode masked night tile'));
                return;
            }
            blob.arrayBuffer().then(resolve, reject);
        }, 'image/png');
    });
}

async function renderMaskedTile(rawBuf, alphas) {
    const blob = new Blob([rawBuf.slice(0)], { type: 'image/png' });
    const bitmap = await createImageBitmap(blob);

    try {
        const maskCanvas = createCanvas(GRID_SIZE, GRID_SIZE);
        const maskCtx = maskCanvas.getContext('2d');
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
        const outCtx = outCanvas.getContext('2d');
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

export function getNightLightsTileTemplate(date = new Date()) {
    const bucket = Math.floor(date.getTime() / TIME_BUCKET_MS);
    return `${PROTOCOL_NAME}://tiles/{z}/{x}/{y}.png?b=${bucket}`;
}

export function registerNightLightsProtocol() {
    if (isRegistered) return;
    isRegistered = true;

    maplibregl.addProtocol(PROTOCOL_NAME, async (params, abortController) => {
        const match = params.url.match(/nightlights:\/\/tiles\/(\d+)\/(-?\d+)\/(\d+)\.png(?:\?b=(\d+))?/);
        if (!match) {
            return { data: TRANSPARENT_1X1_PNG.slice(0) };
        }

        const z = Number.parseInt(match[1], 10);
        const x = Number.parseInt(match[2], 10);
        const y = Number.parseInt(match[3], 10);
        const bucket = match[4]
            ? Number.parseInt(match[4], 10)
            : Math.floor(Date.now() / TIME_BUCKET_MS);

        if (y < 0 || y >= (1 << z)) {
            return { data: TRANSPARENT_1X1_PNG.slice(0) };
        }

        const sunVec = getSubsolarPoint(new Date(bucket * TIME_BUCKET_MS));
        const { alphas, minAlpha, maxAlpha } = computeTileAlphaGrid(z, x, y, sunVec);

        // Fast path 1: pure daylight tile — skip network entirely
        if (maxAlpha <= 1) {
            return { data: TRANSPARENT_1X1_PNG.slice(0) };
        }

        const rawBuf = await fetchRawBlackMarbleTile(z, x, y, abortController?.signal);

        // Fast path 2: pure deep-night tile — return raw PNG with zero canvas compositing
        if (minAlpha >= 254 || rawBuf === TRANSPARENT_1X1_PNG) {
            return { data: rawBuf.slice(0) };
        }

        // Twilight boundary tile — apply smooth destination-in feather mask
        const maskedBuf = await renderMaskedTile(rawBuf, alphas);
        return { data: maskedBuf };
    });
}
