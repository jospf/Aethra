import fs from 'node:fs';
import path from 'node:path';
import { gstime } from 'satellite.js';
import { describe, expect, it } from 'vitest';
import {
    computeFootprintGeometry,
    computeFootprintRadiusKm,
    computeTrack,
    findStation,
    parseTleText,
    predictNextIssPasses,
    propagateSingle
} from '../src/utils/orbital';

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

    it('propagates ISS, Tiangong, and Hubble to valid orbital positions', () => {
        const sats = parseTleText(seedTle);
        const now = new Date('2026-01-16T00:00:00Z');
        const gmst = gstime(now);

        const iss = findStation(sats, 'ISS (ZARYA)', 25544);
        const tiangong = findStation(sats, 'CSS (TIANHE)', 48274, 'CSS');
        const hubble = findStation(sats, 'HST', 20580, 'HUBBLE');
        expect(iss).not.toBeNull();
        expect(tiangong).not.toBeNull();
        expect(hubble).not.toBeNull();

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

        const hstDate = new Date('2026-12-23T00:00:00Z');
        const hstPos = propagateSingle(hubble!, hstDate, gstime(hstDate));
        expect(hstPos).not.toBeNull();
        expect(hstPos!.altitude_km).toBeGreaterThan(450);
        expect(hstPos!.altitude_km).toBeLessThan(580);
        expect(hstPos!.inclination_deg).toBeCloseTo(28.5, 0);
        expect(hstPos!.period_min).toBeGreaterThan(92);
        expect(hstPos!.period_min).toBeLessThan(98);
        expect(hstPos!.footprint_radius_km).toBeGreaterThan(2300);
    });

    it('computes accurate satellite horizon footprint radii', () => {
        expect(computeFootprintRadiusKm(0)).toBe(0);
        expect(computeFootprintRadiusKm(-100)).toBe(0);
        expect(computeFootprintRadiusKm(418)).toBeGreaterThan(2200);
        expect(computeFootprintRadiusKm(418)).toBeLessThan(2300);
        expect(computeFootprintRadiusKm(20200)).toBeGreaterThan(8400);
        expect(computeFootprintRadiusKm(20200)).toBeLessThan(8550);
    });

    it('splits footprint rings across the antimeridian and wraps polar-enclosing MEO caps', () => {
        const leo = computeFootprintGeometry(20, 176, 420, {
            id: '25544',
            name: 'ISS',
            color: '#fb923c',
            selected: true
        });
        expect(leo.ring.geometry.type).toBe('MultiLineString');
        expect(leo.ring.geometry.coordinates.length).toBeGreaterThan(1);
        for (const seg of leo.ring.geometry.coordinates) {
            for (let i = 1; i < seg.length; i++) {
                expect(Math.abs(seg[i][0] - seg[i - 1][0])).toBeLessThanOrEqual(180);
            }
        }
        expect(leo.fill.geometry.type).toBe('Polygon');

        const meoNorth = computeFootprintGeometry(55, 10, 20200, {
            id: 'gps-n',
            name: 'GPS-N',
            color: '#facc15'
        });
        expect(meoNorth.fill.geometry.type).toBe('Polygon');
        expect(meoNorth.ring.geometry.coordinates[0][0][0]).toBe(-180);
        expect(meoNorth.ring.geometry.coordinates[0].at(-1)?.[0]).toBe(180);
        expect(meoNorth.fill.geometry.coordinates[0].some(([, lat]) => lat === 85)).toBe(true);
        for (const seg of meoNorth.ring.geometry.coordinates) {
            for (let i = 1; i < seg.length; i++) {
                expect(Math.abs(seg[i][0] - seg[i - 1][0])).toBeLessThanOrEqual(180);
            }
        }

        const meoSouth = computeFootprintGeometry(-55, 120, 20200, {
            id: 'gps-s',
            name: 'GPS-S',
            color: '#facc15'
        });
        expect(meoSouth.fill.geometry.type).toBe('Polygon');
        expect(meoSouth.fill.geometry.coordinates[0].some(([, lat]) => lat === -85)).toBe(true);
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

    it('predicts upcoming ISS overhead passes above 10° elevation for an observer', () => {
        const sats = parseTleText(seedTle);
        const iss = findStation(sats, 'ISS (ZARYA)', 25544);
        expect(iss).not.toBeNull();

        const passes = predictNextIssPasses(
            iss!,
            40.7128,
            -74.006,
            new Date('2026-01-16T00:00:00Z'),
            24,
            10,
            3
        );
        expect(passes.length).toBeGreaterThanOrEqual(1);
        for (const pass of passes) {
            expect(pass.maxElevationDeg).toBeGreaterThanOrEqual(10);
            expect(pass.durationSec).toBeGreaterThanOrEqual(30);
            expect(Date.parse(pass.losTime)).toBeGreaterThan(Date.parse(pass.aosTime));
            expect(pass.aosCompass.length).toBeGreaterThan(0);
            expect(pass.losCompass.length).toBeGreaterThan(0);
        }
    });
});
