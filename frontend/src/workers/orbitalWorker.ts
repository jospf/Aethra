import type { Feature, FeatureCollection, MultiLineString, Point } from 'geojson';
import { gstime } from 'satellite.js';
import type {
    ConstellationMap,
    HomeLocation,
    IssPassPrediction,
    OrbitalPosition,
    SatelliteGroup,
    TleGroup
} from '../types/telemetry';
import {
    computeTrack,
    findStation,
    parseTleText,
    predictNextIssPasses,
    propagateSingle,
    type ParsedSatellite
} from '../utils/orbital';

type OrbitalWorkerInboundMessage =
    | { type: 'LOAD_TLE'; group: TleGroup; rawTle: string }
    | {
          type: 'SET_ACTIVE';
          stations: boolean;
          track: boolean;
          hubble?: boolean;
          homeLocation?: HomeLocation | null;
          groups: SatelliteGroup[];
      }
    | { type: 'TICK_STATIONS'; includeTrack?: boolean };

export interface OrbitalWorkerOutboundMessage {
    type: 'ORBITAL_UPDATE';
    issData?: OrbitalPosition;
    issTrack?: Feature<MultiLineString>;
    issPasses?: IssPassPrediction[];
    tiangongData?: OrbitalPosition;
    hubbleData?: OrbitalPosition;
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
    hubble: boolean;
    homeLocation: HomeLocation | null;
    groups: SatelliteGroup[];
} = {
    stations: false,
    track: false,
    hubble: false,
    homeLocation: null,
    groups: []
};

let stationTimer: ReturnType<typeof setInterval> | null = null;
let trackTimer: ReturnType<typeof setInterval> | null = null;
let passTimer: ReturnType<typeof setInterval> | null = null;
let constellationTimer: ReturnType<typeof setInterval> | null = null;

function emitIssPasses(): void {
    const home = activeConfig.homeLocation;
    if (!home) {
        workerScope.postMessage({ type: 'ORBITAL_UPDATE', issPasses: [] });
        return;
    }
    const stations = groupSatellites.get('stations');
    if (!stations || stations.length === 0) return;
    const issEntry = findStation(stations, 'ISS (ZARYA)', 25544);
    if (!issEntry) return;

    const passes = predictNextIssPasses(issEntry, home.lat, home.lon, new Date(), 24, 10, 3);
    workerScope.postMessage({
        type: 'ORBITAL_UPDATE',
        issPasses: passes
    });
}

function emitStations(includeTrack = false): void {
    const now = new Date();
    const gmst = gstime(now);

    const payload: OrbitalWorkerOutboundMessage = {
        type: 'ORBITAL_UPDATE'
    };

    if (activeConfig.stations || activeConfig.track) {
        const stations = groupSatellites.get('stations');
        if (stations && stations.length > 0) {
            const issEntry = findStation(stations, 'ISS (ZARYA)', 25544);
            const tiangongEntry = findStation(stations, 'CSS (TIANHE)', 48274, 'CSS');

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
        }
    }

    if (activeConfig.hubble) {
        const hubbleSource = groupSatellites.get('hubble') ?? groupSatellites.get('stations') ?? [];
        const hubbleEntry = findStation(hubbleSource, 'HST', 20580, 'HUBBLE');
        if (hubbleEntry) {
            const hubblePos = propagateSingle(hubbleEntry, now, gmst);
            if (hubblePos) payload.hubbleData = hubblePos;
        }
    }

    if (payload.issData || payload.issTrack || payload.tiangongData || payload.hubbleData) {
        workerScope.postMessage(payload);
    }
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
                    category: group,
                    altitude_km: pt.altitude_km,
                    velocity_kms: pt.velocity_kms,
                    inclination_deg: pt.inclination_deg ?? null,
                    period_min: pt.period_min ?? null,
                    footprint_radius_km: pt.footprint_radius_km ?? 0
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
    if (activeConfig.stations || activeConfig.hubble) {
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

    if (activeConfig.homeLocation) {
        if (!passTimer) {
            passTimer = setInterval(() => emitIssPasses(), 300000);
        }
    } else if (passTimer) {
        clearInterval(passTimer);
        passTimer = null;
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
            if (activeConfig.homeLocation) emitIssPasses();
        } else if (msg.group === 'hubble') {
            emitStations(false);
        } else if (activeConfig.groups.includes(msg.group)) {
            emitConstellations();
        }
        return;
    }

    if (msg.type === 'SET_ACTIVE') {
        const prevHome = activeConfig.homeLocation;
        const nextHome = msg.homeLocation ?? null;
        const homeChanged =
            prevHome?.lat !== nextHome?.lat || prevHome?.lon !== nextHome?.lon;

        activeConfig = {
            stations: Boolean(msg.stations),
            track: Boolean(msg.track),
            hubble: Boolean(msg.hubble),
            homeLocation: nextHome,
            groups: Array.isArray(msg.groups) ? msg.groups : []
        };
        syncTimers();
        if (activeConfig.stations || activeConfig.track || activeConfig.hubble) {
            emitStations(activeConfig.track);
        }
        if (homeChanged) {
            emitIssPasses();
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
