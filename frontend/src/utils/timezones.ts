import type { TimezoneOption } from '../types/telemetry';

export const AVAILABLE_TIMEZONES: TimezoneOption[] = [
    { tz: 'UTC', label: 'UTC' },
    { tz: 'America/New_York', label: 'NYC' },
    { tz: 'America/Los_Angeles', label: 'LAX' },
    { tz: 'Europe/London', label: 'LON' },
    { tz: 'Asia/Tokyo', label: 'TYO' },
    { tz: 'Australia/Sydney', label: 'SYD' }
];

const PRESET_LABELS = new Map<string, string>(AVAILABLE_TIMEZONES.map((t) => [t.tz, t.label]));

const FALLBACK_IANA_TIMEZONES: readonly string[] = [
    'UTC',
    'Pacific/Honolulu',
    'America/Anchorage',
    'America/Los_Angeles',
    'America/Denver',
    'America/Phoenix',
    'America/Chicago',
    'America/New_York',
    'America/Toronto',
    'America/Mexico_City',
    'America/Bogota',
    'America/Sao_Paulo',
    'America/Argentina/Buenos_Aires',
    'Atlantic/Reykjavik',
    'Europe/London',
    'Europe/Dublin',
    'Europe/Lisbon',
    'Europe/Paris',
    'Europe/Berlin',
    'Europe/Madrid',
    'Europe/Rome',
    'Europe/Stockholm',
    'Europe/Athens',
    'Europe/Helsinki',
    'Europe/Istanbul',
    'Africa/Cairo',
    'Africa/Johannesburg',
    'Africa/Nairobi',
    'Asia/Dubai',
    'Asia/Karachi',
    'Asia/Kolkata',
    'Asia/Bangkok',
    'Asia/Singapore',
    'Asia/Hong_Kong',
    'Asia/Shanghai',
    'Asia/Seoul',
    'Asia/Tokyo',
    'Australia/Perth',
    'Australia/Sydney',
    'Pacific/Auckland'
];

const MILITARY_LETTERS: readonly string[] = [
    'Y', 'X', 'W', 'V', 'U', 'T', 'S', 'R', 'Q', 'P', 'O', 'N',
    'Z',
    'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'M'
];

let cachedIanaList: string[] | null = null;
const validTzCache = new Map<string, boolean>();

/**
 * Returns the full IANA timezone list from Intl.supportedValuesOf('timeZone'),
 * always including 'UTC' first, with a curated fallback for older runtimes.
 */
export function getAllIanaTimezones(): string[] {
    if (cachedIanaList) return cachedIanaList;

    try {
        const intlWithSupported = Intl as typeof Intl & {
            supportedValuesOf?: (key: string) => string[];
        };
        if (typeof intlWithSupported.supportedValuesOf === 'function') {
            const raw = intlWithSupported.supportedValuesOf('timeZone');
            const dedup = new Set<string>(['UTC']);
            for (const tz of raw) {
                dedup.add(tz);
            }
            cachedIanaList = Array.from(dedup);
            return cachedIanaList;
        }
    } catch {
        // Fall through to static list
    }

    cachedIanaList = [...FALLBACK_IANA_TIMEZONES];
    return cachedIanaList;
}

export function isValidIanaTimezone(tz: string): boolean {
    if (!tz || typeof tz !== 'string') return false;
    const cached = validTzCache.get(tz);
    if (cached !== undefined) return cached;

    try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
        validTzCache.set(tz, true);
        return true;
    } catch {
        validTzCache.set(tz, false);
        return false;
    }
}

export function getTimezoneShortLabel(
    tz: string,
    customLabels?: Record<string, string>
): string {
    const custom = customLabels?.[tz]?.trim();
    if (custom) return custom;

    const preset = PRESET_LABELS.get(tz);
    if (preset) return preset;

    const parts = tz.split('/');
    const city = parts[parts.length - 1] || tz;
    return city.replace(/_/g, ' ');
}

export function formatUtcOffsetLabel(tz: string, now: Date = new Date()): string {
    if (tz === 'UTC' || tz === 'Etc/UTC') return 'UTC+0';
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            timeZoneName: 'shortOffset'
        }).formatToParts(now);
        const raw = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
        if (raw.startsWith('GMT')) {
            return raw === 'GMT' ? 'UTC+0' : raw.replace('GMT', 'UTC');
        }
        return raw || 'UTC';
    } catch {
        return 'UTC';
    }
}

export function searchTimezones(query: string, limit = 12): string[] {
    const q = query.trim().toLowerCase();
    const all = getAllIanaTimezones();
    if (!q) {
        return AVAILABLE_TIMEZONES.map((t) => t.tz).slice(0, limit);
    }

    const qUnderscore = q.replace(/\s+/g, '_');
    const results: string[] = [];
    for (const tz of all) {
        const lower = tz.toLowerCase();
        const presetCode = PRESET_LABELS.get(tz)?.toLowerCase() ?? '';
        const city = (lower.split('/').pop() ?? '').replace(/_/g, ' ');
        if (
            lower.includes(q) ||
            lower.includes(qUnderscore) ||
            city.includes(q) ||
            presetCode === q
        ) {
            results.push(tz);
            if (results.length >= limit) break;
        }
    }
    return results;
}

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
