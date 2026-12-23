import type { Feature, FeatureCollection, Polygon, Position } from 'geojson';
import SunCalc from 'suncalc';
import type { SubsolarPoint, TwilightFeatureProperties } from '../types/telemetry';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Compute the unit vector toward the Sun in Earth-centered fixed coordinates
 * along with the subsolar latitude and longitude in degrees.
 */
export function getSubsolarPoint(date: Date = new Date()): SubsolarPoint {
    const sz = Math.sin(SunCalc.getPosition(date, 90, 0).altitude);
    const sx = Math.sin(SunCalc.getPosition(date, 0, 0).altitude);
    const sy = Math.sin(SunCalc.getPosition(date, 0, 90).altitude);

    const norm = Math.hypot(sx, sy, sz) || 1;
    const ux = sx / norm;
    const uy = sy / norm;
    const uz = sz / norm;

    const latitude = Math.asin(Math.max(-1, Math.min(1, uz))) * RAD_TO_DEG;
    const longitude = Math.atan2(uy, ux) * RAD_TO_DEG;

    return {
        sx: ux,
        sy: uy,
        sz: uz,
        latitude,
        longitude
    };
}

/**
 * Find the latitude where the sun reaches a target altitude threshold for a given longitude.
 */
function findTerminatorLatitude(
    lng: number,
    date: Date,
    wrapViaNorth: boolean,
    altitudeThresholdRad = 0
): number {
    let minLat = -85;
    let maxLat = 85;

    const minAlt = SunCalc.getPosition(date, minLat, lng).altitude - altitudeThresholdRad;
    const maxAlt = SunCalc.getPosition(date, maxLat, lng).altitude - altitudeThresholdRad;

    if (minAlt < 0 && maxAlt < 0) return wrapViaNorth ? -85 : 85;
    if (minAlt > 0 && maxAlt > 0) return wrapViaNorth ? 85 : -85;

    let currentMinAlt = minAlt;
    for (let i = 0; i < 20; i++) {
        const midLat = (minLat + maxLat) / 2;
        const midAlt = SunCalc.getPosition(date, midLat, lng).altitude - altitudeThresholdRad;

        if (Math.abs(midAlt) < 0.0001) return midLat;

        if ((currentMinAlt < 0 && midAlt > 0) || (currentMinAlt > 0 && midAlt < 0)) {
            maxLat = midLat;
        } else {
            minLat = midLat;
            currentMinAlt = midAlt;
        }
    }

    return (minLat + maxLat) / 2;
}

/**
 * Calculate terminator line coordinates for an altitude threshold (radians).
 */
export function calculateTerminator(
    date: Date = new Date(),
    wrapViaNorth = true,
    altitudeThresholdRad = 0
): Position[] {
    const points: Position[] = [];
    const step = 2; // 181 points

    for (let lng = -180; lng <= 180; lng += step) {
        const lat = findTerminatorLatitude(lng, date, wrapViaNorth, altitudeThresholdRad);
        points.push([lng, lat]);
    }

    return points;
}

function buildNightFeature(
    date: Date,
    altitudeDeg: number,
    band: 'civil' | 'nautical' | 'night'
): Feature<Polygon, TwilightFeatureProperties> {
    const thresholdRad = altitudeDeg * DEG_TO_RAD;
    const northPoleAlt = SunCalc.getPosition(date, 89.9, 0).altitude - thresholdRad;
    const wrapViaNorth = northPoleAlt < 0;

    const terminator = calculateTerminator(date, wrapViaNorth, thresholdRad);
    const wrapLat = wrapViaNorth ? 85 : -85;

    const polygon: Position[] = [
        ...terminator,
        [180, wrapLat],
        [-180, wrapLat],
        terminator[0]
    ];

    return {
        type: 'Feature',
        geometry: {
            type: 'Polygon',
            coordinates: [polygon]
        },
        properties: {
            timestamp: date.toISOString(),
            wrapViaNorth,
            altitudeDeg,
            band
        }
    };
}

/**
 * Create nested GeoJSON polygons for graduated Civil (0°), Nautical (-6°),
 * and Astronomical/core night (-12°) twilight bands.
 */
export function createTwilightPolygons(
    date: Date = new Date()
): FeatureCollection<Polygon, TwilightFeatureProperties> {
    return {
        type: 'FeatureCollection',
        features: [
            buildNightFeature(date, 0, 'civil'),
            buildNightFeature(date, -6, 'nautical'),
            buildNightFeature(date, -12, 'night')
        ]
    };
}

/**
 * Create a GeoJSON polygon representing the night side of Earth (backwards compatible).
 */
export function createNightPolygon(
    date: Date = new Date()
): Feature<Polygon, TwilightFeatureProperties> {
    return buildNightFeature(date, 0, 'night');
}

/**
 * Create a GeoJSON polygon representing the day side of Earth (inverse of night).
 */
export function createDayPolygon(
    date: Date = new Date()
): Feature<Polygon, { timestamp: string; wrapViaNorth: boolean }> {
    const northPoleSun = SunCalc.getPosition(date, 89.9, 0);
    const wrapViaNorth = northPoleSun.altitude < 0;

    const terminator = calculateTerminator(date, wrapViaNorth, 0);
    const wrapLat = wrapViaNorth ? -85 : 85;

    const polygon: Position[] = [
        ...terminator,
        [180, wrapLat],
        [-180, wrapLat],
        terminator[0]
    ];

    return {
        type: 'Feature',
        geometry: {
            type: 'Polygon',
            coordinates: [polygon]
        },
        properties: {
            timestamp: date.toISOString(),
            wrapViaNorth
        }
    };
}
