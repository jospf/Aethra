import type { TimezoneOption } from '../types/telemetry';

export const AVAILABLE_TIMEZONES: TimezoneOption[] = [
    { tz: 'UTC', label: 'UTC' },
    { tz: 'America/New_York', label: 'NYC' },
    { tz: 'America/Los_Angeles', label: 'LAX' },
    { tz: 'Europe/London', label: 'LON' },
    { tz: 'Asia/Tokyo', label: 'TYO' },
    { tz: 'Australia/Sydney', label: 'SYD' }
];

const MILITARY_LETTERS: readonly string[] = [
    'Y', 'X', 'W', 'V', 'U', 'T', 'S', 'R', 'Q', 'P', 'O', 'N',
    'Z',
    'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'M'
];

/**
 * Wraps an arbitrary 15° meridian index `n` into a UTC offset in [-12, +11].
 */
export function computeMeridianOffsetHours(n: number): number {
    return ((((n + 12) % 24) + 24) % 24) - 12;
}

/**
 * Returns the NATO/military timezone letter for an integer UTC offset in [-12, +12].
 * Note: 'J' is intentionally omitted per military convention.
 */
export function getMilitaryLetter(offsetHours: number): string {
    const idx = Math.round(offsetHours) + 12;
    return MILITARY_LETTERS[idx] ?? 'Z';
}
