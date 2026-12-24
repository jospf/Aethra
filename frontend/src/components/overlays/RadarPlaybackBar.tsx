import type { WeatherRadarFrame } from '../../types/telemetry';

interface RadarPlaybackBarProps {
    frames: WeatherRadarFrame[];
    pastCount: number;
    activeIndex: number;
    isPlaying: boolean;
    onTogglePlay: () => void;
    onSelectIndex: (index: number) => void;
}

function formatFrameTime(unixSeconds: number): string {
    const dt = new Date(unixSeconds * 1000);
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
}

export default function RadarPlaybackBar({
    frames,
    pastCount,
    activeIndex,
    isPlaying,
    onTogglePlay,
    onSelectIndex
}: RadarPlaybackBarProps) {
    if (frames.length <= 1) return null;

    const clampedIdx = Math.max(0, Math.min(frames.length - 1, activeIndex));
    const currentFrame = frames[clampedIdx];
    const isNowcast = clampedIdx >= pastCount;

    return (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 bg-slate-950/88 backdrop-blur-xl border border-teal-400/30 rounded-full px-4 py-2 shadow-[0_0_24px_rgba(20,184,166,0.2)] pointer-events-auto">
            <button
                type="button"
                aria-label={isPlaying ? 'Pause radar animation' : 'Play radar animation'}
                onClick={onTogglePlay}
                className="w-7 h-7 rounded-full bg-teal-500/20 border border-teal-400/50 text-teal-300 hover:bg-teal-500/30 flex items-center justify-center transition-colors shrink-0"
            >
                {isPlaying ? (
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="4" width="4" height="16" rx="1" />
                        <rect x="14" y="4" width="4" height="16" rx="1" />
                    </svg>
                ) : (
                    <svg className="w-3.5 h-3.5 ml-0.5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M6 4l15 8-15 8V4z" />
                    </svg>
                )}
            </button>

            <div className="flex items-center gap-2">
                <span className="text-[0.62rem] uppercase tracking-widest text-teal-300 font-semibold hidden sm:inline">
                    Radar
                </span>
                <input
                    type="range"
                    aria-label="Weather radar timeline"
                    min={0}
                    max={frames.length - 1}
                    value={clampedIdx}
                    onChange={(e) => onSelectIndex(Number(e.target.value))}
                    className="w-28 sm:w-40 accent-teal-400 cursor-pointer h-1.5"
                />
            </div>

            <div className="flex items-center gap-1.5 font-mono text-xs shrink-0">
                <span className="text-white font-semibold">{formatFrameTime(currentFrame.time)}</span>
                <span
                    className={`text-[0.55rem] uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                        isNowcast
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            : 'bg-teal-500/20 border-teal-400/40 text-teal-200'
                    }`}
                >
                    {isNowcast ? 'Forecast' : 'Live'}
                </span>
                <span className="text-[0.6rem] text-gray-500">
                    {clampedIdx + 1}/{frames.length}
                </span>
            </div>
        </div>
    );
}
