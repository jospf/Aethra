import type { Feature, MultiLineString, Polygon, Position } from 'geojson';
import {
    degreesLat,
    degreesLong,
    ecfToLookAngles,
    eciToEcf,
    eciToGeodetic,
    gstime,
    propagate,
    twoline2satrec,
    type SatRec
} from 'satellite.js';
import SunCalc from 'suncalc';
import type { IssPassPrediction, OrbitalPosition } from '../types/telemetry';
import { azimuthToCompass } from './localSky';
import { getSubsolarPoint } from './terminator';

export const EARTH_RADIUS_KM = 6371.0;

export interface ParsedSatellite {
    name: string;
    satnum: number | string;
    satrec: SatRec;
}

export interface FootprintStyleProps {
    id: string;
    name: string;
    color: string;
    selected?: boolean;
}

export function computeFootprintRadiusKm(altitudeKm: number): number {
    if (!Number.isFinite(altitudeKm) || altitudeKm <= 0) {
        return 0;
    }
    const delta = Math.acos(Math.min(1, EARTH_RADIUS_KM / (EARTH_RADIUS_KM + altitudeKm)));
    return Math.round(EARTH_RADIUS_KM * delta * 10) / 10;
}

function wrapLon(lon: number): number {
    return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function computeFootprintGeometry(
    latDeg: number,
    lonDeg: number,
    altitudeKm: number,
    props: FootprintStyleProps,
    steps = 96
): { ring: Feature<MultiLineString>; fill: Feature<Polygon> } {
    const safeAlt = Number.isFinite(altitudeKm) && altitudeKm > 0 ? altitudeKm : 1;
    let delta = Math.acos(Math.min(1, EARTH_RADIUS_KM / (EARTH_RADIUS_KM + safeAlt)));
    let deltaDeg = (delta * 180) / Math.PI;
    const lat0 = (latDeg * Math.PI) / 180;

    // Avoid exact pole-tangent singularity when |lat| + delta == 90°
    if (Math.abs(Math.abs(latDeg) + deltaDeg - 90) < 0.15) {
        deltaDeg = 89.85 - Math.abs(latDeg);
        delta = (deltaDeg * Math.PI) / 180;
    }

    const ringProps = {
        id: props.id,
        name: props.name,
        color: props.color,
        selected: Boolean(props.selected)
    };

    // Polar-enclosing spherical cap (e.g., MEO GPS satellites above ~13.9° latitude)
    if (Math.abs(latDeg) + deltaDeg > 90) {
        const horizonPts: Position[] = [];
        for (let lng = -180; lng <= 180; lng += 3) {
            const dLon = ((lng - lonDeg) * Math.PI) / 180;
            const a = Math.cos(lat0) * Math.cos(dLon);
            const b = Math.sin(lat0);
            const r = Math.hypot(a, b);
            const alpha = Math.atan2(b, a);
            const ratio = Math.max(-1, Math.min(1, Math.cos(delta) / Math.max(r, 1e-12)));
            const phi = latDeg >= 0 ? alpha - Math.acos(ratio) : alpha + Math.acos(ratio);
            horizonPts.push([lng, (phi * 180) / Math.PI]);
        }

        const wrapLat = latDeg >= 0 ? 85 : -85;
        const polyRing: Position[] = [
            ...horizonPts,
            [180, wrapLat],
            [-180, wrapLat],
            horizonPts[0]
        ];

        return {
            ring: {
                type: 'Feature',
                geometry: {
                    type: 'MultiLineString',
                    coordinates: [horizonPts]
                },
                properties: ringProps
            },
            fill: {
                type: 'Feature',
                geometry: {
                    type: 'Polygon',
                    coordinates: [polyRing]
                },
                properties: ringProps
            }
        };
    }

    const unwrappedPts: Position[] = [];
    const wrappedPts: Position[] = [];

    for (let k = 0; k <= steps; k++) {
        const theta = (2 * Math.PI * k) / steps;
        const sinLat = Math.max(
            -1,
            Math.min(1, Math.sin(lat0) * Math.cos(delta) + Math.cos(lat0) * Math.sin(delta) * Math.cos(theta))
        );
        const lat = Math.asin(sinLat);
        const latDegPt = (lat * 180) / Math.PI;
        const dLon = Math.atan2(
            Math.sin(theta) * Math.sin(delta) * Math.cos(lat0),
            Math.cos(delta) - Math.sin(lat0) * sinLat
        );
        const lonUnwrapped = lonDeg + (dLon * 180) / Math.PI;
        const lonWrapped = wrapLon(lonUnwrapped);

        unwrappedPts.push([lonUnwrapped, latDegPt]);
        wrappedPts.push([lonWrapped, latDegPt]);
    }

    // Split wrapped ring cleanly across the ±180° antimeridian so MapLibre never draws a horizontal slash
    const segments: Position[][] = [];
    let current: Position[] = [];

    for (let i = 0; i < wrappedPts.length; i++) {
        const pt = wrappedPts[i];
        if (current.length === 0) {
            current.push(pt);
            continue;
        }
        const prev = current[current.length - 1];
        const diff = pt[0] - prev[0];
        if (Math.abs(diff) > 180) {
            // Crossing antimeridian: interpolate crossing latitude
            const prevSign = prev[0] >= 0 ? 1 : -1;
            const edgePrev = prevSign * 180;
            const edgeCurr = -prevSign * 180;
            const totalSpan = diff > 0 ? 360 - diff : 360 + diff;
            const distToEdge = Math.abs(edgePrev - prev[0]);
            const t = totalSpan > 0 ? distToEdge / totalSpan : 0.5;
            const latCross = prev[1] + (pt[1] - prev[1]) * t;

            current.push([edgePrev, latCross]);
            segments.push(current);
            current = [[edgeCurr, latCross], pt];
        } else {
            current.push(pt);
        }
    }

    if (current.length > 0) {
        segments.push(current);
    }

    const closed = unwrappedPts.slice();
    closed[closed.length - 1] = closed[0];

    return {
        ring: {
            type: 'Feature',
            geometry: {
                type: 'MultiLineString',
                coordinates: segments
            },
            properties: ringProps
        },
        fill: {
            type: 'Feature',
            geometry: {
                type: 'Polygon',
                coordinates: [closed]
            },
            properties: ringProps
        }
    };
}

export function parseTleText(rawTle: string): ParsedSatellite[] {
    const lines = rawTle
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

    const parsed: ParsedSatellite[] = [];
    let i = 0;

    while (i < lines.length) {
        let name: string;
        let line1: string;
        let line2: string;

        if (lines[i].startsWith('1 ') && i + 1 < lines.length && lines[i + 1].startsWith('2 ')) {
            line1 = lines[i];
            line2 = lines[i + 1];
            name = `SAT-${line1.slice(2, 7).trim()}`;
            i += 2;
        } else if (
            i + 2 < lines.length &&
            lines[i + 1].startsWith('1 ') &&
            lines[i + 2].startsWith('2 ')
        ) {
            name = lines[i];
            line1 = lines[i + 1];
            line2 = lines[i + 2];
            i += 3;
        } else {
            i += 1;
            continue;
        }

        try {
            const satrec = twoline2satrec(line1, line2);
            const parsedNum = Number.parseInt(satrec.satnum, 10);
            const satnum: number | string = Number.isFinite(parsedNum)
                ? parsedNum
                : line1.slice(2, 7).trim();
            parsed.push({ name, satnum, satrec });
        } catch {
            // Skip malformed TLE entries
        }
    }

    return parsed;
}

export function propagateSingle(
    entry: ParsedSatellite,
    date: Date,
    gmst: number
): OrbitalPosition | null {
    const pv = propagate(entry.satrec, date);
    if (!pv || !pv.position || typeof pv.position !== 'object') {
        return null;
    }

    const posGd = eciToGeodetic(pv.position, gmst);
    const latitude = degreesLat(posGd.latitude);
    const longitude = degreesLong(posGd.longitude);
    const altitudeKm = posGd.height;

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(altitudeKm)) {
        return null;
    }

    const vel = pv.velocity;
    const velocityKms = vel && typeof vel === 'object' ? Math.hypot(vel.x, vel.y, vel.z) : 0;
    const roundedAlt = Math.round(altitudeKm * 100) / 100;
    const inclinationDeg = Number.isFinite(entry.satrec.inclo)
        ? Math.round(((entry.satrec.inclo * 180) / Math.PI) * 10) / 10
        : null;
    const periodMin =
        entry.satrec.no > 0 ? Math.round(((2 * Math.PI) / entry.satrec.no) * 10) / 10 : null;

    return {
        name: entry.name,
        id: entry.satnum,
        latitude,
        longitude,
        altitude_km: roundedAlt,
        altitude: roundedAlt,
        velocity_kms: Math.round(velocityKms * 100) / 100,
        inclination_deg: inclinationDeg,
        period_min: periodMin,
        footprint_radius_km: computeFootprintRadiusKm(roundedAlt),
        timestamp: date.toISOString()
    };
}

export function findStation(
    list: ParsedSatellite[],
    targetName: string,
    targetSatnum: number,
    fallbackPrefix?: string
): ParsedSatellite | null {
    const upperTarget = targetName.toUpperCase();
    return (
        list.find((s) => s.name.toUpperCase() === upperTarget) ||
        list.find((s) => Number(s.satnum) === targetSatnum) ||
        (fallbackPrefix
            ? list.find((s) => s.name.toUpperCase().startsWith(fallbackPrefix))
            : null) ||
        null
    );
}

export function computeTrack(entry: ParsedSatellite, now: Date): Feature<MultiLineString> {
    const nowMs = now.getTime();
    const segments: Position[][] = [];
    let current: Position[] = [];

    for (let offsetMin = -45; offsetMin <= 48; offsetMin++) {
        const dt = new Date(nowMs + offsetMin * 60000);
        const gmst = gstime(dt);
        const pt = propagateSingle(entry, dt, gmst);
        if (!pt) continue;

        if (current.length === 0) {
            current.push([pt.longitude, pt.latitude]);
        } else {
            const prevLon = current[current.length - 1][0];
            if (Math.abs(pt.longitude - prevLon) > 180) {
                segments.push(current);
                current = [[pt.longitude, pt.latitude]];
            } else {
                current.push([pt.longitude, pt.latitude]);
            }
        }
    }

    if (current.length > 0) {
        segments.push(current);
    }

    return {
        type: 'Feature',
        geometry: {
            type: 'MultiLineString',
            coordinates: segments
        },
        properties: {
            name: `${entry.name} Orbit Track`,
            timestamp: now.toISOString()
        }
    };
}

function isSatelliteSunlitEcf(ecf: { x: number; y: number; z: number }, date: Date): boolean {
    const sun = getSubsolarPoint(date);
    // Cylindrical Earth shadow approximation in ECEF coordinates (km)
    const dot = ecf.x * sun.sx + ecf.y * sun.sy + ecf.z * sun.sz;
    if (dot >= 0) return true;
    const px = ecf.x - dot * sun.sx;
    const py = ecf.y - dot * sun.sy;
    const pz = ecf.z - dot * sun.sz;
    return Math.hypot(px, py, pz) > EARTH_RADIUS_KM;
}

/**
 * Predicts upcoming overhead satellite passes above `minElevationDeg` for an observer
 * over the next `hoursAhead` hours using client-side SGP4 look-angle geometry.
 */
export function predictNextIssPasses(
    entry: ParsedSatellite,
    observerLatDeg: number,
    observerLonDeg: number,
    startDate: Date = new Date(),
    hoursAhead = 24,
    minElevationDeg = 10,
    maxPasses = 3
): IssPassPrediction[] {
    const DEG2RAD = Math.PI / 180;
    const RAD2DEG = 180 / Math.PI;
    const observerGd = {
        longitude: observerLonDeg * DEG2RAD,
        latitude: observerLatDeg * DEG2RAD,
        height: 0
    };

    const startMs = startDate.getTime();
    const totalSteps = Math.floor((hoursAhead * 3600) / 30);
    const passes: IssPassPrediction[] = [];

    let inPass = false;
    let aosMs = 0;
    let aosAzDeg = 0;
    let maxElDeg = -90;
    let maxMs = 0;
    let maxEcf: { x: number; y: number; z: number } | null = null;
    let lastAzDeg = 0;

    for (let step = 0; step <= totalSteps; step++) {
        const ms = startMs + step * 30_000;
        const dt = new Date(ms);
        const pv = propagate(entry.satrec, dt);
        if (!pv || !pv.position || typeof pv.position !== 'object') {
            continue;
        }
        const gmst = gstime(dt);
        const ecf = eciToEcf(pv.position, gmst);
        const look = ecfToLookAngles(observerGd, ecf);
        const elDeg = look.elevation * RAD2DEG;
        const azDeg = look.azimuth * RAD2DEG;

        if (elDeg >= minElevationDeg) {
            if (!inPass) {
                inPass = true;
                aosMs = ms;
                aosAzDeg = azDeg;
                maxElDeg = elDeg;
                maxMs = ms;
                maxEcf = ecf;
            } else if (elDeg > maxElDeg) {
                maxElDeg = elDeg;
                maxMs = ms;
                maxEcf = ecf;
            }
            lastAzDeg = azDeg;
        } else if (inPass) {
            inPass = false;
            const losMs = ms;
            const peakDate = new Date(maxMs);
            const sunAltDeg = SunCalc.getPosition(peakDate, observerLatDeg, observerLonDeg).altitude * RAD2DEG;
            const isVisible =
                sunAltDeg < -4 && maxEcf !== null && isSatelliteSunlitEcf(maxEcf, peakDate);

            passes.push({
                aosTime: new Date(aosMs).toISOString(),
                maxTime: peakDate.toISOString(),
                losTime: new Date(losMs).toISOString(),
                durationSec: Math.max(30, Math.round((losMs - aosMs) / 1000)),
                maxElevationDeg: Math.round(maxElDeg * 10) / 10,
                aosCompass: azimuthToCompass(aosAzDeg),
                losCompass: azimuthToCompass(lastAzDeg),
                isVisible
            });

            if (passes.length >= maxPasses) break;
        }
    }

    return passes;
}
