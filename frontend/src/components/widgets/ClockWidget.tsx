import { useEffect, useMemo, useState } from 'react';
import type { ClockSettings } from '../../types/telemetry';
import { calculateStardate } from '../../utils/stardate';
import {
    AVAILABLE_TIMEZONES,
    getTimezoneShortLabel,
    isValidIanaTimezone
} from '../../utils/timezones';

interface TimezoneClockProps {
    tz: string;
    label: string;
    now: Date;
    use24Hour: boolean;
}

const TimezoneClock = ({ tz, label, now, use24Hour }: TimezoneClockProps) => {
    const formatter = useMemo(
        () =>
            new Intl.DateTimeFormat('en-US', {
                timeZone: tz,
                hour: '2-digit',
                minute: '2-digit',
                hour12: !use24Hour,
                hourCycle: use24Hour ? 'h23' : 'h12'
            }),
        [tz, use24Hour]
    );

    const parts = formatter.formatToParts(now);
    const displayHour = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const minutes = parts.find((p) => p.type === 'minute')?.value ?? '00';
    const ampm = use24Hour
        ? ''
        : (parts.find((p) => p.type === 'dayPeriod')?.value ?? '').toUpperCase();

    return (
        <div className="flex flex-col items-center justify-center p-2 min-w-[5.5rem] transition-all">
            <div className="flex items-baseline space-x-1">
                <span className="font-mono font-bold tracking-wider text-xl">
                    {displayHour}:{minutes}
                </span>
                {ampm && <span className="font-bold text-gray-400 text-[0.62rem]">{ampm}</span>}
            </div>
            <div className="uppercase tracking-[0.16em] text-blue-400 font-bold mt-0.5 text-[0.62rem] max-w-[7rem] truncate">
                {label}
            </div>
        </div>
    );
};

interface ClockWidgetProps {
    settings?: Partial<ClockSettings>;
    now?: Date;
}

export const ClockWidget = ({ settings, now: externalNow }: ClockWidgetProps) => {
    const [fallbackNow, setFallbackNow] = useState<Date>(() => new Date());

    useEffect(() => {
        if (externalNow) return;
        const timer = setInterval(() => setFallbackNow(new Date()), 1000);
        return () => clearInterval(timer);
    }, [externalNow]);

    const now = externalNow ?? fallbackNow;
    const stardate = calculateStardate(now);

    const showStardate = settings?.showStardate ?? true;
    const use24Hour = Boolean(settings?.use24Hour);
    const activeTimezones = settings?.activeTimezones ?? AVAILABLE_TIMEZONES.map((t) => t.tz);
    const customLabels = settings?.customLabels;

    const visibleTimezones = useMemo(
        () =>
            activeTimezones
                .filter((tz) => isValidIanaTimezone(tz))
                .map((tz) => ({
                    tz,
                    label: getTimezoneShortLabel(tz, customLabels)
                })),
        [activeTimezones, customLabels]
    );

    if (!showStardate && visibleTimezones.length === 0) return null;

    return (
        <div className="flex flex-col space-y-3 w-full">
            {showStardate && (
                <div className="flex justify-center">
                    <div className="bg-gray-900/60 backdrop-blur-xl border border-white/10 rounded-full shadow-2xl px-6 py-2">
                        <span className="font-mono tracking-[0.3em] text-purple-400 uppercase text-sm">
                            Stardate <span className="text-white">{stardate}</span>
                        </span>
                    </div>
                </div>
            )}

            {visibleTimezones.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2 w-full max-w-5xl mx-auto">
                    {visibleTimezones.map((tz) => (
                        <div
                            key={tz.tz}
                            title={tz.tz}
                            className="bg-gray-900/40 backdrop-blur-md border border-white/5 rounded-xl hover:bg-gray-900/60 transition-all duration-300 p-1.5"
                        >
                            <TimezoneClock
                                tz={tz.tz}
                                label={tz.label}
                                now={now}
                                use24Hour={use24Hour}
                            />
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
