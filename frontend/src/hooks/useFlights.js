import { useState, useEffect } from 'react';

export function useFlights(enabled = true) {
    const [flightData, setFlightData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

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
                const data = await response.json();
                setFlightData(data);
                setError(null);
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.error('Flight data error:', err);
                setError(err);
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        fetchFlights();
        const interval = setInterval(fetchFlights, 30000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { flightData, loading, error };
}
