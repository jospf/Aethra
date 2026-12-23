import React, { useState, useEffect } from 'react';
import Map from './components/Map';
import { ClockWidget } from './components/widgets/ClockWidget';
import { useMoon } from './hooks/useMoon';
import { useISS } from './hooks/useISS';
import { useEarthquakes } from './hooks/useEarthquakes';
import { useVolcanoes } from './hooks/useVolcanoes';
import { useSystemStatus } from './hooks/useSystemStatus';
import Sidebar from './components/ui/Sidebar';
import Ticker from './components/ui/Ticker';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const getLocalTimeData = (now) => {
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

const STATUS_DISPLAY = {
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
    const [mapStyle, setMapStyle] = useState('satellite');
    const [layers, setLayers] = useState({
        night: true,
        moon: true,
        iss: false,
        issTrack: false,
        cityLights: false
    });
    const [showDateLine, setShowDateLine] = useState(true);
    const [weatherLayers, setWeatherLayers] = useState({
        precipitation: false,
        aurora: false,
        earthquakes: false,
        volcanoes: false,
        flights: false,
        ships: false,
        cables: false,
        gps: false,
        iridium: false,
        clouds: false,
        temperature: false
    });
    const [focusLocation, setFocusLocation] = useState(null);
    const [dayNightMode, setDayNightMode] = useState(false);
    const [showTimezones, setShowTimezones] = useState(false);
    const [showTicker, setShowTicker] = useState(true);
    const [tvMode, setTvMode] = useState(false);

    // Auto-detect TV User-Agents and load stored preference on mount
    useEffect(() => {
        const storedTvMode = localStorage.getItem('tvMode');
        if (storedTvMode !== null) {
            setTvMode(storedTvMode === 'true');
        } else {
            const ua = navigator.userAgent.toLowerCase();
            const isTv = ua.includes('smarttv') ||
                ua.includes('googletv') ||
                ua.includes('appletv') ||
                ua.includes('firetv') ||
                ua.includes('firestick') ||
                ua.includes('silk/') ||
                ua.includes('xbox') ||
                ua.includes('playstation') ||
                ua.includes('dlna');
            if (isTv) {
                setTvMode(true);
            }
        }
    }, []);

    const toggleTvMode = () => {
        setTvMode((prev) => {
            const next = !prev;
            localStorage.setItem('tvMode', String(next));
            return next;
        });
    };

    // Single shared 1 Hz clock tick across footer and ClockWidget
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        const interval = setInterval(() => {
            setNow(new Date());
        }, 1000);
        return () => clearInterval(interval);
    }, []);

    const timeData = getLocalTimeData(now);

    const systemStatus = useSystemStatus();
    const statusUi = STATUS_DISPLAY[systemStatus.status] || STATUS_DISPLAY.online;

    const { moonData } = useMoon(layers.moon || showTicker);
    const { issData, issTrack } = useISS(layers.iss || layers.issTrack || showTicker);
    const { earthquakeData } = useEarthquakes(weatherLayers.earthquakes || showTicker);
    const { volcanoData } = useVolcanoes(weatherLayers.volcanoes || showTicker);

    // Auto-sync layers when Day/Night Mode is toggled
    useEffect(() => {
        if (dayNightMode) {
            setLayers((prev) => ({
                ...prev,
                night: true,
                cityLights: true
            }));
        }
    }, [dayNightMode]);

    const toggleLayer = (layer) => {
        setLayers((prev) => ({
            ...prev,
            [layer]: !prev[layer]
        }));
    };

    const toggleWeatherLayer = (layer) => {
        setWeatherLayers((prev) => ({
            ...prev,
            [layer]: !prev[layer]
        }));
    };

    const [clockSettings, setClockSettings] = useState({
        showStardate: true,
        activeTimezones: ['UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Asia/Tokyo', 'Australia/Sydney']
    });

    const toggleClockSetting = (setting) => {
        setClockSettings((prev) => ({
            ...prev,
            [setting]: !prev[setting]
        }));
    };

    const toggleTimezone = (tz) => {
        setClockSettings((prev) => {
            const active = prev.activeTimezones;
            if (active.includes(tz)) {
                return { ...prev, activeTimezones: active.filter((t) => t !== tz) };
            } else {
                return { ...prev, activeTimezones: [...active, tz] };
            }
        });
    };

    const handleLocate = (lat, lon) => {
        setFocusLocation({ lat, lon, timestamp: Date.now() });
    };

    return (
        <div className={`relative w-screen h-screen overflow-hidden selection:bg-cyan-500/30 ${tvMode ? 'tv-mode' : ''}`}>
            {/* Map Background */}
            <div className="absolute inset-0 z-0">
                <Map
                    mapStyle={mapStyle}
                    layers={layers}
                    showDateLine={showDateLine}
                    weatherLayers={weatherLayers}
                    moonData={moonData}
                    issData={issData}
                    issTrack={issTrack}
                    earthquakeData={earthquakeData}
                    volcanoData={volcanoData}
                    focusLocation={focusLocation}
                    dayNightMode={dayNightMode}
                    showTimezones={showTimezones}
                    tvMode={tvMode}
                />
            </div>

            {/* Sidebar */}
            <Sidebar
                mapStyle={mapStyle}
                onStyleChange={setMapStyle}
                layers={layers}
                toggleLayer={toggleLayer}
                showDateLine={showDateLine}
                toggleDateLine={() => setShowDateLine(!showDateLine)}
                weatherLayers={weatherLayers}
                toggleWeatherLayer={toggleWeatherLayer}
                moonData={moonData}
                issData={issData}
                onLocate={handleLocate}
                clockSettings={clockSettings}
                toggleClockSetting={toggleClockSetting}
                toggleTimezone={toggleTimezone}
                dayNightMode={dayNightMode}
                toggleDayNightMode={() => setDayNightMode(!dayNightMode)}
                showTimezones={showTimezones}
                toggleTimezones={() => setShowTimezones(!showTimezones)}
                showTicker={showTicker}
                toggleTicker={() => setShowTicker(!showTicker)}
                tvMode={tvMode}
                toggleTvMode={toggleTvMode}
            />

            {/* Header Overlay */}
            <header className="absolute top-0 left-0 w-full z-10 p-6 flex justify-between items-start pointer-events-none">
                {/* Brand / Status */}
                <div className="flex flex-col gap-1 pointer-events-auto">
                    <div className="flex items-center gap-3 bg-slate-900/80 backdrop-blur-md px-4 py-2 rounded-lg border border-white/10 shadow-2xl">
                        <h1 className="text-2xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent tracking-widest">
                            Aethra
                        </h1>
                    </div>
                    <div className="flex items-center gap-2 px-2">
                        <div className={`w-2 h-2 rounded-full ${statusUi.dotClass}`} />
                        <span className={`text-[10px] font-medium tracking-[0.2em] uppercase ${statusUi.textClass}`}>
                            {statusUi.label}
                        </span>
                    </div>

                    {/* Volcano Legend - Only show when volcanoes are active */}
                    {weatherLayers.volcanoes && (
                        <div className="mt-2 bg-slate-900/80 backdrop-blur-md px-3 py-2 rounded-lg border border-white/10 shadow-2xl">
                            <div className="text-[9px] font-semibold tracking-widest text-cyan-400/60 uppercase mb-1.5">
                                Volcanic Activity
                            </div>
                            <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-2">
                                    <svg width="12" height="12" viewBox="0 0 24 24">
                                        <path d="M12 2 L22 22 L2 22 Z" fill="#dc2626" stroke="#7f1d1d" strokeWidth="2" />
                                    </svg>
                                    <span className="text-[10px] text-gray-300">Erupting (High)</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <svg width="12" height="12" viewBox="0 0 24 24">
                                        <path d="M12 2 L22 22 L2 22 Z" fill="#f97316" stroke="#c2410c" strokeWidth="2" />
                                    </svg>
                                    <span className="text-[10px] text-gray-300">Active (Medium)</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <svg width="12" height="12" viewBox="0 0 24 24">
                                        <path d="M12 2 L22 22 L2 22 Z" fill="#9ca3af" stroke="#6b7280" strokeWidth="2" />
                                    </svg>
                                    <span className="text-[10px] text-gray-300">Monitored (Low)</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Clock Widgets */}
                {!showTimezones && (
                    <div className="absolute left-1/2 -translate-x-1/2 pointer-events-auto">
                        <ClockWidget settings={clockSettings} tvMode={tvMode} now={now} />
                    </div>
                )}
            </header>

            {/* Footer Overlay */}
            <footer className="absolute bottom-10 left-0 w-full z-10 pl-6 pr-20 py-2 flex justify-between items-end pointer-events-none select-none">
                {/* Bottom Left: Local & UTC Clocks */}
                <div className="flex flex-col gap-1 pointer-events-auto bg-slate-950/75 backdrop-blur-md px-5 py-3 rounded-xl border border-cyan-500/20 shadow-[0_0_20px_rgba(6,182,212,0.12)]">
                    <div className="text-[18px] font-mono font-bold text-cyan-400 tracking-wider flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 animate-pulse shadow-[0_0_8px_rgba(6,182,212,0.6)]" />
                        {timeData.localTime} <span className="text-[13px] text-gray-500 uppercase tracking-widest font-sans font-medium">({timeData.localTimezone})</span>
                    </div>
                    <div className="text-[15px] font-mono font-bold text-gray-500 tracking-wider pl-5">
                        {timeData.utcTime} <span className="text-[12px] text-gray-600 uppercase tracking-widest font-sans font-medium font-bold">UTC</span>
                    </div>
                </div>

                {/* Bottom Right: Date */}
                <div className="pointer-events-auto bg-slate-950/75 backdrop-blur-md px-5 py-3 rounded-xl border border-cyan-500/20 shadow-[0_0_20px_rgba(6,182,212,0.12)] text-[18px] font-mono font-bold text-cyan-400 tracking-widest uppercase">
                    {timeData.localDate}
                </div>
            </footer>

            {/* Ticker Overlay */}
            {showTicker && (
                <Ticker
                    earthquakeData={earthquakeData}
                    volcanoData={volcanoData}
                    moonData={moonData}
                    issData={issData}
                    enabled={showTicker}
                />
            )}
        </div>
    );
}

export default App;
