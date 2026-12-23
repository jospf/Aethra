import { useEffect } from 'react';
import type { SelectedTrafficEntity, ShipCategory } from '../../types/telemetry';

interface TrafficDetailCardProps {
    entity: SelectedTrafficEntity | null;
    onClose: () => void;
}

const SHIP_BADGE_CLASSES: Record<ShipCategory, string> = {
    cargo: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300',
    tanker: 'bg-red-500/20 border-red-400/50 text-red-300',
    passenger: 'bg-sky-500/20 border-sky-400/50 text-sky-300',
    special: 'bg-amber-500/20 border-amber-400/50 text-amber-300',
    other: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
};

function formatCoords(lon: number, lat: number): string {
    const latDir = lat >= 0 ? 'N' : 'S';
    const lonDir = lon >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lon).toFixed(2)}°${lonDir}`;
}

export default function TrafficDetailCard({ entity, onClose }: TrafficDetailCardProps) {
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
            <div className="absolute bottom-28 left-5 z-20 w-72 bg-slate-950/90 backdrop-blur-xl border border-sky-400/30 rounded-xl shadow-[0_0_24px_rgba(56,189,248,0.2)] p-4 pointer-events-auto text-gray-200">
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
                    <span className="uppercase">{p.source}</span>
                </div>
            </div>
        );
    }

    const s = entity.properties;
    const badgeClass = SHIP_BADGE_CLASSES[s.category] ?? SHIP_BADGE_CLASSES.other;
    const isVos = s.source === 'noaa_vos' || s.mmsi == null;

    return (
        <div className="absolute bottom-28 left-5 z-20 w-72 bg-slate-950/90 backdrop-blur-xl border border-cyan-400/30 rounded-xl shadow-[0_0_24px_rgba(6,182,212,0.2)] p-4 pointer-events-auto text-gray-200">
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
                <span className="uppercase">{s.source}</span>
            </div>
        </div>
    );
}
