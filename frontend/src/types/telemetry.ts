import type { Feature, FeatureCollection, MultiLineString, Point, Polygon } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';

export type MapStyleId = 'satellite' | 'dark' | 'light' | 'grey';
export type MapProjectionId = 'mercator' | 'globe';
export type SceneId = 'geochron' | 'orbital' | 'earth' | 'traffic';
export type SatelliteGroup = 'gps' | 'iridium' | 'starlink';
export type TleGroup = 'stations' | 'hubble' | SatelliteGroup;

export interface LayerVisibilityState {
    night: boolean;
    cityLights: boolean;
    moon: boolean;
    sun: boolean;
    iss: boolean;
    issTrack: boolean;
    tiangong: boolean;
    hubble: boolean;
    satFootprints: boolean;
    gps: boolean;
    iridium: boolean;
    starlink: boolean;
    precipitation: boolean;
    cloudCover: boolean;
    aurora: boolean;
    earthquakes: boolean;
    volcanoes: boolean;
    wildfires: boolean;
    ships: boolean;
    flights: boolean;
    cables: boolean;
}

export type LayerKey = keyof LayerVisibilityState;

export interface ClockSettings {
    showStardate: boolean;
    use24Hour: boolean;
    activeTimezones: string[];
    customLabels?: Record<string, string>;
}

export interface HomeLocation {
    lat: number;
    lon: number;
    label: string;
}

export interface IssPassPrediction {
    aosTime: string;
    maxTime: string;
    losTime: string;
    durationSec: number;
    maxElevationDeg: number;
    aosCompass: string;
    losCompass: string;
    isVisible: boolean;
}

export interface FocusLocation {
    lat: number;
    lon: number;
    zoom: number;
    timestamp: number;
}

export interface MoonTelemetry {
    latitude: number;
    longitude: number;
    phase_name: string;
    illumination: number;
    phase_angle: number;
    timestamp?: string;
}

export interface OrbitalPosition {
    name?: string;
    id?: number | string;
    latitude: number;
    longitude: number;
    altitude_km: number;
    altitude: number;
    velocity_kms: number;
    inclination_deg?: number | null;
    period_min?: number | null;
    footprint_radius_km?: number;
    timestamp?: string;
    tle_source?: string | null;
}

export interface TlePayload {
    group: TleGroup;
    count: number;
    source: string;
    fetched_at: string;
    raw_tle: string;
}

export type ConstellationMap = Partial<Record<SatelliteGroup, FeatureCollection<Point>>>;

export interface KpHistoryPoint {
    time_tag: string;
    kp: number;
}

export interface XrayHistoryPoint {
    time_tag: string;
    flux: number;
}

export interface SpaceWeatherState {
    kpIndex: number | null;
    solarWindSpeed: number | null;
    bt: number | null;
    bzGsm: number | null;
    solarFlare: string | null;
    xrayFlux: number | null;
    geomagneticStormLevel: string;
    isSimulated: boolean;
    kpHistory: KpHistoryPoint[];
    xrayHistory: XrayHistoryPoint[];
    solarDiskUrls: { '193'?: string; '304'?: string };
    updatedAt: string | null;
    loading: boolean;
    error: string | null;
}

export interface WeatherRadarFrame {
    time: number;
    path: string;
}

export interface WeatherRadarState {
    radarPath: string | null;
    host: string;
    infraredPath: string | null;
    pastFrames: WeatherRadarFrame[];
    nowcastFrames: WeatherRadarFrame[];
    loading: boolean;
    error: Error | null;
}

export interface FeedStatus {
    status: string;
    updated_at: string;
    age_seconds: number;
    ttl_remaining_seconds: number;
    last_error: string | null;
}

export interface AISStatus {
    enabled: boolean;
    connected: boolean;
    active: boolean;
    tracked_ships: number;
}

export type SystemConnectivity = 'online' | 'degraded' | 'offline';

export interface SystemHealthState {
    status: SystemConnectivity;
    feeds: Record<string, FeedStatus>;
    ais: AISStatus | null;
    version: string | null;
}

export interface SubsolarPoint {
    sx: number;
    sy: number;
    sz: number;
    latitude: number;
    longitude: number;
}

export interface TwilightFeatureProperties {
    timestamp: string;
    wrapViaNorth: boolean;
    altitudeDeg: number;
    band: 'civil' | 'nautical' | 'night';
}

export interface TerminatorSnapshot {
    twilightCollection: FeatureCollection<Polygon, TwilightFeatureProperties>;
    nightPolygon: Feature<Polygon, TwilightFeatureProperties>;
    subsolarPoint: SubsolarPoint;
}

export interface MapLayerState {
    layers: LayerVisibilityState;
    dayNightMode: boolean;
    showDateLine: boolean;
    showTimezones: boolean;
}

export interface MapLayerData {
    twilightCollection?: FeatureCollection<Polygon, TwilightFeatureProperties> | null;
    subsolarPoint?: SubsolarPoint | null;
    radarPath?: string | null;
    activeRadarPath?: string | null;
    radarHost?: string | null;
    auroraData?: FeatureCollection | null;
    earthquakeData?: FeatureCollection | null;
    volcanoData?: FeatureCollection | null;
    wildfireData?: FeatureCollection | null;
    shipData?: FeatureCollection | null;
    flightData?: FeatureCollection | null;
    moonData?: MoonTelemetry | null;
    issData?: OrbitalPosition | null;
    issTrack?: Feature<MultiLineString> | null;
    tiangongData?: OrbitalPosition | null;
    hubbleData?: OrbitalPosition | null;
    homeLocation?: HomeLocation | null;
    selectedEntity?: SelectedMapEntity | null;
    constellations?: ConstellationMap;
}

export interface MapLayerController {
    id: string;
    init(map: MapLibreMap): void;
    update(map: MapLibreMap, state: MapLayerState, data: MapLayerData): void;
}

export interface TimezoneOption {
    tz: string;
    label: string;
}

export type FlightAltitudeBand = 'low' | 'mid' | 'high';

export interface FlightProperties {
    icao24: string;
    callsign: string;
    country: string | null;
    altitude: number | null;
    altitude_ft: number | null;
    altitude_band: FlightAltitudeBand;
    velocity: number | null;
    speed_kts: number | null;
    heading: number;
    vertical_rate: number | null;
    aircraft_type: string | null;
    registration: string | null;
    source: string;
}

export interface FlightTrafficMetadata {
    source: string;
    count: number;
    total_airborne: number;
    authenticated: boolean;
    updated_at: string;
}

export type ShipCategory = 'cargo' | 'tanker' | 'passenger' | 'special' | 'other';

export interface ShipProperties {
    mmsi: number | null;
    name: string;
    callsign: string | null;
    type: number;
    category: ShipCategory;
    type_label: string;
    speed: number | null;
    course: number;
    heading: number;
    destination: string;
    report_hour_utc?: string | null;
    weather_summary?: string | null;
    source: string;
}

export interface ShipTrafficMetadata {
    source: string;
    count: number;
    aisstream_enabled: boolean;
    aisstream_connected: boolean;
    updated_at: string;
}

export type SatelliteCategory = 'station' | 'telescope' | 'gps' | 'iridium' | 'starlink';

export interface SatelliteFeatureProperties {
    name: string;
    id: number | string;
    category: SatelliteCategory;
    altitude_km: number;
    velocity_kms: number | null;
    inclination_deg: number | null;
    period_min: number | null;
    footprint_radius_km: number;
}

export interface EarthquakeFeatureProperties {
    mag: number;
    place: string;
    time: number;
    depth_km: number | null;
    url: string | null;
    tsunami: number;
    felt: number | null;
    magType: string | null;
    status: string | null;
}

export interface VolcanoFeatureProperties {
    name: string;
    country: string;
    region: string;
    elevation: number | null;
    type: string;
    status: string;
    alert_level: 'high' | 'medium' | 'low';
}

export interface CableFeatureProperties {
    id: string;
    name: string;
    length: string | null;
    rfs: string | null;
    owners: string | null;
    url: string | null;
    landing_points: string[];
}

export interface WildfireFeatureProperties {
    id: string;
    title: string;
    date: string | null;
    magnitude_value: number | null;
    magnitude_unit: string | null;
    source_id: string | null;
    source_url: string | null;
}

export type SelectedMapEntity =
    | { kind: 'flight'; coordinates: [number, number]; properties: FlightProperties }
    | { kind: 'ship'; coordinates: [number, number]; properties: ShipProperties }
    | { kind: 'satellite'; coordinates: [number, number]; properties: SatelliteFeatureProperties }
    | { kind: 'earthquake'; coordinates: [number, number]; properties: EarthquakeFeatureProperties }
    | { kind: 'volcano'; coordinates: [number, number]; properties: VolcanoFeatureProperties }
    | { kind: 'wildfire'; coordinates: [number, number]; properties: WildfireFeatureProperties }
    | { kind: 'cable'; coordinates: [number, number]; properties: CableFeatureProperties };

export type SelectedTrafficEntity = SelectedMapEntity;
