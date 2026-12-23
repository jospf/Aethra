import React, { useMemo } from 'react';
import { useSpaceWeather } from '../../hooks/useSpaceWeather';

export default function Ticker({ earthquakeData, volcanoData, moonData, issData, enabled = true }) {
    const spaceWeather = useSpaceWeather(enabled);
    const tickerItems = useMemo(() => {
        const items = [];

        // 1. Earthquakes (Magnitude >= 4.0 in the last 24 hours)
        if (earthquakeData && earthquakeData.features) {
            const twentyFourHoursAgo = Date.now() - (24 * 60 * 60 * 1000);
            const significantQuakes = earthquakeData.features.filter(
                (q) => q.properties.mag >= 4.0 && q.properties.time >= twentyFourHoursAgo
            );

            significantQuakes.forEach((quake) => {
                items.push(
                    <span key={quake.id} className="text-orange-400 font-semibold mx-8">
                        ⚠️ M {quake.properties.mag.toFixed(1)} Earthquake - {quake.properties.place}
                    </span>
                );
            });
        }

        // 2. Volcanoes (High alert / Erupting)
        if (volcanoData && volcanoData.features) {
            const eruptingVolcanoes = volcanoData.features.filter(
                (v) => v.properties.alert_level === 'high'
            );

            eruptingVolcanoes.forEach((volcano) => {
                items.push(
                    <span key={volcano.properties.id || volcano.properties.name} className="text-red-500 font-semibold mx-8">
                        🌋 Volcano Erupting: {volcano.properties.name}, {volcano.properties.region}
                    </span>
                );
            });
        }

        // 3. Celestial Data
        if (moonData) {
            items.push(
                <span key="moon" className="text-gray-300 mx-8">
                    🌕 Moon Phase: {moonData.phase_name.replace(/-/g, ' ').toUpperCase()} ({Math.round(moonData.illumination * 100)}% Illumination)
                </span>
            );
        }

        if (issData && issData.latitude != null && issData.longitude != null) {
            const alt = issData.altitude_km ?? issData.altitude;
            const altText = Number.isFinite(alt) ? ` (Alt: ${Math.round(alt)} km)` : '';
            const latDir = issData.latitude >= 0 ? 'N' : 'S';
            const lonDir = issData.longitude >= 0 ? 'E' : 'W';
            items.push(
                <span key="iss" className="text-cyan-400 mx-8">
                    🛰️ ISS Position: {Math.abs(issData.latitude).toFixed(2)}°{latDir}, {Math.abs(issData.longitude).toFixed(2)}°{lonDir}{altText}
                </span>
            );
        }

        // 4. Space Weather Data (live NOAA SWPC via backend gateway)
        if (spaceWeather && !spaceWeather.loading) {
            const estSuffix = spaceWeather.isSimulated ? ' (EST)' : '';
            if (spaceWeather.solarWindSpeed != null) {
                items.push(
                    <span key="solar-wind" className="text-yellow-400 font-semibold mx-8">
                        ☀️ SOLAR WIND: {spaceWeather.solarWindSpeed} km/s{estSuffix}
                    </span>
                );
            }
            if (spaceWeather.kpIndex != null) {
                const bzText = spaceWeather.bzGsm != null ? ` • Bz: ${spaceWeather.bzGsm} nT` : '';
                items.push(
                    <span key="kp-index" className={`font-semibold mx-8 ${spaceWeather.kpIndex >= 4.0 ? 'text-red-400 animate-pulse' : 'text-green-400'}`}>
                        🧲 GEOMAGNETIC SCALE: Kp-{spaceWeather.kpIndex.toFixed(2)} ({spaceWeather.geomagneticStormLevel}){bzText}{estSuffix}
                    </span>
                );
            }
            if (spaceWeather.solarFlare) {
                items.push(
                    <span key="solar-flare" className="text-orange-400 font-semibold mx-8">
                        💥 SOLAR FLARE: Class {spaceWeather.solarFlare}{estSuffix}
                    </span>
                );
            }
        }

        // Add a general system status if no major events
        if (items.length <= 2) {
            items.push(
                <span key="status" className="text-green-400 mx-8">
                    🟢 SYSTEM NOMINAL. NO MAJOR SEISMIC OR VOLCANIC EVENTS DETECTED IN THE LAST 24 HOURS.
                </span>
            );
        }

        const duplicatedItems = [];
        for (let i = 0; i < 4; i++) {
            duplicatedItems.push(
                <React.Fragment key={`copy-${i}`}>
                    {items}
                </React.Fragment>
            );
        }

        return duplicatedItems;
    }, [earthquakeData, volcanoData, moonData, issData, spaceWeather]);

    return (
        <div className="absolute bottom-0 left-0 w-full h-8 bg-slate-900/80 backdrop-blur-md border-t border-white/10 z-20 overflow-hidden flex items-center pointer-events-auto">
            <div className="flex animate-marquee whitespace-nowrap">
                {tickerItems}
            </div>
        </div>
    );
}
