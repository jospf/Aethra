import { describe, expect, it } from 'vitest';
import { azimuthToCompass, computeLocalSkySnapshot } from '../src/utils/localSky';

describe('localSky utilities', () => {
    it('maps azimuth angles to 16-point compass directions', () => {
        expect(azimuthToCompass(0)).toBe('N');
        expect(azimuthToCompass(90)).toBe('E');
        expect(azimuthToCompass(180)).toBe('S');
        expect(azimuthToCompass(270)).toBe('W');
        expect(azimuthToCompass(359)).toBe('N');
        expect(azimuthToCompass(-90)).toBe('W');
    });

    it('computes realistic solar and lunar sky ephemeris for mid-latitude locations', () => {
        const date = new Date('2026-06-21T16:00:00Z'); // Summer solstice noon in NYC
        const sky = computeLocalSkySnapshot(40.7128, -74.006, date);

        expect(sky.sunrise).toBeInstanceOf(Date);
        expect(sky.sunset).toBeInstanceOf(Date);
        expect(sky.goldenHourEvening).toBeInstanceOf(Date);
        expect(sky.daylightMinutes).not.toBeNull();
        expect(sky.daylightMinutes!).toBeGreaterThan(850); // > 14h on summer solstice in NYC
        expect(sky.sunAltitudeDeg).toBeGreaterThan(50);
        expect(sky.moonIllumination).toBeGreaterThanOrEqual(0);
        expect(sky.moonIllumination).toBeLessThanOrEqual(1);
    });
});
