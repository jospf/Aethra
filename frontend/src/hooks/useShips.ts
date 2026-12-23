import type { FeatureCollection } from 'geojson';
import { useEffect, useState } from 'react';
import type { ShipTrafficMetadata } from '../types/telemetry';

interface ShipsApiResponse extends FeatureCollection {
    metadata?: ShipTrafficMetadata;
}

export function useShips(enabled = true): {
    shipData: FeatureCollection | null;
    shipMeta: ShipTrafficMetadata | null;
    loading: boolean;
    error: Error | null;
} {
    const [shipData, setShipData] = useState<FeatureCollection | null>(null);
    const [shipMeta, setShipMeta] = useState<ShipTrafficMetadata | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);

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
                const data = (await response.json()) as ShipsApiResponse;
                setShipData(data);
                setShipMeta(data.metadata ?? null);
                setError(null);
            } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                console.error('Ship data error:', err);
                setError(err instanceof Error ? err : new Error(String(err)));
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        void fetchShips();
        const interval = setInterval(() => void fetchShips(), 15000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { shipData, shipMeta, loading, error };
}
