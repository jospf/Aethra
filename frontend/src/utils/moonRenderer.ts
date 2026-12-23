export const MOON_DYNAMIC_ICON_ID = 'moon-phase-dynamic';
export const MOON_SPRITE_SIZE = 96;
export const MOON_DISC_RADIUS = 44;

export interface LunarTextureBuffer {
    width: number;
    height: number;
    data: Uint8ClampedArray | Uint8Array;
}

export interface MoonSpriteData {
    width: number;
    height: number;
    data: Uint8ClampedArray;
}

const PHASE_NAME_ANGLES: Record<string, number> = {
    'moon-new-moon': 0,
    'moon-waxing-crescent': 45,
    'moon-first-quarter': 90,
    'moon-waxing-gibbous': 135,
    'moon-full-moon': 180,
    'moon-waning-gibbous': 225,
    'moon-last-quarter': 270,
    'moon-waning-crescent': 315
};

interface LunarBasin {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    depth: number;
    rot?: number;
}

const LUNAR_MARIA: readonly LunarBasin[] = [
    { cx: -0.48, cy: -0.05, rx: 0.28, ry: 0.36, depth: 0.36, rot: 0.25 }, // Oceanus Procellarum
    { cx: -0.22, cy: -0.34, rx: 0.23, ry: 0.20, depth: 0.42, rot: -0.15 }, // Mare Imbrium
    { cx: 0.16, cy: -0.26, rx: 0.17, ry: 0.16, depth: 0.38 }, // Mare Serenitatis
    { cx: 0.34, cy: -0.04, rx: 0.18, ry: 0.15, depth: 0.36, rot: 0.2 }, // Mare Tranquillitatis
    { cx: 0.64, cy: -0.16, rx: 0.11, ry: 0.09, depth: 0.34 }, // Mare Crisium
    { cx: 0.52, cy: 0.14, rx: 0.15, ry: 0.17, depth: 0.30, rot: -0.2 }, // Mare Fecunditatis
    { cx: -0.20, cy: 0.34, rx: 0.20, ry: 0.16, depth: 0.30, rot: 0.1 }, // Mare Nubium
    { cx: -0.46, cy: 0.36, rx: 0.13, ry: 0.11, depth: 0.29 } // Mare Humorum
];

let cachedTexture: LunarTextureBuffer | null = null;
let loadingPromise: Promise<LunarTextureBuffer | null> | null = null;

function clamp(value: number, min: number, max: number): number {
    return value < min ? min : value > max ? max : value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
}

export function phaseAngleFromPhaseName(phaseName?: string | null): number {
    if (!phaseName) return 180;
    const angle = PHASE_NAME_ANGLES[phaseName];
    return typeof angle === 'number' ? angle : 180;
}

function microRelief(nx: number, ny: number): number {
    const n1 = Math.sin(nx * 19.3 + ny * 13.7) * Math.cos(ny * 23.1 - nx * 11.9);
    const n2 = Math.sin(nx * 37.7 - ny * 29.3 + 1.4) * Math.cos(nx * 31.1 + ny * 41.9);
    const n3 = Math.sin((nx * nx + ny * ny) * 28.0 + Math.atan2(ny, nx) * 7.0);
    return (n1 * 0.5 + n2 * 0.32 + n3 * 0.18) * 0.025;
}

function sampleProceduralLunarAlbedo(nx: number, ny: number): number {
    // Highland base regolith albedo
    let albedo = 0.72 + microRelief(nx, ny) * 2.2;

    // Dark basaltic maria basins
    for (const m of LUNAR_MARIA) {
        const dx = nx - m.cx;
        const dy = ny - m.cy;
        const cosR = m.rot ? Math.cos(m.rot) : 1;
        const sinR = m.rot ? Math.sin(m.rot) : 0;
        const rx = (dx * cosR + dy * sinR) / m.rx;
        const ry = (-dx * sinR + dy * cosR) / m.ry;
        const dist2 = rx * rx + ry * ry;
        if (dist2 < 4.5) {
            albedo -= m.depth * Math.exp(-dist2 * 1.45);
        }
    }

    // Bright Tycho crater apron and ray hints
    const tdx = nx + 0.12;
    const tdy = ny - 0.62;
    const tDist = Math.hypot(tdx, tdy);
    albedo += 0.18 * Math.exp(-(tDist * tDist) / 0.008);
    if (tDist > 0.02 && tDist < 0.72) {
        const rayAngle = Math.atan2(tdy, tdx);
        const rays = Math.pow(Math.max(0, Math.cos(rayAngle * 7 + 0.4)), 10);
        albedo += rays * Math.exp(-tDist * 2.8) * 0.09;
    }

    // Bright Copernicus crater apron
    const cdx = nx + 0.28;
    const cdy = ny + 0.10;
    const cDist = Math.hypot(cdx, cdy);
    albedo += 0.13 * Math.exp(-(cDist * cDist) / 0.006);

    // Subtle secondary crater speckling
    const craterA = Math.sin(nx * 27.4 + 0.8) * Math.sin(ny * 25.1 - 0.3);
    const craterB = Math.cos(nx * 43.2 - ny * 18.7);
    albedo += craterA * 0.022 + craterB * 0.016;

    return clamp(albedo, 0.25, 0.91);
}

function readLuminance(tex: LunarTextureBuffer, x: number, y: number): number {
    const cx = clamp(x, 0, tex.width - 1);
    const cy = clamp(y, 0, tex.height - 1);
    const idx = (cy * tex.width + cx) * 4;
    const r = tex.data[idx] ?? 0;
    const g = tex.data[idx + 1] ?? 0;
    const b = tex.data[idx + 2] ?? 0;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function sampleLunarAlbedo(
    nx: number,
    ny: number,
    texture: LunarTextureBuffer | null
): number {
    if (!texture || texture.width < 2 || texture.height < 2) {
        return sampleProceduralLunarAlbedo(nx, ny);
    }

    const cx = (texture.width - 1) / 2;
    const cy = (texture.height - 1) / 2;
    // Stay strictly inside the opaque lunar disc of moon-real.png (r=26.5px on 64x64)
    // so the outer semi-transparent halo is never sampled.
    const sampleRadius =
        texture.width === 64 && texture.height === 64
            ? 25.5
            : Math.min(texture.width, texture.height) * 0.398;

    const sx = clamp(cx + nx * sampleRadius, 0, texture.width - 1);
    const sy = clamp(cy + ny * sampleRadius, 0, texture.height - 1);

    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    const x1 = Math.min(texture.width - 1, x0 + 1);
    const y1 = Math.min(texture.height - 1, y0 + 1);
    const fx = sx - x0;
    const fy = sy - y0;

    const l00 = readLuminance(texture, x0, y0);
    const l10 = readLuminance(texture, x1, y0);
    const l01 = readLuminance(texture, x0, y1);
    const l11 = readLuminance(texture, x1, y1);

    const top = l00 + (l10 - l00) * fx;
    const bottom = l01 + (l11 - l01) * fx;
    const lum = top + (bottom - top) * fy;

    const contrasted = clamp(0.58 + (lum - 0.6) * 1.32, 0.24, 0.92);
    return clamp(contrasted + microRelief(nx, ny), 0.24, 0.92);
}

export function renderMoonPhaseSprite(
    phaseAngleDeg: number,
    texture: LunarTextureBuffer | null = null
): MoonSpriteData {
    const data = new Uint8ClampedArray(MOON_SPRITE_SIZE * MOON_SPRITE_SIZE * 4);
    const angle = ((phaseAngleDeg % 360) + 360) % 360;
    const rad = (angle * Math.PI) / 180;

    // North-up view-space solar vector matching Skyfield (moon_lon - sun_lon) % 360:
    // 0° New (0,0,-1), 90° First Quarter (+1,0,0), 180° Full (0,0,+1), 270° Last Quarter (-1,0,0)
    const lx = Math.sin(rad);
    const ly = 0;
    const lz = -Math.cos(rad);
    const reliefSign = lx >= 0 ? 1 : -1;

    const center = MOON_SPRITE_SIZE / 2;

    for (let py = 0; py < MOON_SPRITE_SIZE; py++) {
        const dy = py + 0.5 - center;
        for (let px = 0; px < MOON_SPRITE_SIZE; px++) {
            const dx = px + 0.5 - center;
            const dist = Math.hypot(dx, dy);
            const edgeAlpha = clamp(MOON_DISC_RADIUS + 0.5 - dist, 0, 1);
            if (edgeAlpha <= 0) continue;

            const invR = dist > MOON_DISC_RADIUS ? 1 / dist : 1 / MOON_DISC_RADIUS;
            const nx = dx * invR;
            const ny = dy * invR;
            const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

            const albedo = sampleLunarAlbedo(nx, ny, texture);
            const ndotl = nx * lx + ny * ly + nz * lz;

            const terminator = smoothstep(-0.045, 0.065, ndotl);
            const cosI = Math.max(0, ndotl);
            const lommelSeeliger = (2.0 * cosI) / (cosI + nz + 0.12);
            const limbProfile = 0.84 + 0.16 * Math.sqrt(nz);
            let sunlit = terminator * Math.min(1.04, lommelSeeliger) * limbProfile;

            // Subtle grazing crater relief along the terminator
            if (terminator > 0.01 && terminator < 0.99) {
                const aPlus = sampleLunarAlbedo(clamp(nx + 0.03, -0.98, 0.98), ny, texture);
                const aMinus = sampleLunarAlbedo(clamp(nx - 0.03, -0.98, 0.98), ny, texture);
                const deltaAlbedo = aPlus - aMinus;
                const relief = deltaAlbedo * reliefSign * terminator * (1 - terminator) * 1.35;
                sunlit = Math.max(0, sunlit + relief);
            }

            const earthshine = 0.11 * (0.72 + 0.28 * nz);
            const darkRim = 0.038 * Math.pow(1 - nz, 2) * (1 - terminator);

            // Blend cool basalt slate in maria toward warm silver-ivory in highlands
            const highlandBlend = clamp((albedo - 0.28) / 0.62, 0, 1);
            const sunR = 0.95 + (1.0 - 0.95) * highlandBlend;
            const sunG = 0.96 + (0.985 - 0.96) * highlandBlend;
            const sunB = 0.98 + (0.945 - 0.98) * highlandBlend;

            // Cool Earth-reflected slate-blue earthshine
            const esR = 0.76;
            const esG = 0.84;
            const esB = 1.0;

            const rLin = albedo * (sunlit * sunR + earthshine * esR) + darkRim * esR;
            const gLin = albedo * (sunlit * sunG + earthshine * esG) + darkRim * esG;
            const bLin = albedo * (sunlit * sunB + earthshine * esB) + darkRim * esB;

            const outIdx = (py * MOON_SPRITE_SIZE + px) * 4;
            data[outIdx] = Math.round(clamp(rLin, 0, 1) * 255);
            data[outIdx + 1] = Math.round(clamp(gLin, 0, 1) * 255);
            data[outIdx + 2] = Math.round(clamp(bLin, 0, 1) * 255);
            data[outIdx + 3] = Math.round(edgeAlpha * 255);
        }
    }

    return {
        width: MOON_SPRITE_SIZE,
        height: MOON_SPRITE_SIZE,
        data
    };
}

export function getCachedRealMoonTexture(): LunarTextureBuffer | null {
    return cachedTexture;
}

export function loadRealMoonTexture(
    url = '/assets/moon-real.png?v=3'
): Promise<LunarTextureBuffer | null> {
    if (cachedTexture) return Promise.resolve(cachedTexture);
    if (loadingPromise) return loadingPromise;
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
        return Promise.resolve(null);
    }

    loadingPromise = new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            try {
                const width = img.naturalWidth || img.width;
                const height = img.naturalHeight || img.height;
                if (!width || !height) {
                    resolve(null);
                    return;
                }
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    resolve(null);
                    return;
                }
                ctx.drawImage(img, 0, 0);
                const imgData = ctx.getImageData(0, 0, width, height);
                cachedTexture = {
                    width: imgData.width,
                    height: imgData.height,
                    data: imgData.data
                };
                resolve(cachedTexture);
            } catch (err) {
                console.warn('Failed to extract real lunar texture:', err);
                resolve(null);
            } finally {
                loadingPromise = null;
            }
        };
        img.onerror = () => {
            loadingPromise = null;
            resolve(null);
        };
        img.src = url;
    });

    return loadingPromise;
}
