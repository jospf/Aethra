import type { FeatureCollection } from 'geojson';
import { describe, expect, it } from 'vitest';
import type { SpaceWeatherState } from '../src/types/telemetry';
import { extractSevereAlerts } from '../src/utils/alerts';

const NOW = Date.parse('2026-12-23T18:00:00Z');

function makeSpaceWeather(overrides: Partial<SpaceWeatherState> = {}): SpaceWeatherState {
    return {
        kpIndex: 2.3,
        solarWindSpeed: 390,
        bt: 5.2,
        bzGsm: 1.0,
        solarFlare: 'C1.2',
        xrayFlux: 1.2e-6,
        geomagneticStormLevel: 'Nominal',
        isSimulated: false,
        kpHistory: [],
        xrayHistory: [],
        solarDiskUrls: {},
        updatedAt: '2026-12-23T18:00:00Z',
        loading: false,
        error: null,
        ...overrides
    };
}

describe('extractSevereAlerts', () => {
    it('flags recent M6+ quakes and tsunami advisories while ignoring stale or minor quakes', () => {
        const quakes: FeatureCollection = {
            type: 'FeatureCollection',
            features: [
                {
                    type: 'Feature',
                    id: 'minor',
                    geometry: { type: 'Point', coordinates: [-155.1, 19.4] },
                    properties: { mag: 4.9, place: 'Hawaii', time: NOW - 3600_000, tsunami: 0 }
                },
                {
                    type: 'Feature',
                    id: 'stale',
                    geometry: { type: 'Point', coordinates: [140.0, 35.0] },
                    properties: { mag: 7.2, place: 'Old Quake', time: NOW - 60 * 3600_000, tsunami: 0 }
                },
                {
                    type: 'Feature',
                    id: 'major',
                    geometry: { type: 'Point', coordinates: [-71.5, -33.0] },
                    properties: { mag: 6.4, place: 'Offshore Chile', time: NOW - 2 * 3600_000, tsunami: 0 }
                },
                {
                    type: 'Feature',
                    id: 'tsunami',
                    geometry: { type: 'Point', coordinates: [142.3, 38.3] },
                    properties: { mag: 7.1, place: 'Honshu, Japan', time: NOW - 1800_000, tsunami: 1 }
                }
            ]
        };

        const alerts = extractSevereAlerts(quakes, makeSpaceWeather(), NOW);
        expect(alerts).toHaveLength(2);
        // Critical tsunami alert sorted first
        expect(alerts[0].category).toBe('tsunami');
        expect(alerts[0].severity).toBe('critical');
        expect(alerts[0].coordinates).toEqual([142.3, 38.3]);
        expect(alerts[1].category).toBe('earthquake');
        expect(alerts[1].severity).toBe('warning');
    });

    it('flags live G3+ geomagnetic storms and X-class flares, ignoring simulated telemetry', () => {
        const storm = makeSpaceWeather({
            kpIndex: 7.67,
            geomagneticStormLevel: 'G3 Strong',
            bzGsm: -11.4,
            solarFlare: 'X2.4'
        });
        const alerts = extractSevereAlerts(null, storm, NOW);
        expect(alerts).toHaveLength(2);
        expect(alerts[0].category).toBe('flare');
        expect(alerts[0].severity).toBe('critical');
        expect(alerts[1].category).toBe('geomagnetic');
        expect(alerts[1].severity).toBe('warning');

        const simulated = makeSpaceWeather({
            kpIndex: 8.5,
            solarFlare: 'X5.0',
            isSimulated: true
        });
        expect(extractSevereAlerts(null, simulated, NOW)).toEqual([]);
    });
});
