import type { FeatureCollection } from 'geojson';
import { useEffect, useState } from 'react';
import type { SatelliteGroup } from '../types/telemetry';

export function useSatellites(
    group: SatelliteGroup,
    enabled = false,
    intervalMs = 15000
): { data: FeatureCollection | null; loading: boolean } {
    const [data, setData] = useState<FeatureCollection | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!enabled || !group) return;

        const controller = new AbortController();

        const fetchData = async () => {
            try {
                setLoading(true);
                const response = await fetch(`/api/satellites/${group}`, {
                    signal: controller.signal
                });
                if (!response.ok) throw new Error('Failed to fetch');
                const json = (await response.json()) as FeatureCollection;
                setData(json);
            } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                console.error(`Error fetching satellites (${group}):`, err);
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        void fetchData();
        const interval = setInterval(() => void fetchData(), intervalMs);

        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [group, enabled, intervalMs]);

    return { data, loading };
}
