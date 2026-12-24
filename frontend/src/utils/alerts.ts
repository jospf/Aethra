import type { FeatureCollection } from 'geojson';
import type { SpaceWeatherState } from '../types/telemetry';

export type SevereAlertSeverity = 'critical' | 'warning';
export type SevereAlertCategory = 'earthquake' | 'tsunami' | 'geomagnetic' | 'flare';

export interface SevereAlert {
    id: string;
    severity: SevereAlertSeverity;
    category: SevereAlertCategory;
    title: string;
    detail: string;
    coordinates?: [number, number];
}

const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

export function extractSevereAlerts(
    earthquakeData: FeatureCollection | null,
    spaceWeather: SpaceWeatherState | null,
    nowMs: number = Date.now()
): SevereAlert[] {
    const alerts: SevereAlert[] = [];
    const cutoff = nowMs - FORTY_EIGHT_HOURS_MS;

    if (earthquakeData?.features) {
        for (const f of earthquakeData.features) {
            const props = (f.properties ?? {}) as Record<string, unknown>;
            const mag = typeof props.mag === 'number' ? props.mag : Number(props.mag ?? 0);
            const time = typeof props.time === 'number' ? props.time : Number(props.time ?? 0);
            const tsunami = Number(props.tsunami ?? 0) === 1;
            if (!Number.isFinite(time) || time < cutoff) continue;
            if (!tsunami && (!Number.isFinite(mag) || mag < 6.0)) continue;

            const place =
                typeof props.place === 'string' && props.place.trim()
                    ? props.place.trim()
                    : 'Unknown Region';
            const coords: [number, number] | undefined =
                f.geometry && f.geometry.type === 'Point' && f.geometry.coordinates.length >= 2
                    ? [f.geometry.coordinates[0], f.geometry.coordinates[1]]
                    : undefined;

            const id = String(f.id ?? `${time}-${mag.toFixed(1)}`);
            alerts.push({
                id: `eq-${id}`,
                severity: tsunami || mag >= 7.0 ? 'critical' : 'warning',
                category: tsunami ? 'tsunami' : 'earthquake',
                title: tsunami ? `TSUNAMI ADVISORY • M${mag.toFixed(1)}` : `MAJOR QUAKE • M${mag.toFixed(1)}`,
                detail: place,
                coordinates: coords
            });
        }
    }

    if (spaceWeather && !spaceWeather.loading && !spaceWeather.isSimulated) {
        if (spaceWeather.kpIndex != null && spaceWeather.kpIndex >= 7.0) {
            const kp = spaceWeather.kpIndex;
            alerts.push({
                id: `sw-kp-${Math.floor(kp)}`,
                severity: kp >= 8.0 ? 'critical' : 'warning',
                category: 'geomagnetic',
                title: `GEOMAGNETIC STORM • ${spaceWeather.geomagneticStormLevel.toUpperCase()}`,
                detail: `Planetary Kp ${kp.toFixed(2)}${spaceWeather.bzGsm != null ? ` • Bz ${spaceWeather.bzGsm} nT` : ''}`
            });
        }

        if (spaceWeather.solarFlare && spaceWeather.solarFlare.toUpperCase().startsWith('X')) {
            alerts.push({
                id: `sw-flare-${spaceWeather.solarFlare.toUpperCase()}`,
                severity: 'critical',
                category: 'flare',
                title: `X-CLASS SOLAR FLARE • ${spaceWeather.solarFlare.toUpperCase()}`,
                detail: 'NOAA GOES X-ray radio blackout alert'
            });
        }
    }

    alerts.sort((a, b) => {
        if (a.severity === b.severity) return 0;
        return a.severity === 'critical' ? -1 : 1;
    });

    return alerts.slice(0, 3);
}
