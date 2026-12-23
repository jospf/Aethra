import type { FeatureCollection } from 'geojson';
import { useEffect, useState } from 'react';

function isAbortError(err: unknown): boolean {
    return err instanceof DOMException && err.name === 'AbortError';
}

export interface AsyncDataResult<T> {
    data: T | null;
    loading: boolean;
    error: Error | null;
}

export function useAurora(enabled = true): {
    auroraData: FeatureCollection | null;
    loading: boolean;
    error: Error | null;
} {
    const [auroraData, setAuroraData] = useState<FeatureCollection | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchAuroraData = async () => {
            try {
                setLoading(true);
                const response = await fetch('/api/aurora', { signal: controller.signal });
                if (!response.ok) throw new Error('Failed to fetch aurora data');

                const geoJson = (await response.json()) as FeatureCollection;
                setAuroraData(geoJson);
                setError(null);
            } catch (err) {
                if (isAbortError(err)) return;
                console.error('Error fetching aurora data:', err);
                setError(err instanceof Error ? err : new Error(String(err)));
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        void fetchAuroraData();
        const interval = setInterval(() => void fetchAuroraData(), 600000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { auroraData, loading, error };
}
