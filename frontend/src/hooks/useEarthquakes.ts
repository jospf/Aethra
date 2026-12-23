import type { FeatureCollection } from 'geojson';
import { useEffect, useState } from 'react';

function isAbortError(err: unknown): boolean {
    return err instanceof DOMException && err.name === 'AbortError';
}

export function useEarthquakes(enabled = true): {
    earthquakeData: FeatureCollection | null;
    loading: boolean;
    error: Error | null;
} {
    const [earthquakeData, setEarthquakeData] = useState<FeatureCollection | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchEarthquakes = async () => {
            try {
                setLoading(true);
                const response = await fetch('/api/earthquakes', { signal: controller.signal });
                if (!response.ok) throw new Error('Failed to fetch earthquake data');

                const data = (await response.json()) as FeatureCollection;
                setEarthquakeData(data);
                setError(null);
            } catch (err) {
                if (isAbortError(err)) return;
                console.error('Error fetching earthquake data:', err);
                setError(err instanceof Error ? err : new Error(String(err)));
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        void fetchEarthquakes();
        const interval = setInterval(() => void fetchEarthquakes(), 180000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { earthquakeData, loading, error };
}
