import type { Feature, FeatureCollection, MultiLineString, Point } from 'geojson';
import { gstime } from 'satellite.js';
import type { ConstellationMap, OrbitalPosition, SatelliteGroup, TleGroup } from '../types/telemetry';
import {
    computeTrack,
    findStation,
    parseTleText,
    propagateSingle,
    type ParsedSatellite
} from '../utils/orbital';

type OrbitalWorkerInboundMessage =
    | { type: 'LOAD_TLE'; group: TleGroup; rawTle: string }
    | { type: 'SET_ACTIVE'; stations: boolean; track: boolean; groups: SatelliteGroup[] }
    | { type: 'TICK_STATIONS'; includeTrack?: boolean };

export interface OrbitalWorkerOutboundMessage {
    type: 'ORBITAL_UPDATE';
    issData?: OrbitalPosition;
    issTrack?: Feature<MultiLineString>;
    tiangongData?: OrbitalPosition;
    constellations?: ConstellationMap;
}

interface WorkerScope {
    onmessage: ((event: MessageEvent<OrbitalWorkerInboundMessage>) => void) | null;
    postMessage(message: OrbitalWorkerOutboundMessage): void;
}

const workerScope = self as unknown as WorkerScope;

const groupSatellites = new Map<TleGroup, ParsedSatellite[]>();

let activeConfig: {
    stations: boolean;
    track: boolean;
    groups: SatelliteGroup[];
} = {
    stations: false,
    track: false,
    groups: []
};

let stationTimer: ReturnType<typeof setInterval> | null = null;
let trackTimer: ReturnType<typeof setInterval> | null = null;
let constellationTimer: ReturnType<typeof setInterval> | null = null;

function emitStations(includeTrack = false): void {
    const stations = groupSatellites.get('stations');
    if (!stations || stations.length === 0) return;

    const now = new Date();
    const gmst = gstime(now);

    const issEntry = findStation(stations, 'ISS (ZARYA)', 25544);
    const tiangongEntry = findStation(stations, 'CSS (TIANHE)', 48274, 'CSS');

    const payload: OrbitalWorkerOutboundMessage = {
        type: 'ORBITAL_UPDATE'
    };

    if (issEntry) {
        const issPos = propagateSingle(issEntry, now, gmst);
        if (issPos) payload.issData = issPos;
        if (includeTrack && activeConfig.track) {
            payload.issTrack = computeTrack(issEntry, now);
        }
    }

    if (tiangongEntry) {
        const tiangongPos = propagateSingle(tiangongEntry, now, gmst);
        if (tiangongPos) payload.tiangongData = tiangongPos;
    }

    workerScope.postMessage(payload);
}

function emitConstellations(): void {
    if (!activeConfig.groups || activeConfig.groups.length === 0) return;

    const now = new Date();
    const gmst = gstime(now);
    const constellations: ConstellationMap = {};

    for (const group of activeConfig.groups) {
        const entries = groupSatellites.get(group);
        if (!entries || entries.length === 0) continue;

        const features: Feature<Point>[] = [];
        for (let i = 0; i < entries.length; i++) {
            const pt = propagateSingle(entries[i], now, gmst);
            if (!pt) continue;
            features.push({
                type: 'Feature',
                geometry: {
                    type: 'Point',
                    coordinates: [pt.longitude, pt.latitude]
                },
                properties: {
                    name: pt.name,
                    id: pt.id,
                    altitude_km: pt.altitude_km
                }
            });
        }

        const fc: FeatureCollection<Point> = {
            type: 'FeatureCollection',
            features
        };
        constellations[group] = fc;
    }

    if (Object.keys(constellations).length > 0) {
        workerScope.postMessage({
            type: 'ORBITAL_UPDATE',
            constellations
        });
    }
}

function syncTimers(): void {
    if (activeConfig.stations) {
        if (!stationTimer) {
            stationTimer = setInterval(() => emitStations(false), 2000);
        }
    } else if (stationTimer) {
        clearInterval(stationTimer);
        stationTimer = null;
    }

    if (activeConfig.track) {
        if (!trackTimer) {
            trackTimer = setInterval(() => emitStations(true), 60000);
        }
    } else if (trackTimer) {
        clearInterval(trackTimer);
        trackTimer = null;
    }

    if (activeConfig.groups.length > 0) {
        if (!constellationTimer) {
            constellationTimer = setInterval(emitConstellations, 5000);
        }
    } else if (constellationTimer) {
        clearInterval(constellationTimer);
        constellationTimer = null;
    }
}

workerScope.onmessage = (event: MessageEvent<OrbitalWorkerInboundMessage>) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === 'LOAD_TLE' && msg.group && typeof msg.rawTle === 'string') {
        const parsed = parseTleText(msg.rawTle);
        groupSatellites.set(msg.group, parsed);
        if (msg.group === 'stations') {
            emitStations(true);
        } else if (activeConfig.groups.includes(msg.group)) {
            emitConstellations();
        }
        return;
    }

    if (msg.type === 'SET_ACTIVE') {
        activeConfig = {
            stations: Boolean(msg.stations),
            track: Boolean(msg.track),
            groups: Array.isArray(msg.groups) ? msg.groups : []
        };
        syncTimers();
        if (activeConfig.stations || activeConfig.track) {
            emitStations(activeConfig.track);
        }
        if (activeConfig.groups.length > 0) {
            emitConstellations();
        }
        return;
    }

    if (msg.type === 'TICK_STATIONS') {
        emitStations(Boolean(msg.includeTrack));
    }
};
