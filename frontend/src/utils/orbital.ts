import type { Feature, MultiLineString, Position } from 'geojson';
import {
    degreesLat,
    degreesLong,
    eciToGeodetic,
    gstime,
    propagate,
    twoline2satrec,
    type SatRec
} from 'satellite.js';
import type { OrbitalPosition } from '../types/telemetry';

export interface ParsedSatellite {
    name: string;
    satnum: number | string;
    satrec: SatRec;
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

    return {
        name: entry.name,
        id: entry.satnum,
        latitude,
        longitude,
        altitude_km: roundedAlt,
        altitude: roundedAlt,
        velocity_kms: Math.round(velocityKms * 100) / 100,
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
