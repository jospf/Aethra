import { useEffect } from 'react';
import type { SatelliteCategory, SelectedMapEntity, ShipCategory } from '../../types/telemetry';

interface EntityDetailCardProps {
    entity: SelectedMapEntity | null;
    onClose: () => void;
    onLocate: (lat: number, lon: number, zoom?: number) => void;
}

const SHIP_BADGE_CLASSES: Record<ShipCategory, string> = {
    cargo: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300',
    tanker: 'bg-red-500/20 border-red-400/50 text-red-300',
    passenger: 'bg-sky-500/20 border-sky-400/50 text-sky-300',
    special: 'bg-amber-500/20 border-amber-400/50 text-amber-300',
    other: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
};

const SAT_META: Record<
    SatelliteCategory,
    { label: string; border: string; glow: string; title: string; badge: string }
> = {
    station: {
        label: 'Space Station',
        border: 'border-orange-400/35',
        glow: 'shadow-[0_0_24px_rgba(251,146,60,0.2)]',
        title: 'text-orange-300',
        badge: 'bg-orange-500/20 border-orange-400/50 text-orange-200'
    },
    telescope: {
        label: 'Space Telescope',
        border: 'border-violet-400/35',
        glow: 'shadow-[0_0_24px_rgba(167,139,250,0.22)]',
        title: 'text-violet-300',
        badge: 'bg-violet-500/20 border-violet-400/50 text-violet-200'
    },
    gps: {
        label: 'GPS MEO',
        border: 'border-yellow-400/35',
        glow: 'shadow-[0_0_24px_rgba(250,204,21,0.2)]',
        title: 'text-yellow-300',
        badge: 'bg-yellow-500/20 border-yellow-400/50 text-yellow-200'
    },
    iridium: {
        label: 'Iridium LEO',
        border: 'border-pink-400/35',
        glow: 'shadow-[0_0_24px_rgba(236,72,153,0.2)]',
        title: 'text-pink-300',
        badge: 'bg-pink-500/20 border-pink-400/50 text-pink-200'
    },
    starlink: {
        label: 'Starlink LEO',
        border: 'border-sky-400/35',
        glow: 'shadow-[0_0_24px_rgba(56,189,248,0.2)]',
        title: 'text-sky-300',
        badge: 'bg-sky-500/20 border-sky-400/50 text-sky-200'
    }
};

function formatCoords(lon: number, lat: number): string {
    const latDir = lat >= 0 ? 'N' : 'S';
    const lonDir = lon >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lon).toFixed(2)}°${lonDir}`;
}

function formatRelativeAge(epochMs: number): string {
    if (!Number.isFinite(epochMs) || epochMs <= 0) return '—';
    const diffSec = Math.max(0, Math.floor((Date.now() - epochMs) / 1000));
    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 48) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    return `${diffDay}d ago`;
}

function formatUtcTime(epochMs: number): string {
    if (!Number.isFinite(epochMs) || epochMs <= 0) return '';
    return `${new Date(epochMs).toISOString().slice(5, 16).replace('T', ' ')} UTC`;
}

function depthCategory(depthKm: number | null): string {
    if (depthKm === null) return '';
    if (depthKm < 70) return 'Shallow';
    if (depthKm < 300) return 'Intermediate';
    return 'Deep';
}

export default function EntityDetailCard({ entity, onClose, onLocate }: EntityDetailCardProps) {
    useEffect(() => {
        if (!entity) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [entity, onClose]);

    if (!entity) return null;

    const [lon, lat] = entity.coordinates;
    const renderFooter = (extraLink?: { href: string; label: string }) => (
        <div className="flex items-center justify-between gap-2 text-[0.6rem] font-mono text-gray-500 mt-3 pt-2 border-t border-white/10">
            <span className="truncate">{formatCoords(lon, lat)}</span>
            <div className="flex items-center gap-2 shrink-0">
                <button
                    type="button"
                    onClick={() => onLocate(lat, lon, entity.kind === 'cable' ? 3 : 4)}
                    className="uppercase text-cyan-400 hover:text-cyan-200 transition-colors"
                >
                    Center
                </button>
                {extraLink && (
                    <a
                        href={extraLink.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="uppercase text-emerald-400 hover:text-emerald-200 transition-colors"
                    >
                        {extraLink.label} ↗
                    </a>
                )}
            </div>
        </div>
    );

    if (entity.kind === 'flight') {
        const p = entity.properties;
        const title = p.callsign || p.icao24.toUpperCase();
        const altFt = p.altitude_ft != null ? `${p.altitude_ft.toLocaleString()} ft` : '—';
        const altM = p.altitude != null ? `${Math.round(p.altitude).toLocaleString()} m` : '';
        const speedKts = p.speed_kts != null ? `${p.speed_kts} kt` : '—';
        const speedKmh = p.velocity != null ? `${Math.round(p.velocity * 3.6)} km/h` : '';
        const vrateFpm =
            p.vertical_rate != null ? `${Math.round(p.vertical_rate * 196.85)} ft/min` : '—';

        return (
            <div className="absolute bottom-28 left-5 z-20 w-80 max-w-[calc(100vw-2.5rem)] bg-slate-950/90 backdrop-blur-xl border border-sky-400/30 rounded-xl shadow-[0_0_24px_rgba(56,189,248,0.2)] p-4 pointer-events-auto text-gray-200">
                <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="text-base font-mono font-bold text-sky-300 tracking-wider">
                                {title}
                            </span>
                            <span className="text-[0.6rem] uppercase tracking-wider px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200">
                                Flight
                            </span>
                        </div>
                        <div className="text-[0.65rem] text-gray-400 font-mono uppercase mt-0.5">
                            ICAO {p.icao24.toUpperCase()}
                            {p.aircraft_type ? ` • ${p.aircraft_type}` : ''}
                            {p.registration ? ` • ${p.registration}` : ''}
                            {!p.aircraft_type && p.country ? ` • ${p.country}` : ''}
                        </div>
                    </div>
                    <button
                        type="button"
                        aria-label="Close flight details"
                        onClick={onClose}
                        className="text-gray-500 hover:text-white text-sm leading-none p-1"
                    >
                        ✕
                    </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Altitude
                        </div>
                        <div className="text-white font-semibold">{altFt}</div>
                        {altM && <div className="text-[0.6rem] text-gray-400">{altM}</div>}
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Speed
                        </div>
                        <div className="text-white font-semibold">{speedKts}</div>
                        {speedKmh && <div className="text-[0.6rem] text-gray-400">{speedKmh}</div>}
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Heading
                        </div>
                        <div className="text-white font-semibold">{Math.round(p.heading)}°</div>
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Vert. Rate
                        </div>
                        <div className="text-white font-semibold">{vrateFpm}</div>
                    </div>
                </div>

                <div className="flex items-center justify-between text-[0.6rem] font-mono text-gray-500 mt-3 pt-2 border-t border-white/10">
                    <span>{formatCoords(lon, lat)}</span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => onLocate(lat, lon, 5)}
                            className="uppercase text-cyan-400 hover:text-cyan-200 transition-colors"
                        >
                            Center
                        </button>
                        <span className="uppercase">{p.source}</span>
                    </div>
                </div>
            </div>
        );
    }

    if (entity.kind === 'ship') {
        const s = entity.properties;
        const badgeClass = SHIP_BADGE_CLASSES[s.category] ?? SHIP_BADGE_CLASSES.other;
        const isVos = s.source === 'noaa_vos' || s.mmsi == null;

        return (
            <div className="absolute bottom-28 left-5 z-20 w-80 max-w-[calc(100vw-2.5rem)] bg-slate-950/90 backdrop-blur-xl border border-cyan-400/30 rounded-xl shadow-[0_0_24px_rgba(6,182,212,0.2)] p-4 pointer-events-auto text-gray-200">
                <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <span className="text-base font-mono font-bold text-cyan-300 tracking-wide truncate">
                                {s.name}
                            </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                            <span
                                className={`text-[0.58rem] uppercase tracking-wider px-1.5 py-0.5 rounded border ${badgeClass}`}
                            >
                                {s.type_label}
                            </span>
                            <span className="text-[0.62rem] text-gray-400 font-mono">
                                {isVos
                                    ? `WMO VOS${s.report_hour_utc ? ` • ${s.report_hour_utc}` : ''}`
                                    : `MMSI ${s.mmsi}`}
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        aria-label="Close vessel details"
                        onClick={onClose}
                        className="text-gray-500 hover:text-white text-sm leading-none p-1 shrink-0"
                    >
                        ✕
                    </button>
                </div>

                {isVos ? (
                    <div className="grid grid-cols-1 gap-2.5 text-xs font-mono">
                        <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                            <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                                Region
                            </div>
                            <div className="text-white font-semibold truncate">
                                {s.destination || 'Open Ocean'}
                            </div>
                        </div>
                        <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                            <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                                Marine Weather
                            </div>
                            <div className="text-white font-semibold leading-snug">
                                {s.weather_summary || 'Standard position report'}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                        <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                            <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                                Speed
                            </div>
                            <div className="text-white font-semibold">
                                {s.speed != null ? `${s.speed.toFixed(1)} kt` : '—'}
                            </div>
                        </div>
                        <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                            <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                                Heading
                            </div>
                            <div className="text-white font-semibold">{Math.round(s.heading)}°</div>
                        </div>
                        <div className="col-span-2 bg-slate-900/70 rounded-lg p-2 border border-white/5">
                            <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                                Destination
                            </div>
                            <div className="text-white font-semibold truncate">
                                {s.destination || 'Unknown'}
                                {s.callsign ? ` • ${s.callsign}` : ''}
                            </div>
                        </div>
                    </div>
                )}

                <div className="flex items-center justify-between text-[0.6rem] font-mono text-gray-500 mt-3 pt-2 border-t border-white/10">
                    <span>{formatCoords(lon, lat)}</span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => onLocate(lat, lon, 5)}
                            className="uppercase text-cyan-400 hover:text-cyan-200 transition-colors"
                        >
                            Center
                        </button>
                        <span className="uppercase">{s.source}</span>
                    </div>
                </div>
            </div>
        );
    }

    if (entity.kind === 'satellite') {
        const sat = entity.properties;
        const meta = SAT_META[sat.category] ?? SAT_META.station;
        const altMi = Math.round(sat.altitude_km * 0.621371);
        const velKmh = sat.velocity_kms != null ? Math.round(sat.velocity_kms * 3600) : null;

        return (
            <div
                className={`absolute bottom-28 left-5 z-20 w-80 max-w-[calc(100vw-2.5rem)] bg-slate-950/90 backdrop-blur-xl border ${meta.border} rounded-xl ${meta.glow} p-4 pointer-events-auto text-gray-200`}
            >
                <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <span
                                className={`text-base font-mono font-bold tracking-wide truncate ${meta.title}`}
                            >
                                {sat.name}
                            </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                            <span
                                className={`text-[0.58rem] uppercase tracking-wider px-1.5 py-0.5 rounded border ${meta.badge}`}
                            >
                                {meta.label}
                            </span>
                            <span className="text-[0.62rem] text-gray-400 font-mono">
                                NORAD #{sat.id}
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        aria-label="Close satellite details"
                        onClick={onClose}
                        className="text-gray-500 hover:text-white text-sm leading-none p-1 shrink-0"
                    >
                        ✕
                    </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Altitude
                        </div>
                        <div className="text-white font-semibold">
                            {Math.round(sat.altitude_km).toLocaleString()} km
                        </div>
                        <div className="text-[0.6rem] text-gray-400">
                            {altMi.toLocaleString()} mi
                        </div>
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Velocity
                        </div>
                        <div className="text-white font-semibold">
                            {sat.velocity_kms != null ? `${sat.velocity_kms.toFixed(2)} km/s` : '—'}
                        </div>
                        {velKmh != null && (
                            <div className="text-[0.6rem] text-gray-400">
                                {velKmh.toLocaleString()} km/h
                            </div>
                        )}
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Orbit
                        </div>
                        <div className="text-white font-semibold">
                            {sat.inclination_deg != null ? `${sat.inclination_deg.toFixed(1)}° inc` : '—'}
                        </div>
                        {sat.period_min != null && (
                            <div className="text-[0.6rem] text-gray-400">
                                {sat.period_min.toFixed(1)} min
                            </div>
                        )}
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Footprint
                        </div>
                        <div className="text-white font-semibold">
                            {Math.round(sat.footprint_radius_km).toLocaleString()} km
                        </div>
                        <div className="text-[0.6rem] text-gray-400">
                            {sat.altitude_km > 2000 ? 'MEO hemisphere' : 'Horizon radius'}
                        </div>
                    </div>
                </div>

                {renderFooter()}
            </div>
        );
    }

    if (entity.kind === 'earthquake') {
        const eq = entity.properties;
        const depthLabel = depthCategory(eq.depth_km);
        const isMajor = eq.mag >= 6;
        const badgeColor = isMajor
            ? 'bg-red-500/25 border-red-400/60 text-red-200'
            : eq.mag >= 4.5
              ? 'bg-orange-500/25 border-orange-400/60 text-orange-200'
              : 'bg-amber-500/20 border-amber-400/50 text-amber-200';

        return (
            <div className="absolute bottom-28 left-5 z-20 w-80 max-w-[calc(100vw-2.5rem)] bg-slate-950/90 backdrop-blur-xl border border-orange-400/35 rounded-xl shadow-[0_0_24px_rgba(249,115,22,0.2)] p-4 pointer-events-auto text-gray-200">
                <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                                className={`text-xs font-mono font-bold px-2 py-0.5 rounded border ${badgeColor}`}
                            >
                                M {eq.mag.toFixed(1)}
                            </span>
                            {eq.tsunami === 1 && (
                                <span className="text-[0.58rem] uppercase tracking-wider px-1.5 py-0.5 rounded bg-red-600/40 border border-red-400/70 text-red-100 font-bold">
                                    TSUNAMI
                                </span>
                            )}
                        </div>
                        <div className="text-sm font-semibold text-white leading-snug mt-1.5">
                            {eq.place}
                        </div>
                    </div>
                    <button
                        type="button"
                        aria-label="Close earthquake details"
                        onClick={onClose}
                        className="text-gray-500 hover:text-white text-sm leading-none p-1 shrink-0"
                    >
                        ✕
                    </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Magnitude
                        </div>
                        <div className="text-white font-semibold">{eq.mag.toFixed(2)}</div>
                        <div className="text-[0.6rem] text-gray-400 uppercase">
                            {eq.magType || 'seismic'}
                        </div>
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Depth
                        </div>
                        <div className="text-white font-semibold">
                            {eq.depth_km != null ? `${eq.depth_km.toFixed(1)} km` : '—'}
                        </div>
                        {depthLabel && (
                            <div className="text-[0.6rem] text-gray-400">{depthLabel}</div>
                        )}
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Occurred
                        </div>
                        <div className="text-white font-semibold">{formatRelativeAge(eq.time)}</div>
                        <div className="text-[0.58rem] text-gray-400">{formatUtcTime(eq.time)}</div>
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Reports
                        </div>
                        <div className="text-white font-semibold">
                            {eq.felt != null ? `${eq.felt.toLocaleString()} felt` : '—'}
                        </div>
                        <div className="text-[0.6rem] text-gray-400 capitalize">
                            {eq.status || 'automatic'}
                        </div>
                    </div>
                </div>

                {renderFooter(eq.url ? { href: eq.url, label: 'USGS' } : undefined)}
            </div>
        );
    }

    if (entity.kind === 'volcano') {
        const v = entity.properties;
        const alertClass =
            v.alert_level === 'high'
                ? 'bg-red-500/25 border-red-400/60 text-red-200'
                : v.alert_level === 'medium'
                  ? 'bg-orange-500/25 border-orange-400/60 text-orange-200'
                  : 'bg-gray-500/20 border-gray-400/40 text-gray-300';
        const elevFt = v.elevation != null ? Math.round(v.elevation * 3.28084) : null;

        return (
            <div className="absolute bottom-28 left-5 z-20 w-80 max-w-[calc(100vw-2.5rem)] bg-slate-950/90 backdrop-blur-xl border border-red-400/35 rounded-xl shadow-[0_0_24px_rgba(239,68,68,0.2)] p-4 pointer-events-auto text-gray-200">
                <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-base font-mono font-bold text-red-300 tracking-wide">
                                {v.name}
                            </span>
                            <span
                                className={`text-[0.58rem] uppercase tracking-wider px-1.5 py-0.5 rounded border ${alertClass}`}
                            >
                                {v.status}
                            </span>
                        </div>
                        <div className="text-[0.65rem] text-gray-400 mt-0.5">
                            {[v.region, v.country].filter(Boolean).join(', ') || 'Global Monitor'}
                        </div>
                    </div>
                    <button
                        type="button"
                        aria-label="Close volcano details"
                        onClick={onClose}
                        className="text-gray-500 hover:text-white text-sm leading-none p-1 shrink-0"
                    >
                        ✕
                    </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Status
                        </div>
                        <div className="text-white font-semibold capitalize">{v.status}</div>
                        <div className="text-[0.6rem] text-gray-400 uppercase">
                            {v.alert_level} alert
                        </div>
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Type
                        </div>
                        <div className="text-white font-semibold truncate">{v.type}</div>
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Elevation
                        </div>
                        <div className="text-white font-semibold">
                            {v.elevation != null ? `${v.elevation.toLocaleString()} m` : '—'}
                        </div>
                        {elevFt != null && (
                            <div className="text-[0.6rem] text-gray-400">
                                {elevFt.toLocaleString()} ft
                            </div>
                        )}
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Source
                        </div>
                        <div className="text-white font-semibold text-[0.68rem] leading-tight">
                            Smithsonian GVP
                        </div>
                    </div>
                </div>

                {renderFooter()}
            </div>
        );
    }

    if (entity.kind === 'wildfire') {
        const wf = entity.properties;
        const obsMs = wf.date ? Date.parse(wf.date) : NaN;
        const areaText =
            wf.magnitude_value != null
                ? `${Math.round(wf.magnitude_value).toLocaleString()} ${wf.magnitude_unit || 'acres'}`
                : 'Active hotspot';

        return (
            <div className="absolute bottom-28 left-5 z-20 w-80 max-w-[calc(100vw-2.5rem)] bg-slate-950/90 backdrop-blur-xl border border-orange-500/40 rounded-xl shadow-[0_0_24px_rgba(234,88,12,0.25)] p-4 pointer-events-auto text-gray-200">
                <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="min-w-0">
                        <div className="text-sm font-mono font-bold text-orange-300 leading-snug">
                            {wf.title}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                            <span className="text-[0.58rem] uppercase tracking-wider px-1.5 py-0.5 rounded border bg-orange-500/20 border-orange-400/50 text-orange-200">
                                Active Wildfire
                            </span>
                            {wf.source_id && (
                                <span className="text-[0.6rem] text-gray-400 font-mono uppercase">
                                    {wf.source_id}
                                </span>
                            )}
                        </div>
                    </div>
                    <button
                        type="button"
                        aria-label="Close wildfire details"
                        onClick={onClose}
                        className="text-gray-500 hover:text-white text-sm leading-none p-1 shrink-0"
                    >
                        ✕
                    </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Burned Area
                        </div>
                        <div className="text-white font-semibold truncate">{areaText}</div>
                    </div>
                    <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                            Reported
                        </div>
                        <div className="text-white font-semibold">
                            {Number.isFinite(obsMs) ? formatRelativeAge(obsMs) : '—'}
                        </div>
                        {Number.isFinite(obsMs) && (
                            <div className="text-[0.58rem] text-gray-400">
                                {formatUtcTime(obsMs)}
                            </div>
                        )}
                    </div>
                </div>

                {renderFooter(wf.source_url ? { href: wf.source_url, label: 'Incident' } : undefined)}
            </div>
        );
    }

    const c = entity.properties;
    const shownLandings = c.landing_points.slice(0, 4);
    const extraLandings = Math.max(0, c.landing_points.length - shownLandings.length);

    return (
        <div className="absolute bottom-28 left-5 z-20 w-80 max-w-[calc(100vw-2.5rem)] bg-slate-950/90 backdrop-blur-xl border border-emerald-400/35 rounded-xl shadow-[0_0_24px_rgba(16,185,129,0.2)] p-4 pointer-events-auto text-gray-200">
            <div className="flex items-start justify-between gap-2 mb-3">
                <div className="min-w-0">
                    <div className="text-sm font-mono font-bold text-emerald-300 leading-snug">
                        {c.name}
                    </div>
                    <span className="inline-block mt-1 text-[0.58rem] uppercase tracking-wider px-1.5 py-0.5 rounded border bg-emerald-500/20 border-emerald-400/40 text-emerald-200">
                        Submarine Fiber
                    </span>
                </div>
                <button
                    type="button"
                    aria-label="Close cable details"
                    onClick={onClose}
                    className="text-gray-500 hover:text-white text-sm leading-none p-1 shrink-0"
                >
                    ✕
                </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                    <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                        Length
                    </div>
                    <div className="text-white font-semibold">{c.length || '—'}</div>
                </div>
                <div className="bg-slate-900/70 rounded-lg p-2 border border-white/5">
                    <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                        Ready for Service
                    </div>
                    <div className="text-white font-semibold">{c.rfs || '—'}</div>
                </div>
                <div className="col-span-2 bg-slate-900/70 rounded-lg p-2 border border-white/5">
                    <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest">
                        Owners
                    </div>
                    <div className="text-white font-semibold text-[0.7rem] leading-snug line-clamp-2">
                        {c.owners || 'Unknown'}
                    </div>
                </div>
                {shownLandings.length > 0 && (
                    <div className="col-span-2 bg-slate-900/70 rounded-lg p-2 border border-white/5">
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest mb-1">
                            Landing Stations
                        </div>
                        <ul className="space-y-0.5 text-[0.65rem] text-gray-200 font-sans">
                            {shownLandings.map((pt) => (
                                <li key={pt} className="truncate">
                                    • {pt}
                                </li>
                            ))}
                        </ul>
                        {extraLandings > 0 && (
                            <div className="text-[0.6rem] text-emerald-400 mt-1">
                                +{extraLandings} more landing {extraLandings === 1 ? 'station' : 'stations'}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {renderFooter(c.url ? { href: c.url, label: 'Info' } : undefined)}
        </div>
    );
}
