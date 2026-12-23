import type { FeatureCollection } from 'geojson';
import React, { useMemo, type ReactNode } from 'react';
import { useSpaceWeather } from '../../hooks/useSpaceWeather';
import type { MoonTelemetry, OrbitalPosition } from '../../types/telemetry';

interface TickerProps {
    earthquakeData: FeatureCollection | null;
    volcanoData: FeatureCollection | null;
    moonData: MoonTelemetry | null;
    issData: OrbitalPosition | null;
    enabled?: boolean;
}

export default function Ticker({
    earthquakeData,
    volcanoData,
    moonData,
    issData,
    enabled = true
}: TickerProps) {
    const spaceWeather = useSpaceWeather(enabled);

    const tickerItems = useMemo(() => {
        const items: ReactNode[] = [];

        if (earthquakeData?.features) {
            const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
            const significantQuakes = earthquakeData.features.filter((q) => {
                const mag = Number(q.properties?.mag ?? 0);
                const time = Number(q.properties?.time ?? 0);
                return mag >= 4.0 && time >= twentyFourHoursAgo;
            });

            significantQuakes.forEach((quake, idx) => {
                const mag = Number(quake.properties?.mag ?? 0);
                const place = String(quake.properties?.place ?? 'Unknown');
                items.push(
                    <span
                        key={String(quake.id ?? `eq-${idx}`)}
                        className="text-orange-400 font-semibold mx-8"
                    >
                        ⚠️ M {mag.toFixed(1)} Earthquake - {place}
                    </span>
                );
            });
        }

        if (volcanoData?.features) {
            const eruptingVolcanoes = volcanoData.features.filter(
                (v) => v.properties?.alert_level === 'high'
            );

            eruptingVolcanoes.forEach((volcano, idx) => {
                const name = String(volcano.properties?.name ?? 'Unknown');
                const region = String(volcano.properties?.region ?? '');
                const key = String(volcano.properties?.id ?? `${name}-${idx}`);
                items.push(
                    <span key={key} className="text-red-500 font-semibold mx-8">
                        🌋 Volcano Erupting: {name}
                        {region ? `, ${region}` : ''}
                    </span>
                );
            });
        }

        if (moonData) {
            const moonEmojis: Record<string, string> = {
                'moon-new-moon': '🌑',
                'moon-waxing-crescent': '🌒',
                'moon-first-quarter': '🌓',
                'moon-waxing-gibbous': '🌔',
                'moon-full-moon': '🌕',
                'moon-waning-gibbous': '🌖',
                'moon-last-quarter': '🌗',
                'moon-waning-crescent': '🌘'
            };
            const emoji = moonEmojis[moonData.phase_name] ?? '🌕';
            const phaseLabel = moonData.phase_name.replace(/^moon-/, '').replace(/-/g, ' ').toUpperCase();
            items.push(
                <span key="moon" className="text-gray-300 mx-8">
                    {emoji} Moon Phase: {phaseLabel} (
                    {Math.round(moonData.illumination * 100)}% Illumination)
                </span>
            );
        }

        if (issData) {
            const alt = issData.altitude_km ?? issData.altitude;
            const altText = Number.isFinite(alt) ? ` (Alt: ${Math.round(alt)} km)` : '';
            const latDir = issData.latitude >= 0 ? 'N' : 'S';
            const lonDir = issData.longitude >= 0 ? 'E' : 'W';
            items.push(
                <span key="iss" className="text-cyan-400 mx-8">
                    🛰️ ISS Position: {Math.abs(issData.latitude).toFixed(2)}°{latDir},{' '}
                    {Math.abs(issData.longitude).toFixed(2)}°{lonDir}
                    {altText}
                </span>
            );
        }

        if (!spaceWeather.loading) {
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
                    <span
                        key="kp-index"
                        className={`font-semibold mx-8 ${
                            spaceWeather.kpIndex >= 4.0
                                ? 'text-red-400 animate-pulse'
                                : 'text-green-400'
                        }`}
                    >
                        🧲 GEOMAGNETIC SCALE: Kp-{spaceWeather.kpIndex.toFixed(2)} (
                        {spaceWeather.geomagneticStormLevel}){bzText}
                        {estSuffix}
                    </span>
                );
            }
            if (spaceWeather.solarFlare) {
                items.push(
                    <span key="solar-flare" className="text-orange-400 font-semibold mx-8">
                        💥 SOLAR FLARE: Class {spaceWeather.solarFlare}
                        {estSuffix}
                    </span>
                );
            }
        }

        if (items.length <= 2) {
            items.push(
                <span key="status" className="text-green-400 mx-8">
                    🟢 SYSTEM NOMINAL. NO MAJOR SEISMIC OR VOLCANIC EVENTS DETECTED IN THE LAST 24
                    HOURS.
                </span>
            );
        }

        const duplicatedItems: ReactNode[] = [];
        for (let i = 0; i < 4; i++) {
            duplicatedItems.push(<React.Fragment key={`copy-${i}`}>{items}</React.Fragment>);
        }

        return duplicatedItems;
    }, [earthquakeData, volcanoData, moonData, issData, spaceWeather]);

    return (
        <div className="absolute bottom-0 left-0 w-full h-8 bg-slate-900/80 backdrop-blur-md border-t border-white/10 z-20 overflow-hidden flex items-center pointer-events-auto">
            <div className="flex animate-marquee whitespace-nowrap">{tickerItems}</div>
        </div>
    );
}
