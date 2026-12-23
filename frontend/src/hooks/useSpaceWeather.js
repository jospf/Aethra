import { useState, useEffect } from 'react';

/**
 * Hook to fetch planetary Space Weather telemetry from the backend NOAA SWPC gateway.
 */
export function useSpaceWeather(enabled = true) {
    const [spaceWeather, setSpaceWeather] = useState({
        kpIndex: null,
        solarWindSpeed: null,
        bt: null,
        bzGsm: null,
        solarFlare: null,
        geomagneticStormLevel: 'Nominal',
        isSimulated: false,
        loading: true,
        error: null
    });

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchSpaceWeather = async () => {
            try {
                const response = await fetch('/api/space-weather', { signal: controller.signal });
                if (!response.ok) throw new Error('Failed to fetch space weather');
                const data = await response.json();

                setSpaceWeather({
                    kpIndex: data.kp_index ?? null,
                    solarWindSpeed: data.solar_wind_speed ?? null,
                    bt: data.bt ?? null,
                    bzGsm: data.bz_gsm ?? null,
                    solarFlare: data.solar_flare_class ?? null,
                    geomagneticStormLevel: data.geomagnetic_storm_level || 'Nominal',
                    isSimulated: Boolean(data.is_simulated),
                    loading: false,
                    error: null
                });
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.warn('Error fetching space weather from backend gateway:', err);
                setSpaceWeather((prev) => ({
                    ...prev,
                    loading: false,
                    error: err.message
                }));
            }
        };

        fetchSpaceWeather();
        const interval = setInterval(fetchSpaceWeather, 180000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return spaceWeather;
}
