import { useEffect, useState } from 'react';
import type { MoonTelemetry } from '../types/telemetry';

function isAbortError(err: unknown): boolean {
    return err instanceof DOMException && err.name === 'AbortError';
}

export function useMoon(enabled = true): {
    moonData: MoonTelemetry | null;
    loading: boolean;
    error: Error | null;
} {
    const [moonData, setMoonData] = useState<MoonTelemetry | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);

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
                const data = (await response.json()) as MoonTelemetry;
                setMoonData(data);
                setError(null);
            } catch (err) {
                if (isAbortError(err)) return;
                console.error(err);
                setError(err instanceof Error ? err : new Error(String(err)));
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        void fetchMoonData();
        const interval = setInterval(() => void fetchMoonData(), 600000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return { moonData, loading, error };
}
