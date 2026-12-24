import type { FeatureCollection } from 'geojson';
import { useEffect, useState } from 'react';

export interface WildfiresHookResult {
    wildfireData: FeatureCollection | null;
    loading: boolean;
    error: Error | null;
}

export function useWildfires(enabled = true): WildfiresHookResult {
    const [wildfireData, setWildfireData] = useState<FeatureCollection | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchWildfires = async () => {
            try {
                setLoading(true);
                const res = await fetch('/api/wildfires', { signal: controller.signal });
                if (!res.ok) throw new Error('Failed to fetch wildfires');
                const data = (await res.json()) as FeatureCollection;
                setWildfireData(data);
                setError(null);
            } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                console.warn('Error fetching active wildfires:', err);
                setError(err instanceof Error ? err : new Error(String(err)));
            } finally {
                setLoading(false);
            }
        };

        void fetchWildfires();
        const interval = setInterval(() => void fetchWildfires(), 900000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { wildfireData, loading, error };
}
