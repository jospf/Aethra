import { describe, expect, it } from 'vitest';
import {
    BLACK_MARBLE_TILE_TEMPLATE,
    buildBlackMarbleTileUrl,
    computeTileAlphaGrid
} from '../src/layers/nightLightsProtocol';
import { getSubsolarPoint } from '../src/utils/terminator';

describe('nightLightsProtocol WMTS tiles & alpha mask', () => {
    it('uses NASA GIBS WMTS {z}/{y}/{x} ordering and wraps negative longitudes', () => {
        expect(BLACK_MARBLE_TILE_TEMPLATE.endsWith('/{z}/{y}/{x}.png')).toBe(true);
        expect(buildBlackMarbleTileUrl(2, 3, 1).endsWith('/2/1/3.png')).toBe(true);
        expect(buildBlackMarbleTileUrl(2, -1, 1).endsWith('/2/1/3.png')).toBe(true);
        expect(buildBlackMarbleTileUrl(3, 8, 2).endsWith('/3/2/0.png')).toBe(true);
    });

    it('produces pure daylight over subsolar tile and pure night over antipodal tile', () => {
        // Equinox noon UTC: subsolar point near (0°, 0°)
        const sunVec = getSubsolarPoint(new Date('2026-03-20T12:00:00Z'));

        // At z=4 (16x16), (x=8, y=7..8) is near (0°, 0°) — direct daylight
        const dayTile = computeTileAlphaGrid(4, 8, 8, sunVec);
        expect(dayTile.maxAlpha).toBe(0);

        // Antipodal point (0°, ±180°) -> x=0, y=8 — deep midnight
        const nightTile = computeTileAlphaGrid(4, 0, 8, sunVec);
        expect(nightTile.minAlpha).toBe(255);
    });
});
