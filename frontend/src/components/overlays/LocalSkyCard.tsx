import { useEffect, useMemo, useState } from 'react';
import type { HomeLocation, IssPassPrediction } from '../../types/telemetry';
import { computeLocalSkySnapshot } from '../../utils/localSky';

interface LocalSkyCardProps {
    isOpen: boolean;
    homeLocation: HomeLocation | null;
    issPasses: IssPassPrediction[];
    now: Date;
    use24Hour: boolean;
    pickingHome: boolean;
    onClose: () => void;
    onSetHome: (loc: HomeLocation | null) => void;
    onTogglePickOnMap: () => void;
    onLocate: (lat: number, lon: number, zoom?: number) => void;
}

function formatLocalTime(d: Date | null, use24Hour: boolean): string {
    if (!d || !Number.isFinite(d.getTime())) return '—';
    return new Intl.DateTimeFormat('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: !use24Hour,
        hourCycle: use24Hour ? 'h23' : 'h12'
    }).format(d);
}

function formatDaylight(minutes: number | null): string {
    if (minutes == null || minutes <= 0) return '—';
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

function formatCountdown(aosIso: string, losIso: string, nowMs: number): { text: string; live: boolean } {
    const aosMs = Date.parse(aosIso);
    const losMs = Date.parse(losIso);
    if (!Number.isFinite(aosMs)) return { text: '—', live: false };

    if (nowMs >= aosMs && nowMs <= losMs) {
        const remSec = Math.max(0, Math.floor((losMs - nowMs) / 1000));
        const m = Math.floor(remSec / 60);
        const s = remSec % 60;
        return { text: `OVERHEAD • ${m}m ${String(s).padStart(2, '0')}s left`, live: true };
    }

    const diffSec = Math.max(0, Math.floor((aosMs - nowMs) / 1000));
    const hrs = Math.floor(diffSec / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    if (hrs > 0) {
        return {
            text: `in ${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`,
            live: false
        };
    }
    return {
        text: `in ${mins}m ${String(secs).padStart(2, '0')}s`,
        live: false
    };
}

function formatDuration(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

export default function LocalSkyCard({
    isOpen,
    homeLocation,
    issPasses,
    now,
    use24Hour,
    pickingHome,
    onClose,
    onSetHome,
    onTogglePickOnMap,
    onLocate
}: LocalSkyCardProps) {
    const [latInput, setLatInput] = useState(homeLocation ? String(homeLocation.lat.toFixed(4)) : '');
    const [lonInput, setLonInput] = useState(homeLocation ? String(homeLocation.lon.toFixed(4)) : '');
    const [labelInput, setLabelInput] = useState(homeLocation?.label ?? 'Home');
    const [geoError, setGeoError] = useState<string | null>(null);
    const [geoLoading, setGeoLoading] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    useEffect(() => {
        if (homeLocation) {
            setLatInput(homeLocation.lat.toFixed(4));
            setLonInput(homeLocation.lon.toFixed(4));
            setLabelInput(homeLocation.label);
        }
    }, [homeLocation]);

    const sky = useMemo(() => {
        if (!homeLocation) return null;
        return computeLocalSkySnapshot(homeLocation.lat, homeLocation.lon, now);
    }, [homeLocation, now]);

    if (!isOpen) return null;

    const nowMs = now.getTime();
    const upcomingPasses = issPasses.filter((p) => Date.parse(p.losTime) > nowMs);
    const nextPass = upcomingPasses[0] ?? null;

    const handleUseBrowserGeo = () => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            setGeoError('Browser geolocation unavailable. Use "Pick on Map" or enter coordinates.');
            return;
        }
        setGeoError(null);
        setGeoLoading(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setGeoLoading(false);
                const loc: HomeLocation = {
                    lat: Math.round(pos.coords.latitude * 10000) / 10000,
                    lon: Math.round(pos.coords.longitude * 10000) / 10000,
                    label: labelInput.trim() || 'Home'
                };
                onSetHome(loc);
                onLocate(loc.lat, loc.lon, 4.5);
            },
            (err) => {
                setGeoLoading(false);
                setGeoError(err.message || 'Location permission denied.');
            },
            { enableHighAccuracy: false, timeout: 8000 }
        );
    };

    const handleManualSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const lat = Number(latInput);
        const lon = Number(lonInput);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
            setGeoError('Enter valid latitude (-90..90) and longitude (-180..180).');
            return;
        }
        setGeoError(null);
        const loc: HomeLocation = {
            lat: Math.round(lat * 10000) / 10000,
            lon: Math.round(lon * 10000) / 10000,
            label: labelInput.trim() || 'Home'
        };
        onSetHome(loc);
        onLocate(loc.lat, loc.lon, 4.5);
    };

    return (
        <section
            aria-label="Local Sky and ISS Pass Predictor"
            className="fixed top-44 left-5 z-20 w-80 max-w-[calc(100vw-2.5rem)] max-h-[calc(100vh-14.5rem)] overflow-y-auto bg-slate-950/92 backdrop-blur-xl border border-emerald-400/35 rounded-2xl shadow-[0_0_28px_rgba(16,185,129,0.2)] p-4 pointer-events-auto text-gray-200 space-y-3"
        >
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                        <h2 className="text-sm font-mono font-bold tracking-widest uppercase text-emerald-300 truncate">
                            {homeLocation ? homeLocation.label : 'Home Sky Station'}
                        </h2>
                    </div>
                    {homeLocation && (
                        <div className="text-[0.6rem] text-gray-400 font-mono mt-0.5">
                            {Math.abs(homeLocation.lat).toFixed(2)}°{homeLocation.lat >= 0 ? 'N' : 'S'},{' '}
                            {Math.abs(homeLocation.lon).toFixed(2)}°{homeLocation.lon >= 0 ? 'E' : 'W'}
                        </div>
                    )}
                </div>
                <button
                    type="button"
                    aria-label="Close Local Sky card"
                    onClick={onClose}
                    className="text-gray-500 hover:text-white text-sm leading-none p-1 shrink-0"
                >
                    ✕
                </button>
            </div>

            {!homeLocation || !sky ? (
                <div className="space-y-3">
                    <p className="text-xs text-gray-400 leading-relaxed">
                        Pin your home coordinates to compute local sunrise, sunset, golden hour,
                        moonrise, and live overhead ISS pass countdowns.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            onClick={handleUseBrowserGeo}
                            disabled={geoLoading}
                            className="px-2.5 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 text-[0.68rem] font-mono uppercase tracking-wider transition-colors"
                        >
                            {geoLoading ? 'Locating...' : 'Use My GPS'}
                        </button>
                        <button
                            type="button"
                            onClick={onTogglePickOnMap}
                            className={`px-2.5 py-2 rounded-lg border text-[0.68rem] font-mono uppercase tracking-wider transition-colors ${
                                pickingHome
                                    ? 'bg-cyan-500/30 border-cyan-400 text-cyan-100'
                                    : 'bg-slate-900/70 border-white/15 text-gray-200 hover:border-cyan-400/50'
                            }`}
                        >
                            {pickingHome ? 'Click Map...' : 'Pick on Map'}
                        </button>
                    </div>

                    <form onSubmit={handleManualSubmit} className="space-y-2 pt-2 border-t border-white/10">
                        <input
                            type="text"
                            value={labelInput}
                            onChange={(e) => setLabelInput(e.target.value)}
                            placeholder="Label (e.g. Home, NYC)"
                            maxLength={24}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-white/10 text-xs font-mono text-white placeholder-gray-500 focus:outline-none focus:border-emerald-400/60"
                        />
                        <div className="grid grid-cols-2 gap-2">
                            <input
                                type="number"
                                step="any"
                                value={latInput}
                                onChange={(e) => setLatInput(e.target.value)}
                                placeholder="Lat (e.g. 40.71)"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-white/10 text-xs font-mono text-white placeholder-gray-500 focus:outline-none focus:border-emerald-400/60"
                            />
                            <input
                                type="number"
                                step="any"
                                value={lonInput}
                                onChange={(e) => setLonInput(e.target.value)}
                                placeholder="Lon (e.g. -74.00)"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-white/10 text-xs font-mono text-white placeholder-gray-500 focus:outline-none focus:border-emerald-400/60"
                            />
                        </div>
                        <button
                            type="submit"
                            className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-[0.68rem] font-mono uppercase tracking-wider text-emerald-300 transition-colors"
                        >
                            Set Home Pin
                        </button>
                    </form>

                    {geoError && (
                        <p className="text-[0.65rem] text-red-400 font-mono leading-snug">{geoError}</p>
                    )}
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                        <div className="bg-slate-900/75 rounded-lg p-2 border border-white/5">
                            <div className="text-[0.55rem] text-gray-500 uppercase tracking-widest">
                                Sunrise / Sunset
                            </div>
                            <div className="text-amber-300 font-semibold">
                                ↑ {formatLocalTime(sky.sunrise, use24Hour)}
                            </div>
                            <div className="text-orange-300 font-semibold">
                                ↓ {formatLocalTime(sky.sunset, use24Hour)}
                            </div>
                        </div>

                        <div className="bg-slate-900/75 rounded-lg p-2 border border-white/5">
                            <div className="text-[0.55rem] text-gray-500 uppercase tracking-widest">
                                Golden Hour
                            </div>
                            <div className="text-yellow-200 font-semibold">
                                {formatLocalTime(sky.goldenHourEvening, use24Hour)}
                            </div>
                            <div className="text-[0.58rem] text-gray-400">
                                Day {formatDaylight(sky.daylightMinutes)}
                            </div>
                        </div>

                        <div className="bg-slate-900/75 rounded-lg p-2 border border-white/5">
                            <div className="text-[0.55rem] text-gray-500 uppercase tracking-widest">
                                Moonrise / Set
                            </div>
                            <div className="text-slate-200 font-semibold">
                                {sky.moonAlwaysUp
                                    ? 'Always up'
                                    : sky.moonAlwaysDown
                                      ? 'Below horizon'
                                      : `↑ ${formatLocalTime(sky.moonrise, use24Hour)}`}
                            </div>
                            {!sky.moonAlwaysUp && !sky.moonAlwaysDown && (
                                <div className="text-slate-400 text-[0.65rem]">
                                    ↓ {formatLocalTime(sky.moonset, use24Hour)}
                                </div>
                            )}
                        </div>

                        <div className="bg-slate-900/75 rounded-lg p-2 border border-white/5">
                            <div className="text-[0.55rem] text-gray-500 uppercase tracking-widest">
                                Current Sky
                            </div>
                            <div className="text-white font-semibold">
                                ☀ {sky.sunAltitudeDeg > 0 ? '+' : ''}
                                {sky.sunAltitudeDeg}° {sky.sunCompass}
                            </div>
                            <div className="text-[0.6rem] text-gray-400">
                                ☾ {sky.moonAltitudeDeg > 0 ? '+' : ''}
                                {sky.moonAltitudeDeg}° ({Math.round(sky.moonIllumination * 100)}%)
                            </div>
                        </div>
                    </div>

                    <div className="bg-slate-900/80 rounded-xl p-2.5 border border-cyan-500/20 space-y-2">
                        <div className="flex items-center justify-between">
                            <span className="text-[0.6rem] font-mono uppercase tracking-widest text-cyan-300 font-bold">
                                🛰 Next ISS Overhead Pass
                            </span>
                            {nextPass && (
                                <span
                                    className={`text-[0.54rem] font-mono uppercase px-1.5 py-0.5 rounded border ${
                                        nextPass.isVisible
                                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                            : 'bg-slate-800 border-white/10 text-gray-400'
                                    }`}
                                >
                                    {nextPass.isVisible ? 'Visible' : 'Day / Shadow'}
                                </span>
                            )}
                        </div>

                        {nextPass ? (
                            (() => {
                                const cd = formatCountdown(nextPass.aosTime, nextPass.losTime, nowMs);
                                return (
                                    <div className="space-y-1.5">
                                        <div
                                            className={`text-sm font-mono font-bold ${
                                                cd.live ? 'text-emerald-300 animate-pulse' : 'text-white'
                                            }`}
                                        >
                                            {cd.text}
                                        </div>
                                        <div className="flex items-center justify-between text-[0.62rem] font-mono text-gray-300">
                                            <span>
                                                {formatLocalTime(new Date(nextPass.aosTime), use24Hour)} •{' '}
                                                {nextPass.maxElevationDeg.toFixed(0)}° max
                                            </span>
                                            <span>
                                                {nextPass.aosCompass} → {nextPass.losCompass} (
                                                {formatDuration(nextPass.durationSec)})
                                            </span>
                                        </div>
                                        {upcomingPasses.length > 1 && (
                                            <div className="pt-1.5 border-t border-white/5 space-y-0.5">
                                                {upcomingPasses.slice(1, 3).map((p) => (
                                                    <div
                                                        key={p.aosTime}
                                                        className="flex items-center justify-between text-[0.58rem] font-mono text-gray-400"
                                                    >
                                                        <span>
                                                            {formatLocalTime(new Date(p.aosTime), use24Hour)}
                                                            {p.isVisible ? ' ★' : ''}
                                                        </span>
                                                        <span>
                                                            {p.maxElevationDeg.toFixed(0)}° • {p.aosCompass}→
                                                            {p.losCompass}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })()
                        ) : (
                            <div className="text-[0.65rem] font-mono text-gray-500">
                                Computing 24h SGP4 passes (≥10° elevation)...
                            </div>
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[0.6rem] font-mono uppercase">
                        <button
                            type="button"
                            onClick={() => onLocate(homeLocation.lat, homeLocation.lon, 4.5)}
                            className="text-emerald-400 hover:text-emerald-200 transition-colors"
                        >
                            Fly Home
                        </button>
                        <div className="flex items-center gap-3">
                            <button
                                type="button"
                                onClick={onTogglePickOnMap}
                                className="text-cyan-400 hover:text-cyan-200 transition-colors"
                            >
                                {pickingHome ? 'Picking...' : 'Move Pin'}
                            </button>
                            <button
                                type="button"
                                onClick={() => onSetHome(null)}
                                className="text-gray-500 hover:text-red-400 transition-colors"
                            >
                                Clear
                            </button>
                        </div>
                    </div>
                </>
            )}
        </section>
    );
}
