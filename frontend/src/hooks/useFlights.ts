import type { FeatureCollection } from 'geojson';
import { useEffect, useState } from 'react';
import type { FlightTrafficMetadata } from '../types/telemetry';

interface FlightsApiResponse extends FeatureCollection {
    metadata?: FlightTrafficMetadata;
}

export function useFlights(enabled = true): {
    flightData: FeatureCollection | null;
    flightMeta: FlightTrafficMetadata | null;
    loading: boolean;
    error: Error | null;
} {
    const [flightData, setFlightData] = useState<FeatureCollection | null>(null);
    const [flightMeta, setFlightMeta] = useState<FlightTrafficMetadata | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);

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
                const data = (await response.json()) as FlightsApiResponse;
                setFlightData(data);
                setFlightMeta(data.metadata ?? null);
                setError(null);
            } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                console.error('Flight data error:', err);
                setError(err instanceof Error ? err : new Error(String(err)));
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        void fetchFlights();
        const interval = setInterval(() => void fetchFlights(), 30000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { flightData, flightMeta, loading, error };
}
