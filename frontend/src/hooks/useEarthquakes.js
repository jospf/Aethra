import { useState, useEffect } from 'react';

export function useEarthquakes(enabled = true) {
    const [earthquakeData, setEarthquakeData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchEarthquakes = async () => {
            try {
                setLoading(true);
                const response = await fetch('/api/earthquakes', { signal: controller.signal });
                if (!response.ok) throw new Error('Failed to fetch earthquake data');

                const data = await response.json();
                setEarthquakeData(data);
                setError(null);
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.error('Error fetching earthquake data:', err);
                setError(err);
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        fetchEarthquakes();
        const interval = setInterval(fetchEarthquakes, 180000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { earthquakeData, loading, error };
}
