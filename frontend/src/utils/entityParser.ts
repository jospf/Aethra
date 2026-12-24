import type {
    FlightAltitudeBand,
    FlightProperties,
    SatelliteCategory,
    SelectedMapEntity,
    ShipCategory,
    ShipProperties
} from '../types/telemetry';
import { computeFootprintRadiusKm } from './orbital';

function toFiniteNumber(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return null;
}

function toOptionalString(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

export function extractCableLandingPoints(rawDescription: unknown): string[] {
    if (typeof rawDescription !== 'string') return [];
    const match = rawDescription.match(/<b>description:<\/b>\s*(\[[\s\S]*?\])\s*<br>/i);
    if (!match?.[1]) return [];

    try {
        const parsed: unknown = JSON.parse(match[1]);
        if (!Array.isArray(parsed)) return [];
        const seen = new Set<string>();
        const points: string[] = [];
        for (const item of parsed) {
            if (item && typeof item === 'object' && 'name' in item) {
                const name = toOptionalString((item as { name?: unknown }).name);
                if (name && !seen.has(name)) {
                    seen.add(name);
                    points.push(name);
                }
            }
        }
        return points;
    } catch {
        return [];
    }
}

export function sanitizeExternalUrl(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    let candidate = raw.trim();
    if (!candidate) return null;

    const hrefMatch = candidate.match(/href\s*=\s*["']([^"']+)["']/i);
    if (hrefMatch?.[1]) {
        candidate = hrefMatch[1].trim();
    }

    try {
        const url = new URL(candidate);
        if (url.protocol === 'http:' || url.protocol === 'https:') {
            return url.toString();
        }
        return null;
    } catch {
        return null;
    }
}

function categoryFromLayerId(layerId: string): SatelliteCategory {
    switch (layerId) {
        case 'hubble-layer':
            return 'telescope';
        case 'gps-layer':
            return 'gps';
        case 'iridium-layer':
            return 'iridium';
        case 'starlink-layer':
            return 'starlink';
        default:
            return 'station';
    }
}

function isSatelliteCategory(val: unknown): val is SatelliteCategory {
    return (
        val === 'station' ||
        val === 'telescope' ||
        val === 'gps' ||
        val === 'iridium' ||
        val === 'starlink'
    );
}

function isShipCategory(val: unknown): val is ShipCategory {
    return (
        val === 'cargo' ||
        val === 'tanker' ||
        val === 'passenger' ||
        val === 'special' ||
        val === 'other'
    );
}

function isFlightBand(val: unknown): val is FlightAltitudeBand {
    return val === 'low' || val === 'mid' || val === 'high';
}

export function parseInspectableFeature(
    layerId: string,
    rawProps: Record<string, unknown> | null | undefined,
    coords: [number, number]
): SelectedMapEntity | null {
    const props = rawProps ?? {};

    if (layerId === 'flights-layer') {
        const alt = toFiniteNumber(props.altitude);
        const flight: FlightProperties = {
            icao24: toOptionalString(props.icao24) ?? 'unknown',
            callsign: toOptionalString(props.callsign) ?? '',
            country: toOptionalString(props.country),
            altitude: alt,
            altitude_ft: toFiniteNumber(props.altitude_ft),
            altitude_band: isFlightBand(props.altitude_band) ? props.altitude_band : 'mid',
            velocity: toFiniteNumber(props.velocity),
            speed_kts: toFiniteNumber(props.speed_kts),
            heading: toFiniteNumber(props.heading) ?? 0,
            vertical_rate: toFiniteNumber(props.vertical_rate),
            aircraft_type: toOptionalString(props.aircraft_type),
            registration: toOptionalString(props.registration),
            source: toOptionalString(props.source) ?? 'live'
        };
        return { kind: 'flight', coordinates: coords, properties: flight };
    }

    if (layerId === 'ships-layer') {
        const ship: ShipProperties = {
            mmsi: toFiniteNumber(props.mmsi),
            name: toOptionalString(props.name) ?? 'Unknown Vessel',
            callsign: toOptionalString(props.callsign),
            type: toFiniteNumber(props.type) ?? 0,
            category: isShipCategory(props.category) ? props.category : 'other',
            type_label: toOptionalString(props.type_label) ?? 'Vessel',
            speed: toFiniteNumber(props.speed),
            course: toFiniteNumber(props.course) ?? 0,
            heading: toFiniteNumber(props.heading) ?? 0,
            destination: toOptionalString(props.destination) ?? '',
            report_hour_utc: toOptionalString(props.report_hour_utc),
            weather_summary: toOptionalString(props.weather_summary),
            source: toOptionalString(props.source) ?? 'ais'
        };
        return { kind: 'ship', coordinates: coords, properties: ship };
    }

    if (
        layerId === 'iss-layer' ||
        layerId === 'tiangong-layer' ||
        layerId === 'hubble-layer' ||
        layerId === 'gps-layer' ||
        layerId === 'iridium-layer' ||
        layerId === 'starlink-layer'
    ) {
        const altitudeKm = toFiniteNumber(props.altitude_km) ?? 0;
        const category = isSatelliteCategory(props.category)
            ? props.category
            : categoryFromLayerId(layerId);
        const rawId = props.id;
        const id: number | string =
            typeof rawId === 'number' || typeof rawId === 'string' ? rawId : 'unknown';
        const footprintRadius =
            toFiniteNumber(props.footprint_radius_km) ?? computeFootprintRadiusKm(altitudeKm);

        return {
            kind: 'satellite',
            coordinates: coords,
            properties: {
                name: toOptionalString(props.name) ?? `SAT-${id}`,
                id,
                category,
                altitude_km: altitudeKm,
                velocity_kms: toFiniteNumber(props.velocity_kms),
                inclination_deg: toFiniteNumber(props.inclination_deg),
                period_min: toFiniteNumber(props.period_min),
                footprint_radius_km: footprintRadius
            }
        };
    }

    if (layerId === 'earthquakes-layer') {
        return {
            kind: 'earthquake',
            coordinates: coords,
            properties: {
                mag: toFiniteNumber(props.mag) ?? 0,
                place: toOptionalString(props.place) ?? 'Unknown Location',
                time: toFiniteNumber(props.time) ?? 0,
                depth_km: toFiniteNumber(props.depth_km),
                url: sanitizeExternalUrl(props.url),
                tsunami: toFiniteNumber(props.tsunami) ?? 0,
                felt: toFiniteNumber(props.felt),
                magType: toOptionalString(props.magType),
                status: toOptionalString(props.status)
            }
        };
    }

    if (layerId === 'volcanoes-layer') {
        const alertRaw = props.alert_level;
        const alert_level: 'high' | 'medium' | 'low' =
            alertRaw === 'high' || alertRaw === 'medium' || alertRaw === 'low' ? alertRaw : 'low';
        return {
            kind: 'volcano',
            coordinates: coords,
            properties: {
                name: toOptionalString(props.name) ?? 'Unknown Volcano',
                country: toOptionalString(props.country) ?? '',
                region: toOptionalString(props.region) ?? '',
                elevation: toFiniteNumber(props.elevation),
                type: toOptionalString(props.type) ?? 'Volcano',
                status: toOptionalString(props.status) ?? 'Monitored',
                alert_level
            }
        };
    }

    if (layerId === 'wildfires-layer') {
        return {
            kind: 'wildfire',
            coordinates: coords,
            properties: {
                id: toOptionalString(props.id) ?? '',
                title: toOptionalString(props.title) ?? 'Active Wildfire',
                date: toOptionalString(props.date),
                magnitude_value: toFiniteNumber(props.magnitude_value),
                magnitude_unit: toOptionalString(props.magnitude_unit),
                source_id: toOptionalString(props.source_id),
                source_url: sanitizeExternalUrl(props.source_url)
            }
        };
    }

    if (layerId === 'cables-hit-layer' || layerId === 'cables-layer') {
        const id = toOptionalString(props.id) ?? toOptionalString(props.name) ?? '';
        if (!id) return null;
        return {
            kind: 'cable',
            coordinates: coords,
            properties: {
                id,
                name: toOptionalString(props.name) ?? id,
                length: toOptionalString(props.length),
                rfs: toOptionalString(props.rfs),
                owners: toOptionalString(props.owners),
                url: sanitizeExternalUrl(props.url),
                landing_points: extractCableLandingPoints(props.description)
            }
        };
    }

    return null;
}
