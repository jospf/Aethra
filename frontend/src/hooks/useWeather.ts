import { useEffect, useState } from 'react';
import type { WeatherRadarFrame, WeatherRadarState } from '../types/telemetry';

interface WeatherRadarApiResponse {
    radarPath?: string | null;
    host?: string;
    infraredPath?: string | null;
    pastFrames?: WeatherRadarFrame[];
    nowcastFrames?: WeatherRadarFrame[];
}

export function useWeather(enabled = true): WeatherRadarState {
    const [weatherData, setWeatherData] = useState<WeatherRadarState>({
        radarPath: null,
        host: 'https://tilecache.rainviewer.com',
        infraredPath: null,
        pastFrames: [],
        nowcastFrames: [],
        loading: false,
        error: null
    });

    useEffect(() => {
        if (!enabled) return;

        const controller = new AbortController();

        const fetchWeatherConfig = async () => {
            try {
                setWeatherData((prev) => ({ ...prev, loading: true }));
                const response = await fetch('/api/weather/radar', { signal: controller.signal });
                if (!response.ok) throw new Error('Failed to fetch weather config');

                const data = (await response.json()) as WeatherRadarApiResponse;

                setWeatherData({
                    radarPath: data.radarPath ?? null,
                    host: data.host || 'https://tilecache.rainviewer.com',
                    infraredPath: data.infraredPath ?? null,
                    pastFrames: data.pastFrames ?? [],
                    nowcastFrames: data.nowcastFrames ?? [],
                    loading: false,
                    error: null
                });
            } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                console.error('Error fetching weather data:', err);
                setWeatherData((prev) => ({
                    ...prev,
                    radarPath: null,
                    loading: false,
                    error: err instanceof Error ? err : new Error(String(err))
                }));
            }
        };

        void fetchWeatherConfig();
        const interval = setInterval(() => void fetchWeatherConfig(), 300000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return weatherData;
}
