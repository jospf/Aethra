import {
    twoline2satrec,
    propagate,
    gstime,
    eciToGeodetic,
    degreesLat,
    degreesLong
} from 'satellite.js';

const groupSatellites = new Map(); // group -> Array<{ name, satnum, satrec }>

let activeConfig = {
    stations: false,
    track: false,
    groups: []
};

let stationTimer = null;
let trackTimer = null;
let constellationTimer = null;

function parseTleText(rawTle) {
    const lines = rawTle
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

    const parsed = [];
    let i = 0;

    while (i < lines.length) {
        let name;
        let line1;
        let line2;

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
            const satnum = Number.parseInt(satrec.satnum, 10) || line1.slice(2, 7).trim();
            parsed.push({ name, satnum, satrec });
        } catch {
            // Skip malformed TLE entries
        }
    }

    return parsed;
}

function propagateSingle(entry, date, gmst) {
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
    const velocityKms =
        vel && typeof vel === 'object' ? Math.hypot(vel.x, vel.y, vel.z) : 0;

    return {
        name: entry.name,
        id: entry.satnum,
        latitude,
        longitude,
        altitude_km: Math.round(altitudeKm * 100) / 100,
        altitude: Math.round(altitudeKm * 100) / 100,
        velocity_kms: Math.round(velocityKms * 100) / 100,
        timestamp: date.toISOString()
    };
}

function findStation(list, targetName, targetSatnum, fallbackPrefix) {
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

function computeTrack(entry, now) {
    const nowMs = now.getTime();
    const segments = [];
    let current = [];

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

function emitStations(includeTrack = false) {
    const stations = groupSatellites.get('stations');
    if (!stations || stations.length === 0) return;

    const now = new Date();
    const gmst = gstime(now);

    const issEntry = findStation(stations, 'ISS (ZARYA)', 25544);
    const tiangongEntry = findStation(stations, 'CSS (TIANHE)', 48274, 'CSS');

    const payload = {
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

    self.postMessage(payload);
}

function emitConstellations() {
    if (!activeConfig.groups || activeConfig.groups.length === 0) return;

    const now = new Date();
    const gmst = gstime(now);
    const constellations = {};

    for (const group of activeConfig.groups) {
        const entries = groupSatellites.get(group);
        if (!entries || entries.length === 0) continue;

        const features = [];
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

        constellations[group] = {
            type: 'FeatureCollection',
            features
        };
    }

    if (Object.keys(constellations).length > 0) {
        self.postMessage({
            type: 'ORBITAL_UPDATE',
            constellations
        });
    }
}

function syncTimers() {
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

self.onmessage = (event) => {
    const msg = event.data || {};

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
