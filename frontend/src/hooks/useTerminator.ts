import { useEffect, useState } from 'react';
import type { TerminatorSnapshot } from '../types/telemetry';
import {
    createNightPolygon,
    createTwilightPolygons,
    getSubsolarPoint
} from '../utils/terminator';

function computeSnapshot(date: Date): TerminatorSnapshot {
    return {
        twilightCollection: createTwilightPolygons(date),
        nightPolygon: createNightPolygon(date),
        subsolarPoint: getSubsolarPoint(date)
    };
}

/**
 * Calculates and updates terminator twilight polygons and subsolar point every minute.
 */
export function useTerminator(): TerminatorSnapshot {
    const [snapshot, setSnapshot] = useState<TerminatorSnapshot>(() => computeSnapshot(new Date()));

    useEffect(() => {
        const update = () => setSnapshot(computeSnapshot(new Date()));
        const interval = setInterval(update, 60000);
        return () => clearInterval(interval);
    }, []);

    return snapshot;
}
