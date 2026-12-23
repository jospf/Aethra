import { useState, useEffect } from 'react';

/**
 * Hook to fetch satellite constellation data
 * @param {string} group - 'gps', 'iridium', 'starlink'
 * @param {boolean} enabled - Enable/disable polling
 * @param {number} intervalMs - Poll interval in ms (default 15s)
 */
export function useSatellites(group, enabled = false, intervalMs = 15000) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!enabled || !group) return;

        const controller = new AbortController();

        const fetchData = async () => {
            try {
                setLoading(true);
                const response = await fetch(`/api/satellites/${group}`, { signal: controller.signal });
                if (!response.ok) throw new Error('Failed to fetch');
                const json = await response.json();
                setData(json);
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.error(`Error fetching satellites (${group}):`, err);
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        fetchData();
        const interval = setInterval(fetchData, intervalMs);

        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [group, enabled, intervalMs]);

    return { data, loading };
}
