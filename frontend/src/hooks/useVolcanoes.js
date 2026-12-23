import { useState, useEffect } from 'react';

export function useVolcanoes(enabled = true) {
    const [volcanoData, setVolcanoData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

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
                const data = await response.json();
                setVolcanoData(data);
                setError(null);
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.error('Error fetching volcano data:', err);
                setError(err);
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        fetchVolcanoData();
        const interval = setInterval(fetchVolcanoData, 30 * 60 * 1000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { volcanoData, loading, error };
}
