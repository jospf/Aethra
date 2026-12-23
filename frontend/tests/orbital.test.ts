import fs from 'node:fs';
import path from 'node:path';
import { gstime } from 'satellite.js';
import { describe, expect, it } from 'vitest';
import { computeTrack, findStation, parseTleText, propagateSingle } from '../src/utils/orbital';

const seedTlePath = path.resolve(__dirname, '../../backend/data/seed_stations.tle');
const seedTle = fs.readFileSync(seedTlePath, 'utf-8');

describe('orbital propagation helpers', () => {
    it('parses 3-line, 2-line, and skips malformed TLE entries', () => {
        const sats = parseTleText(seedTle);
        expect(sats.length).toBeGreaterThan(2);

        const twoLineOnly = seedTle
            .split(/\r?\n/)
            .slice(1, 3)
            .join('\n');
        const parsedTwoLine = parseTleText(twoLineOnly);
        expect(parsedTwoLine.length).toBe(1);
        expect(parsedTwoLine[0].name).toBe('SAT-25544');

        const withMalformed = parseTleText(`${twoLineOnly}\nINVALID LINE\nNOT A TLE`);
        expect(withMalformed.length).toBe(1);
    });

    it('propagates ISS and Tiangong to valid orbital positions', () => {
        const sats = parseTleText(seedTle);
        const now = new Date('2026-01-16T00:00:00Z');
        const gmst = gstime(now);

        const iss = findStation(sats, 'ISS (ZARYA)', 25544);
        const tiangong = findStation(sats, 'CSS (TIANHE)', 48274, 'CSS');
        expect(iss).not.toBeNull();
        expect(tiangong).not.toBeNull();

        const issPos = propagateSingle(iss!, now, gmst);
        expect(issPos).not.toBeNull();
        expect(issPos!.latitude).toBeGreaterThanOrEqual(-90);
        expect(issPos!.latitude).toBeLessThanOrEqual(90);
        expect(issPos!.longitude).toBeGreaterThanOrEqual(-180);
        expect(issPos!.longitude).toBeLessThanOrEqual(180);
        expect(issPos!.altitude_km).toBeGreaterThan(300);
        expect(issPos!.altitude_km).toBeLessThan(500);
        expect(issPos!.velocity_kms).toBeGreaterThan(7.0);

        const tgPos = propagateSingle(tiangong!, now, gmst);
        expect(tgPos).not.toBeNull();
        expect(tgPos!.altitude_km).toBeGreaterThan(300);
        expect(tgPos!.altitude_km).toBeLessThan(500);
    });

    it('computes a valid MultiLineString orbit track split across antimeridian', () => {
        const sats = parseTleText(seedTle);
        const iss = findStation(sats, 'ISS (ZARYA)', 25544);
        expect(iss).not.toBeNull();

        const track = computeTrack(iss!, new Date('2026-01-16T00:00:00Z'));
        expect(track.type).toBe('Feature');
        expect(track.geometry.type).toBe('MultiLineString');
        expect(track.geometry.coordinates.length).toBeGreaterThanOrEqual(1);
        for (const seg of track.geometry.coordinates) {
            expect(seg.length).toBeGreaterThanOrEqual(1);
            for (let i = 1; i < seg.length; i++) {
                expect(Math.abs(seg[i][0] - seg[i - 1][0])).toBeLessThanOrEqual(180);
            }
        }
    });
});
