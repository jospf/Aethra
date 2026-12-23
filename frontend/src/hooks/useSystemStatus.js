import { useState, useEffect } from 'react';

/**
 * Polls /api/status to reflect real backend connectivity and upstream cache freshness.
 */
export function useSystemStatus(intervalMs = 30000) {
    const [systemStatus, setSystemStatus] = useState({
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
                const data = await response.json();
                setSystemStatus({
                    status: data.status === 'degraded' ? 'degraded' : 'online',
                    feeds: data.feeds || {},
                    ais: data.ais || null,
                    version: data.version || null
                });
            } catch (err) {
                if (err.name === 'AbortError') return;
                setSystemStatus((prev) => ({
                    ...prev,
                    status: 'offline'
                }));
            }
        };

        fetchStatus();
        const interval = setInterval(fetchStatus, intervalMs);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [intervalMs]);

    return systemStatus;
}
