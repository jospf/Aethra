import { useState, useEffect } from 'react';

export function useShips(enabled = true) {
    const [shipData, setShipData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchShips = async () => {
            try {
                setLoading(true);
                const response = await fetch('/api/ships', { signal: controller.signal });
                if (!response.ok) {
                    throw new Error('Failed to fetch ship data');
                }
                const data = await response.json();
                setShipData(data);
                setError(null);
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.error('Ship data error:', err);
                setError(err);
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        fetchShips();
        const interval = setInterval(fetchShips, 10000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { shipData, loading, error };
}
