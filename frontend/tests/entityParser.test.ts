import { describe, expect, it } from 'vitest';
import {
    extractCableLandingPoints,
    parseInspectableFeature,
    sanitizeExternalUrl
} from '../src/utils/entityParser';

const SAMPLE_CABLE_DESC = `<div class="googft-info-window">
<b>id:</b> acs-alaska-oregon-network-akorn<br>
<b>description:</b> [{"latlon":"61.21,-149.85","name":"Anchorage, Alaska, United States"},{"latlon":"43.98,-124.09","name":"Florence, Oregon, United States"},{"latlon":"61.21,-149.85","name":"Anchorage, Alaska, United States"}]<br>
<b>name:</b> ACS Alaska-Oregon Network (AKORN)<br>
</div>`;

describe('entityParser', () => {
    it('extracts and deduplicates submarine cable landing stations safely', () => {
        expect(extractCableLandingPoints(SAMPLE_CABLE_DESC)).toEqual([
            'Anchorage, Alaska, United States',
            'Florence, Oregon, United States'
        ]);
        expect(extractCableLandingPoints('<b>description:</b> [broken json<br>')).toEqual([]);
        expect(extractCableLandingPoints(null)).toEqual([]);
    });

    it('sanitizes external URLs from plain strings and anchor tags', () => {
        expect(sanitizeExternalUrl('https://earthquake.usgs.gov/earthquakes/eventpage/123')).toBe(
            'https://earthquake.usgs.gov/earthquakes/eventpage/123'
        );
        expect(
            sanitizeExternalUrl('<a href="http://www.alaskacommunications.com/" target="_blank">link</a>')
        ).toBe('http://www.alaskacommunications.com/');
        expect(sanitizeExternalUrl('javascript:alert(1)')).toBeNull();
        expect(sanitizeExternalUrl('<a href="javascript:alert(1)">evil</a>')).toBeNull();
        expect(sanitizeExternalUrl('')).toBeNull();
    });

    it('parses earthquake, volcano, cable, satellite, flight, and ship features', () => {
        const eq = parseInspectableFeature(
            'earthquakes-layer',
            {
                mag: 5.4,
                place: '12 km NE of Hilo, Hawaii',
                time: 1797970000000,
                depth_km: 18.2,
                url: 'https://earthquake.usgs.gov/event/1',
                tsunami: 1,
                felt: 42,
                magType: 'ml',
                status: 'reviewed'
            },
            [-155.1, 19.8]
        );
        expect(eq?.kind).toBe('earthquake');
        if (eq?.kind === 'earthquake') {
            expect(eq.properties.mag).toBe(5.4);
            expect(eq.properties.depth_km).toBe(18.2);
            expect(eq.properties.tsunami).toBe(1);
        }

        const volcano = parseInspectableFeature(
            'volcanoes-layer',
            {
                name: 'Kilauea',
                country: 'United States',
                region: 'Hawaii',
                elevation: 1222,
                type: 'Shield',
                status: 'Erupting',
                alert_level: 'high'
            },
            [-155.28, 19.4]
        );
        expect(volcano?.kind).toBe('volcano');

        const cable = parseInspectableFeature(
            'cables-hit-layer',
            {
                id: 'akorn',
                name: 'AKORN',
                length: '3,000 km',
                rfs: 'April 2009',
                owners: 'ACS',
                url: '<a href="https://example.com/akorn">info</a>',
                description: SAMPLE_CABLE_DESC
            },
            [-140, 50]
        );
        expect(cable?.kind).toBe('cable');
        if (cable?.kind === 'cable') {
            expect(cable.properties.url).toBe('https://example.com/akorn');
            expect(cable.properties.landing_points).toHaveLength(2);
        }

        const iss = parseInspectableFeature(
            'iss-layer',
            { name: 'ISS (ZARYA)', id: 25544, altitude_km: 418, velocity_kms: 7.66 },
            [10, 20]
        );
        expect(iss?.kind).toBe('satellite');
        if (iss?.kind === 'satellite') {
            expect(iss.properties.category).toBe('station');
            expect(iss.properties.footprint_radius_km).toBeGreaterThan(2200);
        }

        const hst = parseInspectableFeature(
            'hubble-layer',
            { name: 'HST', id: 20580, altitude_km: 525, velocity_kms: 7.6 },
            [15, 25]
        );
        expect(hst?.kind).toBe('satellite');
        if (hst?.kind === 'satellite') {
            expect(hst.properties.category).toBe('telescope');
        }

        const starlink = parseInspectableFeature(
            'starlink-layer',
            { name: 'STARLINK-1234', id: 55001, altitude_km: 550, category: 'starlink' },
            [-70, 40]
        );
        expect(starlink?.kind).toBe('satellite');
        if (starlink?.kind === 'satellite') {
            expect(starlink.properties.category).toBe('starlink');
        }

        const flight = parseInspectableFeature(
            'flights-layer',
            { icao24: 'abc123', callsign: 'UAL123', altitude_ft: 34000, heading: 90, source: 'opensky' },
            [-73, 40]
        );
        expect(flight?.kind).toBe('flight');

        const ship = parseInspectableFeature(
            'ships-layer',
            { mmsi: 123456789, name: 'MV TEST', category: 'cargo', type_label: 'Cargo', source: 'ais' },
            [20, 58]
        );
        expect(ship?.kind).toBe('ship');

        const wildfire = parseInspectableFeature(
            'wildfires-layer',
            {
                id: 'EONET_123',
                title: 'Pine Ridge Fire, Oregon',
                date: '2026-12-23T12:00:00Z',
                magnitude_value: 2400,
                magnitude_unit: 'acres',
                source_id: 'IRWIN',
                source_url: 'https://irwin.doi.gov/observer/incidents/test'
            },
            [-121.3, 44.1]
        );
        expect(wildfire?.kind).toBe('wildfire');
        if (wildfire?.kind === 'wildfire') {
            expect(wildfire.properties.title).toBe('Pine Ridge Fire, Oregon');
            expect(wildfire.properties.magnitude_value).toBe(2400);
            expect(wildfire.properties.source_url).toBe(
                'https://irwin.doi.gov/observer/incidents/test'
            );
        }
    });
});
