import { describe, expect, it } from 'vitest';
import { calculateStardate } from '../src/utils/stardate';

describe('calculateStardate', () => {
    it('returns 0.0 at the 2323-01-01T00:00:00Z epoch', () => {
        expect(calculateStardate(new Date('2323-01-01T00:00:00Z'))).toBe('0.0');
    });

    it('calculates fractional year progress accurately', () => {
        // Non-leap year 2025: 182.5 days is midpoint
        const mid = new Date(Date.UTC(2025, 0, 1) + (365 * 24 * 3600 * 1000) / 2);
        const expected = (1000 * (2025 - 2323) + 500).toFixed(1);
        expect(calculateStardate(mid)).toBe(expected);
    });

    it('increases monotonically with time', () => {
        const early = Number(calculateStardate(new Date('2026-01-15T00:00:00Z')));
        const late = Number(calculateStardate(new Date('2026-12-22T00:00:00Z')));
        expect(late).toBeGreaterThan(early);
    });
});
