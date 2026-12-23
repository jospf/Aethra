import { useState, useEffect } from 'react';

export function useMoon(enabled = true) {
    const [moonData, setMoonData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchMoonData = async () => {
            try {
                setLoading(true);
                const response = await fetch('/api/moon', { signal: controller.signal });
                if (!response.ok) {
                    throw new Error('Failed to fetch moon data');
                }
                const data = await response.json();
                setMoonData(data);
                setError(null);
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.error(err);
                setError(err);
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        fetchMoonData();
        const interval = setInterval(fetchMoonData, 600000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { moonData, loading, error };
}
