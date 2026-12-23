import { useState, useEffect } from 'react';

export function useISS(enabled = true) {
    const [issData, setIssData] = useState(null);
    const [issTrack, setIssTrack] = useState(null);

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchISS = async () => {
            try {
                const response = await fetch('/api/iss', { signal: controller.signal });
                if (response.ok) {
                    const data = await response.json();
                    setIssData(data);
                }
            } catch (error) {
                if (error.name === 'AbortError') return;
                console.error('Failed to fetch ISS data:', error);
            }
        };

        const fetchTrack = async () => {
            try {
                const response = await fetch('/api/iss/track', { signal: controller.signal });
                if (response.ok) {
                    const data = await response.json();
                    setIssTrack(data);
                }
            } catch (error) {
                if (error.name === 'AbortError') return;
                console.error('Failed to fetch ISS track:', error);
            }
        };

        fetchISS();
        fetchTrack();

        const intervalISS = setInterval(fetchISS, 10000);
        const intervalTrack = setInterval(fetchTrack, 60000);

        return () => {
            controller.abort();
            clearInterval(intervalISS);
            clearInterval(intervalTrack);
        };
    }, [enabled]);

    return { issData, issTrack };
}
