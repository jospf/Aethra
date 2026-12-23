import { describe, expect, it } from 'vitest';
import {
    createDayPolygon,
    createNightPolygon,
    createTwilightPolygons,
    getSubsolarPoint
} from '../src/utils/terminator';

describe('terminator & solar geometry', () => {
    it('places subsolar latitude near +23.44° on June solstice and -23.44° on December solstice', () => {
        const june = getSubsolarPoint(new Date('2026-06-21T12:00:00Z'));
        expect(june.latitude).toBeGreaterThan(23.0);
        expect(june.latitude).toBeLessThan(23.8);
        expect(Math.abs(june.longitude)).toBeLessThan(2.0);

        const dec = getSubsolarPoint(new Date('2026-12-21T12:00:00Z'));
        expect(dec.latitude).toBeLessThan(-23.0);
        expect(dec.latitude).toBeGreaterThan(-23.8);

        const midnight = getSubsolarPoint(new Date('2026-06-21T00:00:00Z'));
        expect(Math.abs(midnight.longitude)).toBeGreaterThan(177.0);
    });

    it('builds 3 closed twilight band polygons (civil, nautical, night)', () => {
        const collection = createTwilightPolygons(new Date('2026-12-22T12:00:00Z'));
        expect(collection.type).toBe('FeatureCollection');
        expect(collection.features.map((f) => f.properties.band)).toEqual([
            'civil',
            'nautical',
            'night'
        ]);

        for (const feature of collection.features) {
            const ring = feature.geometry.coordinates[0];
            expect(ring.length).toBe(184);
            expect(ring[0]).toEqual(ring[ring.length - 1]);
        }
    });

    it('inverts polar wrap direction between June and December solstices', () => {
        const juneNight = createNightPolygon(new Date('2026-06-21T12:00:00Z'));
        const decNight = createNightPolygon(new Date('2026-12-21T12:00:00Z'));
        expect(juneNight.properties.wrapViaNorth).toBe(false);
        expect(decNight.properties.wrapViaNorth).toBe(true);

        const decDay = createDayPolygon(new Date('2026-12-21T12:00:00Z'));
        expect(decDay.properties.wrapViaNorth).toBe(true);
    });
});
