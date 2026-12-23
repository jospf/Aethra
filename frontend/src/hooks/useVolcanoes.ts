import type { FeatureCollection } from 'geojson';
import { useEffect, useState } from 'react';

export function useVolcanoes(enabled = true): {
    volcanoData: FeatureCollection | null;
    loading: boolean;
    error: Error | null;
} {
    const [volcanoData, setVolcanoData] = useState<FeatureCollection | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchVolcanoData = async () => {
            try {
                setLoading(true);
                const response = await fetch('/api/volcanoes', { signal: controller.signal });
                if (!response.ok) {
                    throw new Error('Failed to fetch volcano data');
                }
                const data = (await response.json()) as FeatureCollection;
                setVolcanoData(data);
                setError(null);
            } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                console.error('Error fetching volcano data:', err);
                setError(err instanceof Error ? err : new Error(String(err)));
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        void fetchVolcanoData();
        const interval = setInterval(() => void fetchVolcanoData(), 30 * 60 * 1000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { volcanoData, loading, error };
}
