import { describe, expect, it } from 'vitest';
import {
    AVAILABLE_TIMEZONES,
    computeMeridianOffsetHours,
    formatUtcOffsetLabel,
    getAllIanaTimezones,
    getMilitaryLetter,
    getTimezoneShortLabel,
    isValidIanaTimezone,
    searchTimezones
} from '../src/utils/timezones';

describe('timezones utilities', () => {
    it('exports valid IANA timezone entries', () => {
        expect(AVAILABLE_TIMEZONES.length).toBeGreaterThanOrEqual(6);
        for (const tz of AVAILABLE_TIMEZONES) {
            expect(tz.tz.length).toBeGreaterThan(0);
            expect(tz.label.length).toBeGreaterThan(0);
        }
    });

    it('wraps arbitrary meridian indices into [-12, +11]', () => {
        expect(computeMeridianOffsetHours(0)).toBe(0);
        expect(computeMeridianOffsetHours(11)).toBe(11);
        expect(computeMeridianOffsetHours(12)).toBe(-12);
        expect(computeMeridianOffsetHours(-12)).toBe(-12);
        expect(computeMeridianOffsetHours(24)).toBe(0);
        expect(computeMeridianOffsetHours(-25)).toBe(-1);
    });

    it('maps UTC offsets to NATO/military letters skipping J', () => {
        expect(getMilitaryLetter(0)).toBe('Z');
        expect(getMilitaryLetter(1)).toBe('A');
        expect(getMilitaryLetter(9)).toBe('I');
        expect(getMilitaryLetter(10)).toBe('K');
        expect(getMilitaryLetter(12)).toBe('M');
        expect(getMilitaryLetter(-1)).toBe('N');
        expect(getMilitaryLetter(-12)).toBe('Y');

        for (let offset = -12; offset <= 12; offset++) {
            expect(getMilitaryLetter(offset)).not.toBe('J');
        }
    });

    it('supports full IANA search, validation, custom labels, and UTC offsets', () => {
        const all = getAllIanaTimezones();
        expect(all.length).toBeGreaterThan(30);
        expect(all[0]).toBe('UTC');

        expect(isValidIanaTimezone('America/Chicago')).toBe(true);
        expect(isValidIanaTimezone('Invalid/Not_A_Zone')).toBe(false);

        const chicago = searchTimezones('chicago', 10);
        expect(chicago).toContain('America/Chicago');

        expect(getTimezoneShortLabel('America/Chicago')).toBe('Chicago');
        expect(getTimezoneShortLabel('America/Chicago', { 'America/Chicago': 'CHI' })).toBe('CHI');
        expect(getTimezoneShortLabel('America/New_York')).toBe('NYC');
        expect(formatUtcOffsetLabel('UTC')).toBe('UTC+0');
    });
});
