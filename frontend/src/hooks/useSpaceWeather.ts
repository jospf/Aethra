import { useEffect, useState } from 'react';
import type { KpHistoryPoint, SpaceWeatherState, XrayHistoryPoint } from '../types/telemetry';

interface SpaceWeatherApiResponse {
    kp_index?: number | null;
    solar_wind_speed?: number | null;
    bt?: number | null;
    bz_gsm?: number | null;
    solar_flare_class?: string | null;
    xray_flux?: number | null;
    geomagnetic_storm_level?: string;
    is_simulated?: boolean;
    kp_history?: KpHistoryPoint[];
    xray_history?: XrayHistoryPoint[];
    solar_disk_urls?: { '193'?: string; '304'?: string };
    updated_at?: string | null;
}

/**
 * Fetches planetary Space Weather telemetry from the backend NOAA SWPC gateway.
 */
export function useSpaceWeather(enabled = true): SpaceWeatherState {
    const [spaceWeather, setSpaceWeather] = useState<SpaceWeatherState>({
        kpIndex: null,
        solarWindSpeed: null,
        bt: null,
        bzGsm: null,
        solarFlare: null,
        xrayFlux: null,
        geomagneticStormLevel: 'Nominal',
        isSimulated: false,
        kpHistory: [],
        xrayHistory: [],
        solarDiskUrls: {
            '193': '/api/space-weather/solar-disk?channel=193',
            '304': '/api/space-weather/solar-disk?channel=304'
        },
        updatedAt: null,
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
                const data = (await response.json()) as SpaceWeatherApiResponse;

                setSpaceWeather({
                    kpIndex: data.kp_index ?? null,
                    solarWindSpeed: data.solar_wind_speed ?? null,
                    bt: data.bt ?? null,
                    bzGsm: data.bz_gsm ?? null,
                    solarFlare: data.solar_flare_class ?? null,
                    xrayFlux: data.xray_flux ?? null,
                    geomagneticStormLevel: data.geomagnetic_storm_level || 'Nominal',
                    isSimulated: Boolean(data.is_simulated),
                    kpHistory: Array.isArray(data.kp_history) ? data.kp_history : [],
                    xrayHistory: Array.isArray(data.xray_history) ? data.xray_history : [],
                    solarDiskUrls: data.solar_disk_urls ?? {
                        '193': '/api/space-weather/solar-disk?channel=193',
                        '304': '/api/space-weather/solar-disk?channel=304'
                    },
                    updatedAt: data.updated_at ?? null,
                    loading: false,
                    error: null
                });
            } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                console.warn('Error fetching space weather from backend gateway:', err);
                setSpaceWeather((prev) => ({
                    ...prev,
                    loading: false,
                    error: err instanceof Error ? err.message : String(err)
                }));
            }
        };

        void fetchSpaceWeather();
        const interval = setInterval(() => void fetchSpaceWeather(), 180000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return spaceWeather;
}
