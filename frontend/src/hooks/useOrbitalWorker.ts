import type { Feature, MultiLineString } from 'geojson';
import { useEffect, useRef, useState } from 'react';
import type {
    ConstellationMap,
    HomeLocation,
    IssPassPrediction,
    OrbitalPosition,
    SatelliteGroup,
    TleGroup,
    TlePayload
} from '../types/telemetry';
import type { OrbitalWorkerOutboundMessage } from '../workers/orbitalWorker';
import { useISS } from './useISS';

const TLE_REFRESH_MS = 30 * 60 * 1000;

export interface OrbitalWorkerOptions {
    stationsActive?: boolean;
    trackActive?: boolean;
    hubbleActive?: boolean;
    homeLocation?: HomeLocation | null;
    activeGroups?: SatelliteGroup[];
}

export interface OrbitalWorkerState {
    issData: OrbitalPosition | null;
    issTrack: Feature<MultiLineString> | null;
    issPasses: IssPassPrediction[];
    tiangongData: OrbitalPosition | null;
    hubbleData: OrbitalPosition | null;
    constellations: ConstellationMap;
}

/**
 * Client-side SGP4 orbital propagation powered by a satellite.js Web Worker
 * fed by the backend's cached /api/tle/{group} endpoints.
 * Falls back cleanly to backend /api/iss polling if Web Workers are unavailable.
 */
export function useOrbitalWorker({
    stationsActive = false,
    trackActive = false,
    hubbleActive = false,
    homeLocation = null,
    activeGroups = []
}: OrbitalWorkerOptions = {}): OrbitalWorkerState {
    const workerRef = useRef<Worker | null>(null);
    const loadedGroupsRef = useRef<Map<TleGroup, number>>(new Map());
    const [workerFailed, setWorkerFailed] = useState(false);

    const [orbitalState, setOrbitalState] = useState<OrbitalWorkerState>({
        issData: null,
        issTrack: null,
        issPasses: [],
        tiangongData: null,
        hubbleData: null,
        constellations: {}
    });

    const fallbackISS = useISS(workerFailed && (stationsActive || trackActive));
    const groupsKey = activeGroups.slice().sort().join(',');

    useEffect(() => {
        if (typeof Worker === 'undefined') {
            setWorkerFailed(true);
            return;
        }

        let worker: Worker;
        try {
            worker = new Worker(
                new URL('../workers/orbitalWorker.ts', import.meta.url),
                { type: 'module' }
            );
        } catch (err) {
            console.warn('Orbital Web Worker unavailable, falling back to /api/iss:', err);
            setWorkerFailed(true);
            return;
        }

        workerRef.current = worker;

        worker.onmessage = (event: MessageEvent<OrbitalWorkerOutboundMessage>) => {
            const msg = event.data;
            if (!msg || msg.type !== 'ORBITAL_UPDATE') return;
            setOrbitalState((prev) => ({
                issData: msg.issData ?? prev.issData,
                issTrack: msg.issTrack ?? prev.issTrack,
                issPasses: msg.issPasses ?? prev.issPasses,
                tiangongData: msg.tiangongData ?? prev.tiangongData,
                hubbleData: msg.hubbleData ?? prev.hubbleData,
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

    useEffect(() => {
        const worker = workerRef.current;
        if (!worker || workerFailed) return;

        const groups = (groupsKey ? groupsKey.split(',') : []) as SatelliteGroup[];
        const needStations = stationsActive || trackActive || Boolean(homeLocation);

        worker.postMessage({
            type: 'SET_ACTIVE',
            stations: stationsActive || trackActive,
            track: trackActive,
            hubble: hubbleActive,
            homeLocation,
            groups
        });

        const needed: TleGroup[] = [];
        if (needStations) needed.push('stations');
        if (hubbleActive) needed.push('hubble');
        for (const g of groups) needed.push(g);

        if (needed.length === 0) return;

        const controller = new AbortController();

        const fetchTle = async (group: TleGroup) => {
            const lastFetch = loadedGroupsRef.current.get(group) ?? 0;
            if (Date.now() - lastFetch < TLE_REFRESH_MS) return;

            try {
                const res = await fetch(`/api/tle/${group}`, { signal: controller.signal });
                if (!res.ok) return;
                const data = (await res.json()) as Partial<TlePayload>;
                if (data?.raw_tle && workerRef.current) {
                    loadedGroupsRef.current.set(group, Date.now());
                    workerRef.current.postMessage({
                        type: 'LOAD_TLE',
                        group,
                        rawTle: data.raw_tle
                    });
                }
            } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                console.warn(`Failed to fetch TLE group '${group}':`, err);
            }
        };

        needed.forEach((group) => void fetchTle(group));
        const interval = setInterval(() => {
            needed.forEach((group) => void fetchTle(group));
        }, TLE_REFRESH_MS);

        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [stationsActive, trackActive, hubbleActive, homeLocation, groupsKey, workerFailed]);

    if (workerFailed) {
        return {
            issData: fallbackISS.issData,
            issTrack: fallbackISS.issTrack,
            issPasses: [],
            tiangongData: null,
            hubbleData: null,
            constellations: {}
        };
    }

    return orbitalState;
}
