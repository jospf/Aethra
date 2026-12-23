import { useState, useEffect } from 'react';

export function useAurora(enabled = true) {
    const [auroraData, setAuroraData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchAuroraData = async () => {
            try {
                setLoading(true);
                const response = await fetch('/api/aurora', { signal: controller.signal });
                if (!response.ok) throw new Error('Failed to fetch aurora data');

                const geoJson = await response.json();
                setAuroraData(geoJson);
                setError(null);
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.error('Error fetching aurora data:', err);
                setError(err);
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        fetchAuroraData();
        const interval = setInterval(fetchAuroraData, 600000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { auroraData, loading, error };
}
