import { useState, useEffect } from 'react';
import {
    createNightPolygon,
    createTwilightPolygons,
    getSubsolarPoint
} from '../utils/terminator';

function computeSnapshot(date) {
    return {
        twilightCollection: createTwilightPolygons(date),
        nightPolygon: createNightPolygon(date),
        subsolarPoint: getSubsolarPoint(date)
    };
}

/**
 * Calculates and updates terminator twilight polygons and subsolar point every minute.
 */
export function useTerminator() {
    const [snapshot, setSnapshot] = useState(() => computeSnapshot(new Date()));

    useEffect(() => {
        const update = () => setSnapshot(computeSnapshot(new Date()));
        const interval = setInterval(update, 60000);
        return () => clearInterval(interval);
    }, []);

    return snapshot;
}
