import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { useDashboardStore } from '../../store/useDashboardStore';
import { computeMeridianOffsetHours, getMilitaryLetter } from '../../utils/timezones';

const CLOCK_POOL_SIZE = 29;

interface MapHudOverlaysProps {
    mapInstance: MapLibreMap | null;
    isMapLoaded: boolean;
}

/**
 * High-performance map overlays driven by direct DOM ref transforms (`translate3d`)
 * on `move` / `resize` + 1 Hz text updates — zero React re-renders during pan/zoom.
 */
export default function MapHudOverlays({ mapInstance, isMapLoaded }: MapHudOverlaysProps) {
    const showTimezones = useDashboardStore((s) => s.showTimezones);
    const showDateLine = useDashboardStore((s) => s.showDateLine);
    const projection = useDashboardStore((s) => s.projection);
    const tvMode = useDashboardStore((s) => s.tvMode);

    const clockSlotRefs = useRef<(HTMLDivElement | null)[]>([]);
    const clockHourRefs = useRef<(HTMLSpanElement | null)[]>([]);
    const clockLetterRefs = useRef<(HTMLSpanElement | null)[]>([]);

    const idlLeftRef = useRef<HTMLDivElement | null>(null);
    const idlRightRef = useRef<HTMLDivElement | null>(null);
    const idlLeftTextRef = useRef<HTMLSpanElement | null>(null);
    const idlRightTextRef = useRef<HTMLSpanElement | null>(null);

    const isMercator = projection === 'mercator';

    useEffect(() => {
        if (!mapInstance || !isMapLoaded || !showTimezones || !isMercator) {
            clockSlotRefs.current.forEach((el) => {
                if (el) el.style.display = 'none';
            });
            return;
        }

        const updatePositionsAndText = () => {
            try {
                const bounds = mapInstance.getBounds();
                const west = bounds.getWest();
                const east = bounds.getEast();
                const centerLat = mapInstance.getCenter().lat;
                const width = mapInstance.getContainer().clientWidth || window.innerWidth;

                const minN = Math.ceil(west / 15);
                const maxN = Math.floor(east / 15);
                const nowMs = Date.now();

                let slotIdx = 0;
                for (let n = minN; n <= maxN && slotIdx < CLOCK_POOL_SIZE; n++) {
                    const projected = mapInstance.project([15 * n, centerLat]);
                    if (!projected || projected.x < 0 || projected.x > width) continue;

                    const el = clockSlotRefs.current[slotIdx];
                    const hourEl = clockHourRefs.current[slotIdx];
                    const letterEl = clockLetterRefs.current[slotIdx];

                    if (el && hourEl && letterEl) {
                        const offsetHours = computeMeridianOffsetHours(n);
                        const tzTime = new Date(nowMs + offsetHours * 3600000);
                        const hrs = String(tzTime.getUTCHours()).padStart(2, '0');
                        const letter = getMilitaryLetter(offsetHours);

                        el.style.display = 'flex';
                        el.style.transform = `translate3d(${projected.x.toFixed(1)}px, 5rem, 0) translateX(-50%)`;
                        if (hourEl.textContent !== hrs) hourEl.textContent = hrs;
                        if (letterEl.textContent !== letter) letterEl.textContent = letter;
                    }
                    slotIdx++;
                }

                for (let i = slotIdx; i < CLOCK_POOL_SIZE; i++) {
                    const el = clockSlotRefs.current[i];
                    if (el && el.style.display !== 'none') {
                        el.style.display = 'none';
                    }
                }
            } catch {
                // Ignore transient projection errors during resize/teardown
            }
        };

        updatePositionsAndText();
        mapInstance.on('move', updatePositionsAndText);
        mapInstance.on('resize', updatePositionsAndText);
        const interval = setInterval(updatePositionsAndText, 1000);

        return () => {
            mapInstance.off('move', updatePositionsAndText);
            mapInstance.off('resize', updatePositionsAndText);
            clearInterval(interval);
        };
    }, [mapInstance, isMapLoaded, showTimezones, isMercator]);

    useEffect(() => {
        if (!mapInstance || !isMapLoaded || !showDateLine || !isMercator) {
            if (idlLeftRef.current) idlLeftRef.current.style.display = 'none';
            if (idlRightRef.current) idlRightRef.current.style.display = 'none';
            return;
        }

        const updateIdl = () => {
            const leftEl = idlLeftRef.current;
            const rightEl = idlRightRef.current;
            if (!leftEl || !rightEl) return;

            try {
                const centerLng = mapInstance.getCenter().lng;
                const idlLngRaw = -172.5;
                const wrapN = Math.round((centerLng - idlLngRaw) / 360);
                const idlLng = idlLngRaw + wrapN * 360;
                const projected = mapInstance.project([idlLng, -30]);
                const container = mapInstance.getContainer();
                const width = container.clientWidth || window.innerWidth;
                const height = container.clientHeight || window.innerHeight;

                if (
                    projected &&
                    projected.x >= -100 &&
                    projected.x <= width + 100 &&
                    projected.y >= -100 &&
                    projected.y <= height + 100
                ) {
                    const nowMs = Date.now();
                    const leftDay = new Date(nowMs + 12 * 3600000).toLocaleDateString('en-US', {
                        weekday: 'long',
                        timeZone: 'UTC'
                    });
                    const rightDay = new Date(nowMs - 12 * 3600000).toLocaleDateString('en-US', {
                        weekday: 'long',
                        timeZone: 'UTC'
                    });

                    leftEl.style.display = 'flex';
                    rightEl.style.display = 'flex';
                    leftEl.style.transform = `translate3d(${(projected.x - 8).toFixed(1)}px, ${projected.y.toFixed(1)}px, 0) translate(-100%, -50%)`;
                    rightEl.style.transform = `translate3d(${(projected.x + 8).toFixed(1)}px, ${projected.y.toFixed(1)}px, 0) translate(0, -50%)`;

                    if (idlLeftTextRef.current && idlLeftTextRef.current.textContent !== leftDay) {
                        idlLeftTextRef.current.textContent = leftDay;
                    }
                    if (idlRightTextRef.current && idlRightTextRef.current.textContent !== rightDay) {
                        idlRightTextRef.current.textContent = rightDay;
                    }
                } else {
                    leftEl.style.display = 'none';
                    rightEl.style.display = 'none';
                }
            } catch {
                // Ignore transient projection errors
            }
        };

        updateIdl();
        mapInstance.on('move', updateIdl);
        mapInstance.on('resize', updateIdl);
        const interval = setInterval(updateIdl, 1000);

        return () => {
            mapInstance.off('move', updateIdl);
            mapInstance.off('resize', updateIdl);
            clearInterval(interval);
        };
    }, [mapInstance, isMapLoaded, showDateLine, isMercator]);

    const handlePan = (dx: number, dy: number) => {
        if (!mapInstance) return;
        mapInstance.panBy([dx, dy], { duration: 280 });
    };

    const handleZoom = (delta: number) => {
        if (!mapInstance) return;
        mapInstance.zoomTo(mapInstance.getZoom() + delta, { duration: 280 });
    };

    return (
        <>
            {showTimezones && isMercator && (
                <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
                    {Array.from({ length: CLOCK_POOL_SIZE }).map((_, idx) => (
                        <div
                            key={idx}
                            ref={(el) => {
                                clockSlotRefs.current[idx] = el;
                            }}
                            style={{ display: 'none', position: 'absolute', left: 0, top: 0 }}
                            className="bg-slate-950/85 backdrop-blur-md px-3 py-1.5 rounded-md border border-cyan-500/30 shadow-[0_0_15px_rgba(6,182,212,0.15)] flex-col items-center gap-0.5 min-w-[3.25rem]"
                        >
                            <span
                                ref={(el) => {
                                    clockHourRefs.current[idx] = el;
                                }}
                                className="text-lg font-mono font-bold text-white tracking-widest leading-tight drop-shadow-[0_0_4px_rgba(255,255,255,0.4)]"
                            />
                            <span
                                ref={(el) => {
                                    clockLetterRefs.current[idx] = el;
                                }}
                                className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-widest leading-tight"
                            />
                        </div>
                    ))}
                </div>
            )}

            {showDateLine && isMercator && (
                <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
                    <div
                        ref={idlLeftRef}
                        style={{ display: 'none', position: 'absolute', left: 0, top: 0 }}
                        className="bg-slate-950/85 backdrop-blur-md px-3 py-1.5 rounded-lg border border-cyan-500/25 shadow-[0_0_12px_rgba(6,182,212,0.1)] text-xs font-mono font-bold text-cyan-400 tracking-wider items-center gap-1.5 select-none"
                    >
                        <span>◀</span>
                        <span ref={idlLeftTextRef} />
                    </div>
                    <div
                        ref={idlRightRef}
                        style={{ display: 'none', position: 'absolute', left: 0, top: 0 }}
                        className="bg-slate-950/85 backdrop-blur-md px-3 py-1.5 rounded-lg border border-cyan-500/25 shadow-[0_0_12px_rgba(6,182,212,0.1)] text-xs font-mono font-bold text-cyan-400 tracking-wider items-center gap-1.5 select-none"
                    >
                        <span ref={idlRightTextRef} />
                        <span>▶</span>
                    </div>
                </div>
            )}

            {tvMode && (
                <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex flex-col items-center gap-2 bg-slate-950/85 backdrop-blur-md p-3.5 rounded-2xl border border-cyan-500/20 shadow-[0_0_25px_rgba(6,182,212,0.25)] select-none">
                    <div className="text-[0.55rem] font-mono font-bold text-cyan-400/80 tracking-widest uppercase">
                        Map Navigation
                    </div>
                    <div className="relative w-24 h-24">
                        <button
                            type="button"
                            onClick={() => handlePan(0, -200)}
                            className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-7 rounded-lg bg-slate-900 border border-cyan-500/25 hover:border-cyan-400 flex items-center justify-center text-cyan-400 text-sm transition-all"
                            title="Pan Up"
                        >
                            ▲
                        </button>
                        <button
                            type="button"
                            onClick={() => handlePan(-200, 0)}
                            className="absolute left-0 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg bg-slate-900 border border-cyan-500/25 hover:border-cyan-400 flex items-center justify-center text-cyan-400 text-sm transition-all"
                            title="Pan Left"
                        >
                            ◀
                        </button>
                        <button
                            type="button"
                            onClick={() => handleZoom(0.5)}
                            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/40 hover:border-cyan-400 flex items-center justify-center text-cyan-300 text-sm font-bold transition-all"
                            title="Zoom In"
                        >
                            +
                        </button>
                        <button
                            type="button"
                            onClick={() => handlePan(200, 0)}
                            className="absolute right-0 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg bg-slate-900 border border-cyan-500/25 hover:border-cyan-400 flex items-center justify-center text-cyan-400 text-sm transition-all"
                            title="Pan Right"
                        >
                            ▶
                        </button>
                        <button
                            type="button"
                            onClick={() => handlePan(0, 200)}
                            className="absolute bottom-0 left-1/2 -translate-x-1/2 w-7 h-7 rounded-lg bg-slate-900 border border-cyan-500/25 hover:border-cyan-400 flex items-center justify-center text-cyan-400 text-sm transition-all"
                            title="Pan Down"
                        >
                            ▼
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => handleZoom(-0.5)}
                        className="w-24 h-6 rounded-lg bg-slate-900 border border-cyan-500/25 hover:border-cyan-400 flex items-center justify-center text-cyan-400 text-[0.65rem] font-mono font-bold transition-all"
                        title="Zoom Out"
                    >
                        ZOOM OUT (-)
                    </button>
                </div>
            )}
        </>
    );
}
