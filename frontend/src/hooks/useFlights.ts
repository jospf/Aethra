import type { FeatureCollection } from 'geojson';
import { useEffect, useState } from 'react';

function isAbortError(err: unknown): boolean {
    return err instanceof DOMException && err.name === 'AbortError';
}

export function useFlights(enabled = true): {
    flightData: FeatureCollection | null;
    loading: boolean;
    error: Error | null;
} {
    const [flightData, setFlightData] = useState<FeatureCollection | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchFlights = async () => {
            try {
                setLoading(true);
                const response = await fetch('/api/flights', { signal: controller.signal });
                if (!response.ok) {
                    throw new Error('Failed to fetch flight data');
                }
                const data = (await response.json()) as FeatureCollection;
                setFlightData(data);
                setError(null);
            } catch (err) {
                if (isAbortError(err)) return;
                console.error('Flight data error:', err);
                setError(err instanceof Error ? err : new Error(String(err)));
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        void fetchFlights();
        const interval = setInterval(() => void fetchFlights(), 30000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { flightData, loading, error };
}
