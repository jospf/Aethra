import { useState, useEffect } from 'react';

export function useWeather(enabled = true) {
    const [weatherData, setWeatherData] = useState({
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

                const data = await response.json();

                setWeatherData({
                    radarPath: data.radarPath ?? null,
                    host: data.host || 'https://tilecache.rainviewer.com',
                    infraredPath: data.infraredPath ?? null,
                    pastFrames: data.pastFrames || [],
                    nowcastFrames: data.nowcastFrames || [],
                    loading: false,
                    error: null
                });
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.error('Error fetching weather data:', err);
                setWeatherData((prev) => ({
                    ...prev,
                    radarPath: null,
                    loading: false,
                    error: err
                }));
            }
        };

        fetchWeatherConfig();
        const interval = setInterval(fetchWeatherConfig, 300000);
        return () => {
            controller.abort();
            clearInterval(interval);
        };
    }, [enabled]);

    return weatherData;
}
