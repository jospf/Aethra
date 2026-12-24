import { useEffect, useMemo, useState } from 'react';
import { useDashboardStore } from '../../store/useDashboardStore';
import type {
    FlightTrafficMetadata,
    MapProjectionId,
    MapStyleId,
    MoonTelemetry,
    OrbitalPosition,
    ShipTrafficMetadata,
    SpaceWeatherState
} from '../../types/telemetry';
import { DASHBOARD_SCENES } from '../../utils/scenes';
import {
    formatUtcOffsetLabel,
    getTimezoneShortLabel,
    searchTimezones
} from '../../utils/timezones';

interface ToggleRowProps {
    label: string;
    subtitle?: string;
    checked: boolean;
    onToggle: () => void;
    activeColor?: string;
    compact?: boolean;
}

function ToggleRow({
    label,
    subtitle,
    checked,
    onToggle,
    activeColor = 'bg-cyan-500',
    compact = false
}: ToggleRowProps) {
    return (
        <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col min-w-0">
                <span
                    className={`${compact ? 'text-xs text-gray-400' : 'text-sm text-gray-200'} font-medium tracking-wide truncate`}
                >
                    {label}
                </span>
                {subtitle && (
                    <span className="text-[0.6rem] text-gray-500 uppercase tracking-wider leading-tight">
                        {subtitle}
                    </span>
                )}
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={Boolean(checked)}
                onClick={onToggle}
                className={`${compact ? 'w-10 h-5' : 'w-12 h-6'} shrink-0 rounded-full transition-colors relative ${
                    checked ? activeColor : 'bg-gray-700'
                }`}
            >
                <div
                    className={`absolute top-0.5 left-0.5 ${compact ? 'w-4 h-4' : 'w-5 h-5'} bg-white rounded-full transition-transform ${
                        checked ? (compact ? 'translate-x-5' : 'translate-x-6') : 'translate-x-0'
                    }`}
                />
            </button>
        </div>
    );
}

interface LocateButtonProps {
    label: string;
    onClick: () => void;
}

function LocateButton({ label, onClick }: LocateButtonProps) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="text-[0.68rem] flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 transition-colors pl-1 tracking-wider uppercase"
        >
            <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-3.5 w-3.5"
                viewBox="0 0 20 20"
                fill="currentColor"
            >
                <path
                    fillRule="evenodd"
                    d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z"
                    clipRule="evenodd"
                />
            </svg>
            {label}
        </button>
    );
}

interface SidebarProps {
    moonData: MoonTelemetry | null;
    issData: OrbitalPosition | null;
    tiangongData: OrbitalPosition | null;
    hubbleData: OrbitalPosition | null;
    flightMeta: FlightTrafficMetadata | null;
    shipMeta: ShipTrafficMetadata | null;
    wildfireCount: number | null;
    spaceWeather: SpaceWeatherState;
}

const STYLE_OPTIONS: ReadonlyArray<{ id: MapStyleId; label: string }> = [
    { id: 'satellite', label: 'SAT' },
    { id: 'dark', label: 'DARK' },
    { id: 'light', label: 'LIGHT' },
    { id: 'grey', label: 'GREY' }
];

const PROJECTION_OPTIONS: ReadonlyArray<{ id: MapProjectionId; label: string }> = [
    { id: 'mercator', label: '2D MAP' },
    { id: 'globe', label: '3D GLOBE' }
];

export default function Sidebar({
    moonData,
    issData,
    tiangongData,
    hubbleData,
    flightMeta,
    shipMeta,
    wildfireCount,
    spaceWeather
}: SidebarProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [tzSearch, setTzSearch] = useState('');
    const [editingTz, setEditingTz] = useState<string | null>(null);
    const [editLabelDraft, setEditLabelDraft] = useState('');

    const mapStyle = useDashboardStore((s) => s.mapStyle);
    const setMapStyle = useDashboardStore((s) => s.setMapStyle);
    const projection = useDashboardStore((s) => s.projection);
    const setProjection = useDashboardStore((s) => s.setProjection);
    const activeScene = useDashboardStore((s) => s.activeScene);
    const applyScene = useDashboardStore((s) => s.applyScene);
    const kioskTour = useDashboardStore((s) => s.kioskTour);
    const toggleKioskTour = useDashboardStore((s) => s.toggleKioskTour);
    const kioskIntervalSec = useDashboardStore((s) => s.kioskIntervalSec);
    const setKioskIntervalSec = useDashboardStore((s) => s.setKioskIntervalSec);
    const layers = useDashboardStore((s) => s.layers);
    const toggleLayer = useDashboardStore((s) => s.toggleLayer);
    const dayNightMode = useDashboardStore((s) => s.dayNightMode);
    const toggleDayNightMode = useDashboardStore((s) => s.toggleDayNightMode);
    const showDateLine = useDashboardStore((s) => s.showDateLine);
    const toggleDateLine = useDashboardStore((s) => s.toggleDateLine);
    const showTimezones = useDashboardStore((s) => s.showTimezones);
    const toggleTimezones = useDashboardStore((s) => s.toggleTimezones);
    const showTicker = useDashboardStore((s) => s.showTicker);
    const toggleTicker = useDashboardStore((s) => s.toggleTicker);
    const showSpaceWeather = useDashboardStore((s) => s.showSpaceWeather);
    const toggleSpaceWeather = useDashboardStore((s) => s.toggleSpaceWeather);
    const showLocalSky = useDashboardStore((s) => s.showLocalSky);
    const toggleLocalSky = useDashboardStore((s) => s.toggleLocalSky);
    const homeLocation = useDashboardStore((s) => s.homeLocation);
    const tvMode = useDashboardStore((s) => s.tvMode);
    const toggleTvMode = useDashboardStore((s) => s.toggleTvMode);
    const clockSettings = useDashboardStore((s) => s.clockSettings);
    const toggleClockSetting = useDashboardStore((s) => s.toggleClockSetting);
    const toggleTimezone = useDashboardStore((s) => s.toggleTimezone);
    const removeTimezone = useDashboardStore((s) => s.removeTimezone);
    const setTimezoneLabel = useDashboardStore((s) => s.setTimezoneLabel);
    const locate = useDashboardStore((s) => s.locate);

    const matchingTimezones = useMemo(() => {
        const activeSet = new Set(clockSettings.activeTimezones);
        return searchTimezones(tzSearch, 14).filter((tz) => !activeSet.has(tz));
    }, [tzSearch, clockSettings.activeTimezones]);

    useEffect(() => {
        const closeHandler = () => setIsOpen(false);
        window.addEventListener('aethra:close-sidebar', closeHandler);
        return () => window.removeEventListener('aethra:close-sidebar', closeHandler);
    }, []);

    return (
        <aside
            id="aethra-sidebar"
            data-open={String(isOpen)}
            className={`fixed top-0 right-0 h-full z-30 transition-all duration-300 ease-in-out ${
                isOpen ? 'w-72' : 'w-10'
            } pointer-events-auto`}
        >
            <button
                type="button"
                aria-label={isOpen ? 'Close controls sidebar' : 'Open controls sidebar'}
                onClick={() => setIsOpen(!isOpen)}
                className="absolute top-5 left-0 -translate-x-full bg-slate-900/85 backdrop-blur-md p-2.5 rounded-l-lg border-y border-l border-white/10 text-cyan-400 hover:text-cyan-300 transition-colors"
            >
                {isOpen ? (
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-5 w-5"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M9 5l7 7-7 7"
                        />
                    </svg>
                ) : (
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-5 w-5"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M4 6h16M4 12h16M4 18h16"
                        />
                    </svg>
                )}
            </button>

            <div className="h-full bg-slate-900/92 backdrop-blur-xl border-l border-white/10 p-5 flex flex-col gap-5 overflow-y-auto overflow-x-hidden">
                <div
                    className={`transition-opacity duration-200 ${
                        isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    }`}
                >
                    <h2 className="text-lg font-bold bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent mb-2.5">
                        Scenes & Kiosk
                    </h2>
                    <div className="grid grid-cols-2 gap-1.5 mb-2.5">
                        {DASHBOARD_SCENES.map((scene) => (
                            <button
                                key={scene.id}
                                type="button"
                                title={scene.description}
                                onClick={() => applyScene(scene.id)}
                                className={`px-2 py-1.5 rounded-md text-[0.62rem] font-semibold uppercase tracking-wider border text-left transition-all ${
                                    activeScene === scene.id
                                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 shadow-[0_0_10px_rgba(16,185,129,0.28)]'
                                        : 'bg-transparent border-white/10 text-gray-400 hover:border-white/30 hover:text-gray-200'
                                }`}
                            >
                                {scene.shortName}
                            </button>
                        ))}
                    </div>

                    <div className="mb-5 p-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 space-y-2">
                        <ToggleRow
                            label="Kiosk Auto-Tour"
                            subtitle={`Cycle scenes every ${kioskIntervalSec}s`}
                            checked={kioskTour}
                            onToggle={toggleKioskTour}
                            activeColor="bg-emerald-500"
                            compact
                        />
                        {kioskTour && (
                            <div className="grid grid-cols-3 gap-1">
                                {[30, 60, 120].map((sec) => (
                                    <button
                                        key={sec}
                                        type="button"
                                        onClick={() => setKioskIntervalSec(sec)}
                                        className={`py-1 rounded text-[0.58rem] font-mono border transition-colors ${
                                            kioskIntervalSec === sec
                                                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                                                : 'border-white/10 text-gray-400 hover:text-white'
                                        }`}
                                    >
                                        {sec}s
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <h2 className="text-lg font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent mb-3">
                        Map Style
                    </h2>
                    <div className="grid grid-cols-4 gap-1.5 mb-3">
                        {STYLE_OPTIONS.map((style) => (
                            <button
                                key={style.id}
                                type="button"
                                onClick={() => setMapStyle(style.id)}
                                className={`px-1.5 py-1.5 rounded-md text-[0.62rem] font-medium uppercase tracking-wider border transition-all ${
                                    mapStyle === style.id
                                        ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300 shadow-[0_0_10px_rgba(6,182,212,0.3)]'
                                        : 'bg-transparent border-white/10 text-gray-500 hover:border-white/30 hover:text-gray-300'
                                }`}
                            >
                                {style.label}
                            </button>
                        ))}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 mb-5">
                        {PROJECTION_OPTIONS.map((proj) => (
                            <button
                                key={proj.id}
                                type="button"
                                onClick={() => setProjection(proj.id)}
                                className={`px-2 py-1.5 rounded-md text-[0.65rem] font-semibold uppercase tracking-wider border transition-all ${
                                    projection === proj.id
                                        ? 'bg-blue-500/20 border-blue-400 text-blue-200 shadow-[0_0_10px_rgba(59,130,246,0.25)]'
                                        : 'bg-transparent border-white/10 text-gray-500 hover:border-white/30 hover:text-gray-300'
                                }`}
                            >
                                {proj.label}
                            </button>
                        ))}
                    </div>

                    <div className="mb-5 p-3 rounded-lg border border-cyan-500/20 bg-cyan-500/5">
                        <ToggleRow
                            label="TV / Remote Mode"
                            subtitle="Scale UI for Smart TV viewing"
                            checked={tvMode}
                            onToggle={toggleTvMode}
                        />
                    </div>

                    <h2 className="text-lg font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent mb-4">
                        Layer Control
                    </h2>
                    <div className="space-y-4">
                        <ToggleRow
                            label="Day/Night Terminator"
                            subtitle="Graduated twilight bands"
                            checked={layers.night}
                            onToggle={() => toggleLayer('night')}
                        />
                        <ToggleRow
                            label="City Lights"
                            subtitle="NASA Black Marble"
                            checked={layers.cityLights}
                            onToggle={() => toggleLayer('cityLights')}
                        />

                        <div className="p-3 rounded-lg border border-cyan-500/20 bg-cyan-500/5 space-y-1.5">
                            <ToggleRow
                                label="Day/Night Mode"
                                subtitle="Feathered differential lights"
                                checked={dayNightMode}
                                onToggle={toggleDayNightMode}
                                activeColor="bg-gradient-to-r from-yellow-400 to-indigo-600"
                            />
                            {dayNightMode && (
                                <p className="text-[0.6rem] text-cyan-400/80 leading-relaxed">
                                    Single-WebGL smooth twilight blend
                                </p>
                            )}
                        </div>

                        <ToggleRow
                            label="Sun Subpoint"
                            checked={layers.sun}
                            onToggle={() => toggleLayer('sun')}
                            activeColor="bg-yellow-500"
                        />

                        <div className="space-y-1.5">
                            <ToggleRow
                                label="Moon Phase"
                                subtitle={
                                    moonData
                                        ? `${moonData.phase_name.replace(/^moon-/, '').replace(/-/g, ' ')} • ${Math.round(moonData.illumination * 100)}%`
                                        : undefined
                                }
                                checked={layers.moon}
                                onToggle={() => toggleLayer('moon')}
                            />
                            {layers.moon && moonData && (
                                <LocateButton
                                    label="Locate Moon"
                                    onClick={() => locate(moonData.latitude, moonData.longitude)}
                                />
                            )}
                        </div>

                        <div className="space-y-2">
                            <ToggleRow
                                label="ISS Tracker"
                                subtitle={layers.iss ? 'Live client SGP4 orbit' : undefined}
                                checked={layers.iss}
                                onToggle={() => toggleLayer('iss')}
                            />
                            {layers.iss && (
                                <div className="pl-3 space-y-2">
                                    <ToggleRow
                                        label="Show Orbit Track"
                                        checked={layers.issTrack}
                                        onToggle={() => toggleLayer('issTrack')}
                                        activeColor="bg-orange-500"
                                        compact
                                    />
                                    {issData && (
                                        <LocateButton
                                            label="Locate Station"
                                            onClick={() => locate(issData.latitude, issData.longitude)}
                                        />
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <ToggleRow
                                label="Tiangong (CSS)"
                                subtitle={layers.tiangong ? 'Chinese Space Station' : undefined}
                                checked={layers.tiangong}
                                onToggle={() => toggleLayer('tiangong')}
                                activeColor="bg-teal-500"
                            />
                            {layers.tiangong && tiangongData && (
                                <LocateButton
                                    label="Locate Tiangong"
                                    onClick={() =>
                                        locate(tiangongData.latitude, tiangongData.longitude)
                                    }
                                />
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <ToggleRow
                                label="Hubble (HST)"
                                subtitle={layers.hubble ? 'Hubble Space Telescope' : undefined}
                                checked={layers.hubble}
                                onToggle={() => toggleLayer('hubble')}
                                activeColor="bg-violet-500"
                            />
                            {layers.hubble && hubbleData && (
                                <LocateButton
                                    label="Locate Hubble"
                                    onClick={() =>
                                        locate(hubbleData.latitude, hubbleData.longitude)
                                    }
                                />
                            )}
                        </div>

                        <ToggleRow
                            label="Ground Footprints"
                            subtitle="Horizon visibility rings"
                            checked={layers.satFootprints}
                            onToggle={() => toggleLayer('satFootprints')}
                            activeColor="bg-amber-500"
                        />

                        <ToggleRow
                            label="Space Weather Panel"
                            subtitle={
                                spaceWeather.kpIndex != null
                                    ? `Kp ${spaceWeather.kpIndex.toFixed(1)} • ${spaceWeather.geomagneticStormLevel}`
                                    : 'Solar disk, Kp & GOES X-ray'
                            }
                            checked={showSpaceWeather}
                            onToggle={toggleSpaceWeather}
                            activeColor="bg-amber-500"
                        />

                        <div className="space-y-1.5">
                            <ToggleRow
                                label="Home Sky & ISS Pass"
                                subtitle={
                                    homeLocation
                                        ? `${homeLocation.label} (${homeLocation.lat.toFixed(1)}°, ${homeLocation.lon.toFixed(1)}°)`
                                        : 'Set home pin for sky & passes'
                                }
                                checked={showLocalSky}
                                onToggle={toggleLocalSky}
                                activeColor="bg-emerald-500"
                            />
                            {homeLocation && (
                                <LocateButton
                                    label={`Locate ${homeLocation.label}`}
                                    onClick={() => locate(homeLocation.lat, homeLocation.lon, 4.5)}
                                />
                            )}
                        </div>
                    </div>

                    <div className="mt-5 pt-5 border-t border-white/10">
                        <h2 className="text-lg font-bold bg-gradient-to-r from-sky-400 to-cyan-400 bg-clip-text text-transparent mb-3">
                            Constellations
                        </h2>
                        <div className="space-y-3">
                            <ToggleRow
                                label="GPS Satellites"
                                checked={layers.gps}
                                onToggle={() => toggleLayer('gps')}
                                activeColor="bg-yellow-500"
                            />
                            <ToggleRow
                                label="Iridium Network"
                                checked={layers.iridium}
                                onToggle={() => toggleLayer('iridium')}
                                activeColor="bg-pink-500"
                            />
                            <ToggleRow
                                label="Starlink Swarm"
                                subtitle="Client Web Worker SGP4"
                                checked={layers.starlink}
                                onToggle={() => toggleLayer('starlink')}
                                activeColor="bg-sky-500"
                            />
                        </div>
                    </div>

                    <div className="mt-5 pt-5 border-t border-white/10">
                        <h2 className="text-lg font-bold bg-gradient-to-r from-teal-400 to-green-500 bg-clip-text text-transparent mb-3">
                            Weather
                        </h2>
                        <div className="space-y-3">
                            <ToggleRow
                                label="Precipitation"
                                subtitle="Animated RainViewer radar"
                                checked={layers.precipitation}
                                onToggle={() => toggleLayer('precipitation')}
                                activeColor="bg-teal-500"
                            />
                            <ToggleRow
                                label="IR Cloud Cover"
                                subtitle="GOES • Himawari • MODIS"
                                checked={layers.cloudCover}
                                onToggle={() => toggleLayer('cloudCover')}
                                activeColor="bg-sky-400"
                            />
                            <ToggleRow
                                label="Aurora Forecast"
                                checked={layers.aurora}
                                onToggle={() => toggleLayer('aurora')}
                                activeColor="bg-indigo-500"
                            />
                        </div>
                    </div>

                    <div className="mt-5 pt-5 border-t border-white/10">
                        <h2 className="text-lg font-bold bg-gradient-to-r from-orange-400 to-red-500 bg-clip-text text-transparent mb-3">
                            Geological Events
                        </h2>
                        <div className="space-y-3">
                            <ToggleRow
                                label="Earthquakes (M2.5+)"
                                checked={layers.earthquakes}
                                onToggle={() => toggleLayer('earthquakes')}
                                activeColor="bg-orange-500"
                            />
                            <ToggleRow
                                label="Active Volcanoes"
                                checked={layers.volcanoes}
                                onToggle={() => toggleLayer('volcanoes')}
                                activeColor="bg-red-500"
                            />
                            <ToggleRow
                                label="Active Wildfires"
                                subtitle={
                                    layers.wildfires && wildfireCount != null
                                        ? `${wildfireCount.toLocaleString()} active • NASA EONET`
                                        : 'NASA EONET global incidents'
                                }
                                checked={layers.wildfires}
                                onToggle={() => toggleLayer('wildfires')}
                                activeColor="bg-orange-500"
                            />
                        </div>
                    </div>

                    <div className="mt-5 pt-5 border-t border-white/10">
                        <h2 className="text-lg font-bold bg-gradient-to-r from-emerald-400 to-teal-500 bg-clip-text text-transparent mb-3">
                            Traffic & Infra
                        </h2>
                        <div className="space-y-3">
                            <ToggleRow
                                label="Flight Traffic"
                                subtitle={
                                    layers.flights && flightMeta
                                        ? `${flightMeta.count.toLocaleString()} airborne • ${flightMeta.source}`
                                        : 'Live global aircraft'
                                }
                                checked={layers.flights}
                                onToggle={() => toggleLayer('flights')}
                                activeColor="bg-sky-500"
                            />
                            <div className="space-y-1.5">
                                <ToggleRow
                                    label="Maritime Traffic"
                                    subtitle={
                                        layers.ships && shipMeta
                                            ? `${shipMeta.count.toLocaleString()} vessels • ${
                                                  shipMeta.aisstream_enabled
                                                      ? 'Global AIS'
                                                      : 'Global VOS + Baltic AIS'
                                              }`
                                            : 'Live global & AIS vessel feed'
                                    }
                                    checked={layers.ships}
                                    onToggle={() => toggleLayer('ships')}
                                    activeColor="bg-cyan-500"
                                />
                                {layers.ships && shipMeta && !shipMeta.aisstream_enabled && (
                                    <LocateButton
                                        label="Locate Live Fleet"
                                        onClick={() => locate(59.6, 22.0, 5.2)}
                                    />
                                )}
                            </div>
                            <ToggleRow
                                label="Submarine Cables"
                                subtitle="Lazy-loaded GeoJSON"
                                checked={layers.cables}
                                onToggle={() => toggleLayer('cables')}
                                activeColor="bg-emerald-500"
                            />
                            <ToggleRow
                                label="International Date Line"
                                checked={showDateLine}
                                onToggle={toggleDateLine}
                                activeColor="bg-indigo-500"
                            />
                        </div>
                    </div>

                    <div className="mt-5 pt-5 border-t border-white/10">
                        <h2 className="text-lg font-bold bg-gradient-to-r from-purple-400 to-pink-500 bg-clip-text text-transparent mb-3">
                            HUD & Clocks
                        </h2>
                        <div className="space-y-3">
                            <ToggleRow
                                label="News Ticker"
                                checked={showTicker}
                                onToggle={toggleTicker}
                                activeColor="bg-amber-500"
                            />
                            <div className="p-2.5 rounded-lg border border-purple-500/20 bg-purple-500/5">
                                <ToggleRow
                                    label="Time Zone Grid"
                                    subtitle="Meridians & floating clocks"
                                    checked={showTimezones}
                                    onToggle={toggleTimezones}
                                    activeColor="bg-purple-500"
                                />
                            </div>
                            <ToggleRow
                                label="Show Stardate"
                                checked={clockSettings.showStardate}
                                onToggle={() => toggleClockSetting('showStardate')}
                                activeColor="bg-purple-500"
                            />
                            <ToggleRow
                                label="24-Hour Format"
                                checked={clockSettings.use24Hour}
                                onToggle={() => toggleClockSetting('use24Hour')}
                                activeColor="bg-purple-500"
                            />

                            <div className="pt-2 space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-[0.65rem] text-gray-500 uppercase tracking-widest font-bold">
                                        World Clocks ({clockSettings.activeTimezones.length})
                                    </span>
                                </div>

                                <div className="space-y-1.5">
                                    {clockSettings.activeTimezones.map((tz) => {
                                        const label = getTimezoneShortLabel(
                                            tz,
                                            clockSettings.customLabels
                                        );
                                        const isEditing = editingTz === tz;
                                        return (
                                            <div
                                                key={tz}
                                                className="flex items-center justify-between gap-1.5 bg-slate-950/60 border border-white/10 rounded-lg px-2 py-1.5"
                                            >
                                                {isEditing ? (
                                                    <form
                                                        onSubmit={(e) => {
                                                            e.preventDefault();
                                                            setTimezoneLabel(tz, editLabelDraft);
                                                            setEditingTz(null);
                                                        }}
                                                        className="flex items-center gap-1 flex-1 min-w-0"
                                                    >
                                                        <input
                                                            type="text"
                                                            value={editLabelDraft}
                                                            onChange={(e) =>
                                                                setEditLabelDraft(e.target.value)
                                                            }
                                                            maxLength={14}
                                                            autoFocus
                                                            className="w-full px-1.5 py-0.5 rounded bg-slate-900 border border-purple-400/60 text-xs font-mono text-white focus:outline-none"
                                                        />
                                                        <button
                                                            type="submit"
                                                            className="text-[0.6rem] font-mono text-emerald-400 hover:text-emerald-200 uppercase px-1"
                                                        >
                                                            Save
                                                        </button>
                                                    </form>
                                                ) : (
                                                    <div className="min-w-0 flex-1">
                                                        <div className="text-xs font-mono font-semibold text-purple-200 truncate">
                                                            {label}
                                                        </div>
                                                        <div className="text-[0.55rem] font-mono text-gray-500 truncate">
                                                            {tz} • {formatUtcOffsetLabel(tz)}
                                                        </div>
                                                    </div>
                                                )}
                                                {!isEditing && (
                                                    <div className="flex items-center gap-1 shrink-0">
                                                        <button
                                                            type="button"
                                                            title="Rename city label"
                                                            aria-label={`Rename ${tz}`}
                                                            onClick={() => {
                                                                setEditingTz(tz);
                                                                setEditLabelDraft(label);
                                                            }}
                                                            className="text-[0.65rem] text-gray-500 hover:text-purple-300 px-1"
                                                        >
                                                            ✎
                                                        </button>
                                                        <button
                                                            type="button"
                                                            title="Remove timezone"
                                                            aria-label={`Remove ${tz}`}
                                                            onClick={() => removeTimezone(tz)}
                                                            className="text-[0.65rem] text-gray-500 hover:text-red-400 px-1"
                                                        >
                                                            ✕
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className="space-y-1.5 pt-1">
                                    <input
                                        type="text"
                                        aria-label="Search IANA timezones"
                                        value={tzSearch}
                                        onChange={(e) => setTzSearch(e.target.value)}
                                        placeholder="Search 400+ cities / IANA zones..."
                                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-white/10 text-xs font-mono text-white placeholder-gray-500 focus:outline-none focus:border-purple-400/60"
                                    />
                                    {matchingTimezones.length > 0 && (
                                        <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                                            {matchingTimezones.map((tz) => (
                                                <button
                                                    key={tz}
                                                    type="button"
                                                    onClick={() => {
                                                        toggleTimezone(tz);
                                                        setTzSearch('');
                                                    }}
                                                    className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-slate-900/60 hover:bg-purple-500/20 border border-white/5 hover:border-purple-400/40 text-left transition-colors"
                                                >
                                                    <span className="text-[0.65rem] font-mono text-gray-200 truncate">
                                                        {tz.replace(/_/g, ' ')}
                                                    </span>
                                                    <span className="text-[0.58rem] font-mono text-purple-300 shrink-0">
                                                        {formatUtcOffsetLabel(tz)} +
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="mt-8 pt-4 border-t border-white/10">
                        <p className="text-[0.65rem] text-center text-gray-500 tracking-widest">
                            AETHRA SYSTEMS v2.2
                        </p>
                    </div>
                </div>
            </div>
        </aside>
    );
}
