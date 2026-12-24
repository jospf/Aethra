import { useEffect, useState } from 'react';
import type { KpHistoryPoint, SpaceWeatherState, XrayHistoryPoint } from '../../types/telemetry';

interface SpaceWeatherPanelProps {
    isOpen: boolean;
    spaceWeather: SpaceWeatherState;
    onClose: () => void;
}

type SolarChannel = '193' | '304';

function kpBarColor(kp: number): string {
    if (kp >= 7) return '#ef4444';
    if (kp >= 6) return '#f97316';
    if (kp >= 5) return '#fb923c';
    if (kp >= 4) return '#facc15';
    return '#34d399';
}

function formatHourUtc(timeTag: string): string {
    const match = timeTag.match(/T(\d{2})/);
    if (match?.[1]) return `${match[1]}Z`;
    const spaceMatch = timeTag.match(/\s(\d{2}):/);
    return spaceMatch?.[1] ? `${spaceMatch[1]}Z` : '';
}

function formatFluxSci(flux: number | null): string {
    if (flux == null || !Number.isFinite(flux) || flux <= 0) return '—';
    return `${flux.toExponential(1)} W/m²`;
}

function KpBarChart({ history }: { history: KpHistoryPoint[] }) {
    if (history.length === 0) {
        return (
            <div className="h-20 flex items-center justify-center text-[0.65rem] font-mono text-gray-500">
                24h Kp history awaiting NOAA feed...
            </div>
        );
    }

    const width = 280;
    const height = 74;
    const padBottom = 16;
    const padTop = 10;
    const plotH = height - padBottom - padTop;
    const slotW = width / history.length;
    const barW = Math.max(10, slotW - 8);
    const stormY = padTop + plotH * (1 - 5 / 9);

    return (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-20 overflow-visible">
            <line
                x1={0}
                y1={stormY}
                x2={width}
                y2={stormY}
                stroke="rgba(251,146,60,0.45)"
                strokeDasharray="3 3"
                strokeWidth={1}
            />
            <text
                x={width - 2}
                y={stormY - 2}
                textAnchor="end"
                fill="rgba(251,146,60,0.75)"
                fontSize={8}
                fontFamily="monospace"
            >
                G1 (Kp5)
            </text>
            {history.map((pt, idx) => {
                const clamped = Math.max(0.2, Math.min(9, pt.kp));
                const barH = (clamped / 9) * plotH;
                const x = idx * slotW + (slotW - barW) / 2;
                const y = padTop + (plotH - barH);
                const color = kpBarColor(pt.kp);
                return (
                    <g key={`${pt.time_tag}-${idx}`}>
                        <rect x={x} y={y} width={barW} height={barH} rx={2.5} fill={color} opacity={0.9} />
                        {idx === history.length - 1 && (
                            <text
                                x={x + barW / 2}
                                y={Math.max(8, y - 3)}
                                textAnchor="middle"
                                fill="#ffffff"
                                fontSize={8.5}
                                fontWeight="bold"
                                fontFamily="monospace"
                            >
                                {pt.kp.toFixed(1)}
                            </text>
                        )}
                        <text
                            x={x + barW / 2}
                            y={height - 3}
                            textAnchor="middle"
                            fill="#64748b"
                            fontSize={7.5}
                            fontFamily="monospace"
                        >
                            {formatHourUtc(pt.time_tag)}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

function XraySparkline({ history }: { history: XrayHistoryPoint[] }) {
    if (history.length < 2) {
        return (
            <div className="h-20 flex items-center justify-center text-[0.65rem] font-mono text-gray-500">
                6h GOES X-ray flux awaiting feed...
            </div>
        );
    }

    const width = 280;
    const height = 74;
    const padLeft = 18;
    const padRight = 6;
    const padTop = 6;
    const padBottom = 10;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    // Log10 range: 1e-8 (A) to 1e-3 (X10)
    const minLog = -8;
    const maxLog = -3;
    const yForLog = (lv: number) => {
        const t = Math.max(0, Math.min(1, (lv - minLog) / (maxLog - minLog)));
        return padTop + plotH * (1 - t);
    };

    const points = history.map((pt, idx) => {
        const x = padLeft + (idx / (history.length - 1)) * plotW;
        const lv = Math.log10(Math.max(1e-8, pt.flux));
        return `${x.toFixed(1)},${yForLog(lv).toFixed(1)}`;
    });

    const areaPoints = [
        `${padLeft},${(padTop + plotH).toFixed(1)}`,
        ...points,
        `${(padLeft + plotW).toFixed(1)},${(padTop + plotH).toFixed(1)}`
    ].join(' ');

    const guides: Array<{ label: string; logVal: number; color: string }> = [
        { label: 'X', logVal: -4, color: 'rgba(239,68,68,0.45)' },
        { label: 'M', logVal: -5, color: 'rgba(249,115,22,0.4)' },
        { label: 'C', logVal: -6, color: 'rgba(250,204,21,0.35)' }
    ];

    return (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-20">
            <defs>
                <linearGradient id="xrayAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fb923c" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#fb923c" stopOpacity="0.02" />
                </linearGradient>
            </defs>
            {guides.map((g) => {
                const gy = yForLog(g.logVal);
                return (
                    <g key={g.label}>
                        <line
                            x1={padLeft}
                            y1={gy}
                            x2={width - padRight}
                            y2={gy}
                            stroke={g.color}
                            strokeDasharray="2 3"
                            strokeWidth={1}
                        />
                        <text
                            x={2}
                            y={gy + 3}
                            fill={g.color}
                            fontSize={8}
                            fontWeight="bold"
                            fontFamily="monospace"
                        >
                            {g.label}
                        </text>
                    </g>
                );
            })}
            <polygon points={areaPoints} fill="url(#xrayAreaGrad)" />
            <polyline
                points={points.join(' ')}
                fill="none"
                stroke="#fb923c"
                strokeWidth={1.8}
                strokeLinejoin="round"
                strokeLinecap="round"
            />
        </svg>
    );
}

export default function SpaceWeatherPanel({
    isOpen,
    spaceWeather,
    onClose
}: SpaceWeatherPanelProps) {
    const [channel, setChannel] = useState<SolarChannel>('193');
    const [imgError, setImgError] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    useEffect(() => {
        setImgError(false);
    }, [channel, isOpen]);

    if (!isOpen) return null;

    const solarUrl =
        spaceWeather.solarDiskUrls[channel] ?? `/api/space-weather/solar-disk?channel=${channel}`;
    const kp = spaceWeather.kpIndex;
    const bz = spaceWeather.bzGsm;
    const southwardTrigger = bz != null && bz <= -3;

    const kpColorClass =
        kp == null
            ? 'text-gray-300'
            : kp >= 7
              ? 'text-red-400'
              : kp >= 5
                ? 'text-orange-400'
                : kp >= 4
                  ? 'text-yellow-300'
                  : 'text-emerald-400';

    return (
        <section
            aria-label="Space Weather Command Panel"
            className="fixed top-24 right-14 z-20 w-[22rem] max-w-[calc(100vw-2.5rem)] max-h-[calc(100vh-11rem)] overflow-y-auto bg-slate-950/92 backdrop-blur-xl border border-amber-400/30 rounded-2xl shadow-[0_0_32px_rgba(251,146,60,0.2)] p-4 pointer-events-auto text-gray-200 space-y-3.5"
        >
            <div className="flex items-start justify-between gap-2">
                <div>
                    <div className="flex items-center gap-2">
                        <h2 className="text-sm font-mono font-bold tracking-widest uppercase text-amber-300">
                            Space Weather
                        </h2>
                        {spaceWeather.isSimulated && (
                            <span className="text-[0.55rem] uppercase px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-mono">
                                EST
                            </span>
                        )}
                    </div>
                    <p className="text-[0.62rem] text-gray-400 font-mono uppercase mt-0.5">
                        NOAA SWPC • DSCOVR • GOES • SDO
                    </p>
                </div>
                <button
                    type="button"
                    aria-label="Close Space Weather panel"
                    onClick={onClose}
                    className="text-gray-500 hover:text-white text-sm leading-none p-1"
                >
                    ✕
                </button>
            </div>

            <div className="flex items-center gap-3.5 bg-slate-900/75 rounded-xl p-3 border border-white/5">
                <div className="relative w-28 h-28 shrink-0 rounded-full overflow-hidden border border-amber-400/40 bg-black shadow-[0_0_20px_rgba(251,146,60,0.3)] flex items-center justify-center">
                    {!imgError ? (
                        <img
                            src={solarUrl}
                            alt={`Live Solar Disk EUV ${channel} Angstrom`}
                            onError={() => setImgError(true)}
                            className="w-full h-full object-cover scale-105"
                        />
                    ) : (
                        <div className="text-[0.6rem] font-mono text-gray-500 text-center px-2">
                            SDO / SUVI image offline
                        </div>
                    )}
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                    <div>
                        <div className="text-[0.58rem] text-gray-500 uppercase tracking-widest font-mono">
                            Live Solar Disk
                        </div>
                        <div className="text-xs font-semibold text-white">
                            {channel === '193' ? 'AIA 193Å Corona' : 'AIA 304Å Chromosphere'}
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                        <button
                            type="button"
                            onClick={() => setChannel('193')}
                            className={`px-2 py-1 rounded text-[0.6rem] font-mono uppercase tracking-wider border transition-colors ${
                                channel === '193'
                                    ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                    : 'border-white/10 text-gray-400 hover:text-white'
                            }`}
                        >
                            193Å
                        </button>
                        <button
                            type="button"
                            onClick={() => setChannel('304')}
                            className={`px-2 py-1 rounded text-[0.6rem] font-mono uppercase tracking-wider border transition-colors ${
                                channel === '304'
                                    ? 'bg-red-500/25 border-red-400 text-red-200'
                                    : 'border-white/10 text-gray-400 hover:text-white'
                            }`}
                        >
                            304Å
                        </button>
                    </div>
                    <div className="text-[0.58rem] text-gray-400 font-mono leading-tight">
                        {channel === '193'
                            ? 'Active regions & coronal holes (~1.2M K)'
                            : 'Solar filaments & prominences (~50k K)'}
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="bg-slate-900/75 rounded-lg p-2.5 border border-white/5">
                    <div className="text-[0.56rem] text-gray-500 uppercase tracking-widest">
                        Planetary Kp
                    </div>
                    <div className={`text-base font-bold ${kpColorClass}`}>
                        {kp != null ? `Kp ${kp.toFixed(2)}` : '—'}
                    </div>
                    <div className="text-[0.6rem] text-gray-400">
                        {spaceWeather.geomagneticStormLevel}
                    </div>
                </div>

                <div className="bg-slate-900/75 rounded-lg p-2.5 border border-white/5">
                    <div className="text-[0.56rem] text-gray-500 uppercase tracking-widest">
                        Solar Wind
                    </div>
                    <div className="text-base font-bold text-yellow-300">
                        {spaceWeather.solarWindSpeed != null
                            ? `${Math.round(spaceWeather.solarWindSpeed)} km/s`
                            : '—'}
                    </div>
                    <div className="text-[0.6rem] text-gray-400">
                        Bt {spaceWeather.bt != null ? `${spaceWeather.bt.toFixed(1)} nT` : '—'}
                    </div>
                </div>

                <div
                    className={`rounded-lg p-2.5 border ${
                        southwardTrigger
                            ? 'bg-indigo-950/60 border-indigo-400/50'
                            : 'bg-slate-900/75 border-white/5'
                    }`}
                >
                    <div className="text-[0.56rem] text-gray-500 uppercase tracking-widest">
                        IMF Bz (GSM)
                    </div>
                    <div
                        className={`text-base font-bold ${
                            southwardTrigger
                                ? 'text-indigo-300'
                                : bz != null && bz < 0
                                  ? 'text-amber-300'
                                  : 'text-emerald-300'
                        }`}
                    >
                        {bz != null ? `${bz > 0 ? '+' : ''}${bz.toFixed(1)} nT` : '—'}
                    </div>
                    <div className="text-[0.58rem] text-gray-400">
                        {southwardTrigger
                            ? 'Southward • Aurora ↑'
                            : bz != null && bz < 0
                              ? 'Weak Southward'
                              : 'Northward / Quiet'}
                    </div>
                </div>

                <div className="bg-slate-900/75 rounded-lg p-2.5 border border-white/5">
                    <div className="text-[0.56rem] text-gray-500 uppercase tracking-widest">
                        GOES X-Ray
                    </div>
                    <div className="text-base font-bold text-orange-300">
                        {spaceWeather.solarFlare ? `Class ${spaceWeather.solarFlare}` : 'Quiet'}
                    </div>
                    <div className="text-[0.58rem] text-gray-400 truncate">
                        {formatFluxSci(spaceWeather.xrayFlux)}
                    </div>
                </div>
            </div>

            <div className="bg-slate-900/70 rounded-xl p-2.5 border border-white/5">
                <div className="flex items-center justify-between text-[0.58rem] font-mono text-gray-400 uppercase tracking-widest mb-1">
                    <span>24h Kp Index (3h bins)</span>
                    <span>Scale 0–9</span>
                </div>
                <KpBarChart history={spaceWeather.kpHistory} />
            </div>

            <div className="bg-slate-900/70 rounded-xl p-2.5 border border-white/5">
                <div className="flex items-center justify-between text-[0.58rem] font-mono text-gray-400 uppercase tracking-widest mb-1">
                    <span>6h GOES X-Ray Flux</span>
                    <span>0.1–0.8 nm</span>
                </div>
                <XraySparkline history={spaceWeather.xrayHistory} />
            </div>
        </section>
    );
}
