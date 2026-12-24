import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LAYERS, useDashboardStore } from '../src/store/useDashboardStore';

describe('useDashboardStore', () => {
    beforeEach(() => {
        useDashboardStore.setState({
            mapStyle: 'satellite',
            projection: 'mercator',
            activeScene: null,
            kioskTour: false,
            kioskIntervalSec: 60,
            dayNightMode: false,
            tvMode: false,
            showTicker: true,
            showSpaceWeather: false,
            showLocalSky: false,
            pickingHomeLocation: false,
            homeLocation: null,
            showTimezones: false,
            showDateLine: true,
            layers: { ...DEFAULT_LAYERS },
            clockSettings: {
                showStardate: true,
                use24Hour: false,
                activeTimezones: ['UTC', 'America/New_York'],
                customLabels: {}
            },
            focusLocation: null
        });
    });

    it('updates valid styles and toggles projection', () => {
        useDashboardStore.getState().setMapStyle('dark');
        expect(useDashboardStore.getState().mapStyle).toBe('dark');

        useDashboardStore.getState().toggleProjection();
        expect(useDashboardStore.getState().projection).toBe('globe');
        useDashboardStore.getState().toggleProjection();
        expect(useDashboardStore.getState().projection).toBe('mercator');
    });

    it('auto-enables issTrack when enabling iss', () => {
        expect(useDashboardStore.getState().layers.iss).toBe(false);
        expect(useDashboardStore.getState().layers.issTrack).toBe(false);

        useDashboardStore.getState().toggleLayer('iss');
        expect(useDashboardStore.getState().layers.iss).toBe(true);
        expect(useDashboardStore.getState().layers.issTrack).toBe(true);
    });

    it('syncs night and cityLights when enabling dayNightMode', () => {
        useDashboardStore.setState({
            layers: { ...DEFAULT_LAYERS, night: false, cityLights: false }
        });
        useDashboardStore.getState().toggleDayNightMode();
        const state = useDashboardStore.getState();
        expect(state.dayNightMode).toBe(true);
        expect(state.layers.night).toBe(true);
        expect(state.layers.cityLights).toBe(true);
    });

    it('toggles active timezones cleanly', () => {
        useDashboardStore.getState().toggleTimezone('Europe/London');
        expect(useDashboardStore.getState().clockSettings.activeTimezones).toContain(
            'Europe/London'
        );
        useDashboardStore.getState().toggleTimezone('UTC');
        expect(useDashboardStore.getState().clockSettings.activeTimezones).not.toContain('UTC');
    });

    it('toggles flights and ships layers independently', () => {
        expect(useDashboardStore.getState().layers.flights).toBe(false);
        expect(useDashboardStore.getState().layers.ships).toBe(false);

        useDashboardStore.getState().toggleLayer('flights');
        useDashboardStore.getState().toggleLayer('ships');
        expect(useDashboardStore.getState().layers.flights).toBe(true);
        expect(useDashboardStore.getState().layers.ships).toBe(true);
    });

    it('defaults satFootprints on and hubble off and toggles both cleanly', () => {
        expect(useDashboardStore.getState().layers.hubble).toBe(false);
        expect(useDashboardStore.getState().layers.satFootprints).toBe(true);

        useDashboardStore.getState().toggleLayer('hubble');
        useDashboardStore.getState().toggleLayer('satFootprints');
        expect(useDashboardStore.getState().layers.hubble).toBe(true);
        expect(useDashboardStore.getState().layers.satFootprints).toBe(false);
    });

    it('toggles cloudCover, wildfires, and showSpaceWeather (including URL override)', () => {
        expect(useDashboardStore.getState().layers.cloudCover).toBe(false);
        expect(useDashboardStore.getState().layers.wildfires).toBe(false);
        expect(useDashboardStore.getState().showSpaceWeather).toBe(false);

        useDashboardStore.getState().toggleLayer('cloudCover');
        useDashboardStore.getState().toggleLayer('wildfires');
        useDashboardStore.getState().toggleSpaceWeather();

        expect(useDashboardStore.getState().layers.cloudCover).toBe(true);
        expect(useDashboardStore.getState().layers.wildfires).toBe(true);
        expect(useDashboardStore.getState().showSpaceWeather).toBe(true);

        useDashboardStore.getState().applyUrlOverrides('?spaceweather=0&layers=wildfires,cloudCover');
        expect(useDashboardStore.getState().showSpaceWeather).toBe(false);
        expect(useDashboardStore.getState().layers.wildfires).toBe(true);
        expect(useDashboardStore.getState().layers.cloudCover).toBe(true);
    });

    it('applies zero-touch URL query overrides', () => {
        useDashboardStore
            .getState()
            .applyUrlOverrides(
                '?style=grey&globe=1&daynight=1&tv=1&ticker=0&tzgrid=1&idl=0&layers=iss,sun&tz=UTC,Asia/Tokyo'
            );

        const state = useDashboardStore.getState();
        expect(state.mapStyle).toBe('grey');
        expect(state.projection).toBe('globe');
        expect(state.dayNightMode).toBe(true);
        expect(state.tvMode).toBe(true);
        expect(state.showTicker).toBe(false);
        expect(state.showTimezones).toBe(true);
        expect(state.showDateLine).toBe(false);
        expect(state.layers.iss).toBe(true);
        expect(state.layers.sun).toBe(true);
        expect(state.layers.night).toBe(true);
        expect(state.layers.cityLights).toBe(true);
        expect(state.layers.cables).toBe(false);
        expect(state.clockSettings.activeTimezones).toEqual(['UTC', 'Asia/Tokyo']);
    });

    it('applies scene presets, kiosk auto-tour, home location, and custom timezone labels', () => {
        useDashboardStore.getState().applyScene('orbital');
        let state = useDashboardStore.getState();
        expect(state.activeScene).toBe('orbital');
        expect(state.projection).toBe('globe');
        expect(state.mapStyle).toBe('dark');
        expect(state.showSpaceWeather).toBe(true);
        expect(state.layers.iss).toBe(true);
        expect(state.layers.hubble).toBe(true);
        expect(state.layers.starlink).toBe(true);

        useDashboardStore.getState().setTimezoneLabel('America/Chicago', 'CHI');
        useDashboardStore.getState().toggleTimezone('America/Chicago');
        expect(useDashboardStore.getState().clockSettings.activeTimezones).toContain(
            'America/Chicago'
        );
        expect(useDashboardStore.getState().clockSettings.customLabels?.['America/Chicago']).toBe(
            'CHI'
        );

        useDashboardStore
            .getState()
            .applyUrlOverrides('?scene=geochron&kiosk=1&kioskInterval=45&home=40.71,-74.0,NYC&sky=1');
        state = useDashboardStore.getState();
        expect(state.activeScene).toBe('geochron');
        expect(state.dayNightMode).toBe(true);
        expect(state.kioskTour).toBe(true);
        expect(state.kioskIntervalSec).toBe(45);
        expect(state.homeLocation).toEqual({ lat: 40.71, lon: -74.0, label: 'NYC' });
        expect(state.showLocalSky).toBe(true);
    });
});
