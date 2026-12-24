import type { FeatureCollection } from 'geojson';
import { useMemo, useState } from 'react';
import type { SpaceWeatherState } from '../../types/telemetry';
import { extractSevereAlerts, type SevereAlert } from '../../utils/alerts';

interface SevereAlertBannerProps {
    earthquakeData: FeatureCollection | null;
    spaceWeather: SpaceWeatherState | null;
    onLocate: (lat: number, lon: number, zoom?: number) => void;
    onOpenSpaceWeather: () => void;
}

export default function SevereAlertBanner({
    earthquakeData,
    spaceWeather,
    onLocate,
    onOpenSpaceWeather
}: SevereAlertBannerProps) {
    const [dismissedIds, setDismissedIds] = useState<string[]>([]);

    const visibleAlerts = useMemo<SevereAlert[]>(() => {
        const all = extractSevereAlerts(earthquakeData, spaceWeather);
        if (dismissedIds.length === 0) return all;
        const hidden = new Set(dismissedIds);
        return all.filter((a) => !hidden.has(a.id));
    }, [earthquakeData, spaceWeather, dismissedIds]);

    if (visibleAlerts.length === 0) return null;

    const topAlert = visibleAlerts[0];
    const isCritical = topAlert.severity === 'critical';

    const handleAction = () => {
        if (topAlert.coordinates) {
            const [lon, lat] = topAlert.coordinates;
            onLocate(lat, lon, 5);
        } else {
            onOpenSpaceWeather();
        }
    };

    const handleDismiss = () => {
        setDismissedIds((prev) => [...prev, topAlert.id]);
    };

    return (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100vw-2rem)] pointer-events-auto">
            <div
                role="alert"
                className={`flex items-center gap-3 px-4 py-2 rounded-xl backdrop-blur-xl border shadow-2xl ${
                    isCritical
                        ? 'bg-red-950/90 border-red-400/60 shadow-[0_0_24px_rgba(239,68,68,0.35)] text-red-100'
                        : 'bg-amber-950/90 border-amber-400/50 shadow-[0_0_20px_rgba(245,158,11,0.25)] text-amber-100'
                }`}
            >
                <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 animate-ping ${
                        isCritical ? 'bg-red-400' : 'bg-amber-400'
                    }`}
                />
                <button
                    type="button"
                    onClick={handleAction}
                    className="flex items-center gap-2 text-left min-w-0 group"
                >
                    <span className="text-xs font-mono font-bold tracking-wider uppercase whitespace-nowrap">
                        {topAlert.title}
                    </span>
                    <span className="text-xs text-white/85 truncate max-w-[16rem] sm:max-w-xs group-hover:underline">
                        {topAlert.detail}
                    </span>
                    {visibleAlerts.length > 1 && (
                        <span className="text-[0.6rem] font-mono px-1.5 py-0.5 rounded bg-black/30 text-white/75 shrink-0">
                            +{visibleAlerts.length - 1}
                        </span>
                    )}
                </button>
                <button
                    type="button"
                    aria-label="Dismiss severe alert"
                    onClick={handleDismiss}
                    className="text-white/60 hover:text-white text-xs leading-none p-1 shrink-0"
                >
                    ✕
                </button>
            </div>
        </div>
    );
}
