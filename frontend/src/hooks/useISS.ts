import type { Feature, MultiLineString } from 'geojson';
import { useEffect, useState } from 'react';
import type { OrbitalPosition } from '../types/telemetry';

function isAbortError(err: unknown): boolean {
    return err instanceof DOMException && err.name === 'AbortError';
}

export function useISS(enabled = true): {
    issData: OrbitalPosition | null;
    issTrack: Feature<MultiLineString> | null;
} {
    const [issData, setIssData] = useState<OrbitalPosition | null>(null);
    const [issTrack, setIssTrack] = useState<Feature<MultiLineString> | null>(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchISS = async () => {
            try {
                const response = await fetch('/api/iss', { signal: controller.signal });
                if (response.ok) {
                    const data = (await response.json()) as OrbitalPosition;
                    setIssData(data);
                }
            } catch (error) {
                if (isAbortError(error)) return;
                console.error('Failed to fetch ISS data:', error);
            }
        };

        const fetchTrack = async () => {
            try {
                const response = await fetch('/api/iss/track', { signal: controller.signal });
                if (response.ok) {
                    const data = (await response.json()) as Feature<MultiLineString>;
                    setIssTrack(data);
                }
            } catch (error) {
                if (isAbortError(error)) return;
                console.error('Failed to fetch ISS track:', error);
            }
        };

        void fetchISS();
        void fetchTrack();

        const intervalISS = setInterval(() => void fetchISS(), 10000);
        const intervalTrack = setInterval(() => void fetchTrack(), 60000);

        return () => {
            controller.abort();
            clearInterval(intervalISS);
            clearInterval(intervalTrack);
        };
    }, [enabled]);

    return { issData, issTrack };
}
