import { useEffect, useMemo, useState } from 'react';
import Map from './components/Map';
import LocalSkyCard from './components/overlays/LocalSkyCard';
import SevereAlertBanner from './components/overlays/SevereAlertBanner';
import SpaceWeatherPanel from './components/overlays/SpaceWeatherPanel';
import Sidebar from './components/ui/Sidebar';
import Ticker from './components/ui/Ticker';
import { ClockWidget } from './components/widgets/ClockWidget';
import { useEarthquakes } from './hooks/useEarthquakes';
import { useFlights } from './hooks/useFlights';
import { useMoon } from './hooks/useMoon';
import { useOrbitalWorker } from './hooks/useOrbitalWorker';
import { useShips } from './hooks/useShips';
import { useSpaceWeather } from './hooks/useSpaceWeather';
import { useSystemStatus } from './hooks/useSystemStatus';
import { useVolcanoes } from './hooks/useVolcanoes';
import { useWildfires } from './hooks/useWildfires';
import { useDashboardStore } from './store/useDashboardStore';
import type { SatelliteGroup, SystemConnectivity } from './types/telemetry';
import { getNextSceneId, getScenePreset } from './utils/scenes';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface LocalTimeData {
    localTime: string;
    localTimezone: string;
    localDate: string;
    utcTime: string;
}

const getLocalTimeData = (now: Date): LocalTimeData => {
    const hrs = String(now.getHours()).padStart(2, '0');
    const mins = String(now.getMinutes()).padStart(2, '0');
    const secs = String(now.getSeconds()).padStart(2, '0');
    const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const month = MONTHS[now.getMonth()];
    const day = String(now.getDate()).padStart(2, '0');
    const year = now.getFullYear();
    const utcHrs = String(now.getUTCHours()).padStart(2, '0');
    const utcMins = String(now.getUTCMinutes()).padStart(2, '0');
    const utcSecs = String(now.getUTCSeconds()).padStart(2, '0');

    return {
        localTime: `${hrs}:${mins}:${secs}`,
        localTimezone: tzName,
        localDate: `${month} ${day} ${year}`,
        utcTime: `${utcHrs}:${utcMins}:${utcSecs}`
    };
};

const STATUS_DISPLAY: Record<
    SystemConnectivity,
    { dotClass: string; textClass: string; label: string }
> = {
    online: {
        dotClass: 'bg-green-500 animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.6)]',
        textClass: 'text-cyan-400/80',
        label: 'System Online'
    },
    degraded: {
        dotClass: 'bg-amber-400 animate-pulse shadow-[0_0_8px_rgba(251,191,36,0.6)]',
        textClass: 'text-amber-300/90',
        label: 'Telemetry Degraded'
    },
    offline: {
        dotClass: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]',
        textClass: 'text-red-400/90',
        label: 'Backend Offline'
    }
};

function App() {
    const layers = useDashboardStore((s) => s.layers);
    const showTimezones = useDashboardStore((s) => s.showTimezones);
    const showTicker = useDashboardStore((s) => s.showTicker);
    const showSpaceWeather = useDashboardStore((s) => s.showSpaceWeather);
    const toggleSpaceWeather = useDashboardStore((s) => s.toggleSpaceWeather);
    const setShowSpaceWeather = useDashboardStore((s) => s.setShowSpaceWeather);
    const showLocalSky = useDashboardStore((s) => s.showLocalSky);
    const toggleLocalSky = useDashboardStore((s) => s.toggleLocalSky);
    const setShowLocalSky = useDashboardStore((s) => s.setShowLocalSky);
    const homeLocation = useDashboardStore((s) => s.homeLocation);
    const setHomeLocation = useDashboardStore((s) => s.setHomeLocation);
    const pickingHomeLocation = useDashboardStore((s) => s.pickingHomeLocation);
    const setPickingHomeLocation = useDashboardStore((s) => s.setPickingHomeLocation);
    const activeScene = useDashboardStore((s) => s.activeScene);
    const applyScene = useDashboardStore((s) => s.applyScene);
    const kioskTour = useDashboardStore((s) => s.kioskTour);
    const setKioskTour = useDashboardStore((s) => s.setKioskTour);
    const kioskIntervalSec = useDashboardStore((s) => s.kioskIntervalSec);
    const locate = useDashboardStore((s) => s.locate);
    const tvMode = useDashboardStore((s) => s.tvMode);
    const clockSettings = useDashboardStore((s) => s.clockSettings);
    const applyUrlOverrides = useDashboardStore((s) => s.applyUrlOverrides);

    useEffect(() => {
        applyUrlOverrides(window.location.search);
    }, [applyUrlOverrides]);

    useEffect(() => {
        document.documentElement.classList.toggle('tv-mode', tvMode);
    }, [tvMode]);

    const [now, setNow] = useState<Date>(() => new Date());
    useEffect(() => {
        const interval = setInterval(() => setNow(new Date()), 1000);
        return () => clearInterval(interval);
    }, []);

    // Kiosk Auto-Tour scene cycler
    const [tourRemainingSec, setTourRemainingSec] = useState<number>(kioskIntervalSec);
    useEffect(() => {
        if (!kioskTour) {
            setTourRemainingSec(kioskIntervalSec);
            return;
        }
        if (!useDashboardStore.getState().activeScene) {
            applyScene('geochron');
        }
        setTourRemainingSec(kioskIntervalSec);
        const timer = setInterval(() => {
            setTourRemainingSec((prev) => {
                if (prev <= 1) {
                    const nextId = getNextSceneId(useDashboardStore.getState().activeScene);
                    applyScene(nextId);
                    return useDashboardStore.getState().kioskIntervalSec;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [kioskTour, kioskIntervalSec, applyScene]);

    const timeData = getLocalTimeData(now);
    const systemStatus = useSystemStatus();
    const statusUi = STATUS_DISPLAY[systemStatus.status] ?? STATUS_DISPLAY.online;

    const activeGroups = useMemo<SatelliteGroup[]>(() => {
        const list: SatelliteGroup[] = [];
        if (layers.gps) list.push('gps');
        if (layers.iridium) list.push('iridium');
        if (layers.starlink) list.push('starlink');
        return list;
    }, [layers.gps, layers.iridium, layers.starlink]);

    const { issData, issTrack, issPasses, tiangongData, hubbleData, constellations } =
        useOrbitalWorker({
            stationsActive: layers.iss || layers.tiangong || showTicker,
            trackActive: layers.issTrack,
            hubbleActive: layers.hubble,
            homeLocation,
            activeGroups
        });

    const { moonData } = useMoon(layers.moon || showTicker);
    const { earthquakeData } = useEarthquakes(layers.earthquakes || showTicker);
    const { volcanoData } = useVolcanoes(layers.volcanoes || showTicker);
    const { wildfireData } = useWildfires(layers.wildfires);
    const { flightData, flightMeta } = useFlights(layers.flights);
    const { shipData, shipMeta } = useShips(layers.ships);
    const spaceWeather = useSpaceWeather(true);

    return (
        <div className="relative w-screen h-screen overflow-hidden selection:bg-cyan-500/30">
            <div className="absolute inset-0 z-0">
                <Map
                    moonData={moonData}
                    issData={issData}
                    issTrack={issTrack}
                    tiangongData={tiangongData}
                    hubbleData={hubbleData}
                    constellations={constellations}
                    earthquakeData={earthquakeData}
                    volcanoData={volcanoData}
                    wildfireData={wildfireData}
                    flightData={flightData}
                    shipData={shipData}
                />
            </div>

            <Sidebar
                moonData={moonData}
                issData={issData}
                tiangongData={tiangongData}
                hubbleData={hubbleData}
                flightMeta={flightMeta}
                shipMeta={shipMeta}
                wildfireCount={wildfireData?.features?.length ?? null}
                spaceWeather={spaceWeather}
            />

            <SevereAlertBanner
                earthquakeData={earthquakeData}
                spaceWeather={spaceWeather}
                onLocate={locate}
                onOpenSpaceWeather={() => setShowSpaceWeather(true)}
            />

            <SpaceWeatherPanel
                isOpen={showSpaceWeather}
                spaceWeather={spaceWeather}
                onClose={() => setShowSpaceWeather(false)}
            />

            <LocalSkyCard
                isOpen={showLocalSky}
                homeLocation={homeLocation}
                issPasses={issPasses}
                now={now}
                use24Hour={clockSettings.use24Hour}
                pickingHome={pickingHomeLocation}
                onClose={() => setShowLocalSky(false)}
                onSetHome={setHomeLocation}
                onTogglePickOnMap={() => setPickingHomeLocation(!pickingHomeLocation)}
                onLocate={locate}
            />

            <header className="absolute top-0 left-0 w-full z-10 p-5 flex justify-between items-start pointer-events-none">
                <div className="flex flex-col gap-1 pointer-events-auto">
                    <div className="flex items-center gap-3 bg-slate-900/80 backdrop-blur-md px-4 py-2 rounded-lg border border-white/10 shadow-2xl">
                        <h1 className="text-2xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent tracking-widest">
                            Aethra
                        </h1>
                    </div>
                    <div className="flex items-center gap-2 px-2">
                        <div className={`w-2 h-2 rounded-full ${statusUi.dotClass}`} />
                        <span
                            className={`text-[0.65rem] font-medium tracking-[0.2em] uppercase ${statusUi.textClass}`}
                        >
                            {statusUi.label}
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {!spaceWeather.loading && spaceWeather.kpIndex != null && (
                            <button
                                type="button"
                                onClick={toggleSpaceWeather}
                                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[0.65rem] font-mono tracking-wider uppercase backdrop-blur-md transition-all ${
                                    showSpaceWeather
                                        ? 'bg-amber-500/20 border-amber-400/60 text-amber-200 shadow-[0_0_12px_rgba(251,146,60,0.25)]'
                                        : 'bg-slate-900/75 border-white/10 text-amber-300/90 hover:border-amber-400/40'
                                }`}
                            >
                                <span>☀</span>
                                <span>Kp {spaceWeather.kpIndex.toFixed(1)}</span>
                                {spaceWeather.solarWindSpeed != null && (
                                    <span className="text-gray-400">
                                        • {Math.round(spaceWeather.solarWindSpeed)} km/s
                                    </span>
                                )}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={toggleLocalSky}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[0.65rem] font-mono tracking-wider uppercase backdrop-blur-md transition-all ${
                                showLocalSky
                                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                                    : 'bg-slate-900/75 border-white/10 text-emerald-300/90 hover:border-emerald-400/40'
                            }`}
                        >
                            <span>📍</span>
                            <span>{homeLocation ? homeLocation.label : 'Home Sky'}</span>
                        </button>
                    </div>

                    {kioskTour && (
                        <div className="mt-1 flex items-center gap-2 px-2.5 py-1 rounded-lg bg-emerald-950/85 border border-emerald-400/40 backdrop-blur-md text-[0.62rem] font-mono text-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            <span className="uppercase tracking-wider">
                                Tour: {getScenePreset(activeScene)?.shortName ?? 'Auto'} (
                                {tourRemainingSec}s)
                            </span>
                            <button
                                type="button"
                                aria-label="Next tour scene"
                                onClick={() => {
                                    applyScene(getNextSceneId(activeScene));
                                    setTourRemainingSec(kioskIntervalSec);
                                }}
                                className="text-emerald-300 hover:text-white px-1"
                            >
                                ⏭
                            </button>
                            <button
                                type="button"
                                aria-label="Stop kiosk auto-tour"
                                onClick={() => setKioskTour(false)}
                                className="text-gray-400 hover:text-red-300 px-0.5"
                            >
                                ✕
                            </button>
                        </div>
                    )}

                    {layers.volcanoes && (
                        <div className="mt-2 bg-slate-900/80 backdrop-blur-md px-3 py-2 rounded-lg border border-white/10 shadow-2xl">
                            <div className="text-[0.6rem] font-semibold tracking-widest text-cyan-400/60 uppercase mb-1.5">
                                Volcanic Activity
                            </div>
                            <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-2">
                                    <svg width="12" height="12" viewBox="0 0 24 24">
                                        <path
                                            d="M12 2 L22 22 L2 22 Z"
                                            fill="#dc2626"
                                            stroke="#7f1d1d"
                                            strokeWidth="2"
                                        />
                                    </svg>
                                    <span className="text-[0.65rem] text-gray-300">
                                        Erupting (High)
                                    </span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <svg width="12" height="12" viewBox="0 0 24 24">
                                        <path
                                            d="M12 2 L22 22 L2 22 Z"
                                            fill="#f97316"
                                            stroke="#c2410c"
                                            strokeWidth="2"
                                        />
                                    </svg>
                                    <span className="text-[0.65rem] text-gray-300">
                                        Active (Medium)
                                    </span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <svg width="12" height="12" viewBox="0 0 24 24">
                                        <path
                                            d="M12 2 L22 22 L2 22 Z"
                                            fill="#9ca3af"
                                            stroke="#6b7280"
                                            strokeWidth="2"
                                        />
                                    </svg>
                                    <span className="text-[0.65rem] text-gray-300">
                                        Monitored (Low)
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {layers.flights && (
                        <div className="mt-2 bg-slate-900/80 backdrop-blur-md px-3 py-2 rounded-lg border border-white/10 shadow-2xl">
                            <div className="text-[0.6rem] font-semibold tracking-widest text-sky-400/80 uppercase mb-1.5">
                                Air Traffic Altitude
                            </div>
                            <div className="flex flex-col gap-1 text-[0.65rem] text-gray-300">
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-purple-400" />
                                    <span>High (&gt; 30,000 ft)</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
                                    <span>Mid (10k–30k ft)</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                                    <span>Low (&lt; 10,000 ft)</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {layers.ships && (
                        <div className="mt-2 bg-slate-900/80 backdrop-blur-md px-3 py-2 rounded-lg border border-white/10 shadow-2xl">
                            <div className="text-[0.6rem] font-semibold tracking-widest text-cyan-400/80 uppercase mb-1.5">
                                Maritime Vessels
                            </div>
                            <div className="flex flex-col gap-1 text-[0.65rem] text-gray-300">
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                                    <span>Cargo / Container</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
                                    <span>Tanker</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
                                    <span>Passenger / Ferry</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                                    <span>Fishing / Service</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {!showTimezones && (
                    <div className="absolute left-1/2 -translate-x-1/2 pointer-events-auto">
                        <ClockWidget settings={clockSettings} now={now} />
                    </div>
                )}
            </header>

            <footer className="absolute bottom-9 left-0 w-full z-10 pl-5 pr-16 py-2 flex justify-between items-end pointer-events-none select-none">
                <div className="flex flex-col gap-0.5 pointer-events-auto bg-slate-950/75 backdrop-blur-md px-5 py-2.5 rounded-xl border border-cyan-500/20 shadow-[0_0_20px_rgba(6,182,212,0.12)]">
                    <div className="text-lg font-mono font-bold text-cyan-400 tracking-wider flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 animate-pulse shadow-[0_0_8px_rgba(6,182,212,0.6)]" />
                        {timeData.localTime}
                        <span className="text-xs text-gray-500 uppercase tracking-widest font-sans font-medium">
                            ({timeData.localTimezone})
                        </span>
                    </div>
                    <div className="text-sm font-mono font-bold text-gray-500 tracking-wider pl-5">
                        {timeData.utcTime}{' '}
                        <span className="text-xs text-gray-600 uppercase tracking-widest font-sans font-bold">
                            UTC
                        </span>
                    </div>
                </div>

                <div className="pointer-events-auto bg-slate-950/75 backdrop-blur-md px-5 py-2.5 rounded-xl border border-cyan-500/20 shadow-[0_0_20px_rgba(6,182,212,0.12)] text-lg font-mono font-bold text-cyan-400 tracking-widest uppercase">
                    {timeData.localDate}
                </div>
            </footer>

            {showTicker && (
                <Ticker
                    earthquakeData={earthquakeData}
                    volcanoData={volcanoData}
                    moonData={moonData}
                    issData={issData}
                    spaceWeather={spaceWeather}
                    enabled={showTicker}
                />
            )}
        </div>
    );
}

export default App;
