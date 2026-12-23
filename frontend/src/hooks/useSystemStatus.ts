import { useEffect, useState } from 'react';
import type { AISStatus, FeedStatus, SystemHealthState } from '../types/telemetry';

interface SystemStatusApiResponse {
    status?: string;
    feeds?: Record<string, FeedStatus>;
    ais?: AISStatus | null;
    version?: string | null;
}

/**
 * Polls /api/status to reflect real backend connectivity and upstream cache freshness.
 */
export function useSystemStatus(intervalMs = 30000): SystemHealthState {
    const [systemStatus, setSystemStatus] = useState<SystemHealthState>({
        status: 'online',
        feeds: {},
        ais: null,
        version: null
    });

    useEffect(() => {
        const controller = new AbortController();

        const fetchStatus = async () => {
            try {
                const response = await fetch('/api/status', { signal: controller.signal });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const data = (await response.json()) as SystemStatusApiResponse;
                setSystemStatus({
                    status: data.status === 'degraded' ? 'degraded' : 'online',
                    feeds: data.feeds ?? {},
                    ais: data.ais ?? null,
                    version: data.version ?? null
                });
            } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                setSystemStatus((prev) => ({
                    ...prev,
                    status: 'offline'
                }));
            }
        };

        void fetchStatus();
        const interval = setInterval(() => void fetchStatus(), intervalMs);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [intervalMs]);

    return systemStatus;
}
