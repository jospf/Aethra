import { useEffect, useRef, useState } from 'react';
import { useISS } from './useISS';

const TLE_REFRESH_MS = 30 * 60 * 1000;

/**
 * Client-side SGP4 orbital propagation powered by a satellite.js Web Worker
 * fed by the backend's cached /api/tle/{group} endpoints.
 * Falls back cleanly to backend /api/iss polling if Web Workers are unavailable.
 */
export function useOrbitalWorker({
    stationsActive = false,
    trackActive = false,
    activeGroups = []
} = {}) {
    const workerRef = useRef(null);
    const loadedGroupsRef = useRef(new Map()); // group -> fetchedAt ms
    const [workerFailed, setWorkerFailed] = useState(false);

    const [orbitalState, setOrbitalState] = useState({
        issData: null,
        issTrack: null,
        tiangongData: null,
        constellations: {}
    });

    // Fallback polling only if Web Worker initialization failed
    const fallbackISS = useISS(workerFailed && (stationsActive || trackActive));

    const groupsKey = activeGroups.slice().sort().join(',');

    useEffect(() => {
        if (typeof Worker === 'undefined') {
            setWorkerFailed(true);
            return;
        }

        let worker;
        try {
            worker = new Worker(
                new URL('../workers/orbitalWorker.js', import.meta.url),
                { type: 'module' }
            );
        } catch (err) {
            console.warn('Orbital Web Worker unavailable, falling back to /api/iss:', err);
            setWorkerFailed(true);
            return;
        }

        workerRef.current = worker;

        worker.onmessage = (event) => {
            const msg = event.data;
            if (!msg || msg.type !== 'ORBITAL_UPDATE') return;
            setOrbitalState((prev) => ({
                issData: msg.issData ?? prev.issData,
                issTrack: msg.issTrack ?? prev.issTrack,
                tiangongData: msg.tiangongData ?? prev.tiangongData,
                constellations: msg.constellations
                    ? { ...prev.constellations, ...msg.constellations }
                    : prev.constellations
            }));
        };

        worker.onerror = (err) => {
            console.warn('Orbital Web Worker error, falling back to /api/iss:', err);
            setWorkerFailed(true);
        };

        return () => {
            worker.terminate();
            workerRef.current = null;
        };
    }, []);

    // Keep worker informed of active targets & lazily fetch TLEs
    useEffect(() => {
        const worker = workerRef.current;
        if (!worker || workerFailed) return;

        const groups = groupsKey ? groupsKey.split(',') : [];
        const needStations = stationsActive || trackActive;

        worker.postMessage({
            type: 'SET_ACTIVE',
            stations: needStations,
            track: trackActive,
            groups
        });

        const needed = [];
        if (needStations) needed.push('stations');
        for (const g of groups) needed.push(g);

        if (needed.length === 0) return;

        const controller = new AbortController();

        const fetchTle = async (group) => {
            const lastFetch = loadedGroupsRef.current.get(group) || 0;
            if (Date.now() - lastFetch < TLE_REFRESH_MS) return;

            try {
                const res = await fetch(`/api/tle/${group}`, { signal: controller.signal });
                if (!res.ok) return;
                const data = await res.json();
                if (data?.raw_tle && workerRef.current) {
                    loadedGroupsRef.current.set(group, Date.now());
                    workerRef.current.postMessage({
                        type: 'LOAD_TLE',
                        group,
                        rawTle: data.raw_tle
                    });
                }
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.warn(`Failed to fetch TLE group '${group}':`, err);
            }
        };

        needed.forEach(fetchTle);
        const interval = setInterval(() => {
            needed.forEach(fetchTle);
        }, TLE_REFRESH_MS);

        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [stationsActive, trackActive, groupsKey, workerFailed]);

    if (workerFailed) {
        return {
            issData: fallbackISS.issData,
            issTrack: fallbackISS.issTrack,
            tiangongData: null,
            constellations: {}
        };
    }

    return orbitalState;
}
