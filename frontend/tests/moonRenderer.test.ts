import { describe, expect, it } from 'vitest';
import {
    MOON_DISC_RADIUS,
    MOON_SPRITE_SIZE,
    type LunarTextureBuffer,
    type MoonSpriteData,
    renderMoonPhaseSprite
} from '../src/utils/moonRenderer';

function pixelLuminance(sprite: MoonSpriteData, x: number, y: number): number {
    const idx = (y * sprite.width + x) * 4;
    return 0.299 * sprite.data[idx] + 0.587 * sprite.data[idx + 1] + 0.114 * sprite.data[idx + 2];
}

function pixelAlpha(sprite: MoonSpriteData, x: number, y: number): number {
    return sprite.data[(y * sprite.width + x) * 4 + 3];
}

function regionStats(
    sprite: MoonSpriteData,
    filter: (x: number, y: number, dist: number) => boolean
): { mean: number; min: number; max: number; count: number } {
    const center = sprite.width / 2;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    let count = 0;

    for (let y = 0; y < sprite.height; y++) {
        for (let x = 0; x < sprite.width; x++) {
            const dist = Math.hypot(x + 0.5 - center, y + 0.5 - center);
            if (!filter(x, y, dist)) continue;
            const lum = pixelLuminance(sprite, x, y);
            sum += lum;
            if (lum < min) min = lum;
            if (lum > max) max = lum;
            count++;
        }
    }

    return { mean: count > 0 ? sum / count : 0, min, max, count };
}

describe('moonRenderer', () => {
    it('renders a 96x96 circular sprite with transparent corners and opaque center', () => {
        const sprite = renderMoonPhaseSprite(180);
        expect(sprite.width).toBe(MOON_SPRITE_SIZE);
        expect(sprite.height).toBe(MOON_SPRITE_SIZE);
        expect(sprite.data.length).toBe(MOON_SPRITE_SIZE * MOON_SPRITE_SIZE * 4);

        expect(pixelAlpha(sprite, 0, 0)).toBe(0);
        expect(pixelAlpha(sprite, MOON_SPRITE_SIZE - 1, 0)).toBe(0);
        expect(pixelAlpha(sprite, 0, MOON_SPRITE_SIZE - 1)).toBe(0);
        expect(pixelAlpha(sprite, MOON_SPRITE_SIZE - 1, MOON_SPRITE_SIZE - 1)).toBe(0);

        const mid = MOON_SPRITE_SIZE / 2;
        expect(pixelAlpha(sprite, mid, mid)).toBe(255);
    });

    it('renders New Moon (0°) with subtle earthshine much darker than Full Moon', () => {
        const newMoon = renderMoonPhaseSprite(0);
        const fullMoon = renderMoonPhaseSprite(180);

        const newStats = regionStats(newMoon, (_x, _y, d) => d < MOON_DISC_RADIUS - 3);
        const fullStats = regionStats(fullMoon, (_x, _y, d) => d < MOON_DISC_RADIUS - 3);

        expect(newStats.mean).toBeGreaterThan(5);
        expect(newStats.mean).toBeLessThan(45);
        expect(fullStats.mean).toBeGreaterThan(newStats.mean * 5);
    });

    it('renders First Quarter (90°) with the right hemisphere brighter than the left', () => {
        const sprite = renderMoonPhaseSprite(90);
        const left = regionStats(sprite, (x, _y, d) => d < MOON_DISC_RADIUS - 3 && x < 44);
        const right = regionStats(sprite, (x, _y, d) => d < MOON_DISC_RADIUS - 3 && x > 52);

        expect(right.mean).toBeGreaterThan(left.mean * 3);
    });

    it('renders Full Moon (180°) with realistic maria contrast and no flat white blowout', () => {
        const sprite = renderMoonPhaseSprite(180);
        const interior = regionStats(sprite, (_x, _y, d) => d < MOON_DISC_RADIUS - 3);

        expect(interior.max - interior.min).toBeGreaterThan(65);
        expect(interior.max).toBeLessThan(248);
    });

    it('renders Last Quarter (270°) with the left hemisphere brighter than the right', () => {
        const sprite = renderMoonPhaseSprite(270);
        const left = regionStats(sprite, (x, _y, d) => d < MOON_DISC_RADIUS - 3 && x < 44);
        const right = regionStats(sprite, (x, _y, d) => d < MOON_DISC_RADIUS - 3 && x > 52);

        expect(left.mean).toBeGreaterThan(right.mean * 3);
    });

    it('crops out the outer halo border of 64x64 real lunar textures', () => {
        const size = 64;
        const data = new Uint8ClampedArray(size * size * 4);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const isBorderHalo = x <= 4 || x >= 59 || y <= 4 || y >= 59;
                const val = isBorderHalo ? 255 : 100;
                const idx = (y * size + x) * 4;
                data[idx] = val;
                data[idx + 1] = val;
                data[idx + 2] = val;
                data[idx + 3] = 255;
            }
        }
        const fakeTex: LunarTextureBuffer = { width: size, height: size, data };
        const sprite = renderMoonPhaseSprite(180, fakeTex);

        // Pixels near the outer rim should still reflect the dark 100 inner disc, never the 255 border
        const rim = regionStats(
            sprite,
            (_x, _y, d) => d >= MOON_DISC_RADIUS - 3 && d <= MOON_DISC_RADIUS - 1
        );
        expect(rim.max).toBeLessThan(120);
    });
});
