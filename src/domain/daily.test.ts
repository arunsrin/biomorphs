// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildStampCalendar,
  computeResearchStreaks,
  getDailyChallenge,
  getUtcDateKey,
  hashDailySeed,
  isValidUtcDateKey,
  shiftUtcDateKey,
} from './index';

describe('daily biome expedition domain logic (Slice 3.3)', () => {
  it('validates real UTC calendar dates and shifts across month/year boundaries', () => {
    expect(isValidUtcDateKey('2026-12-28')).toBe(true);
    expect(isValidUtcDateKey('2024-02-29')).toBe(true);
    expect(isValidUtcDateKey('2026-02-29')).toBe(false);
    expect(isValidUtcDateKey('2026-02-31')).toBe(false);
    expect(isValidUtcDateKey('2026-13-01')).toBe(false);
    expect(isValidUtcDateKey('26-12-28')).toBe(false);
    expect(getUtcDateKey(Date.UTC(2026, 11, 28, 23, 59))).toBe('2026-12-28');
    expect(shiftUtcDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftUtcDateKey('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('produces deterministic daily challenges per UTC date', () => {
    const a = getDailyChallenge('2026-12-28');
    const b = getDailyChallenge('2026-12-28');
    const c = getDailyChallenge('2026-12-29');

    expect(a).toEqual(b);
    expect(hashDailySeed('2026-12-28')).toBeGreaterThan(0);
    expect(a.biomeSeed).toBe('daily-2026-12-28');
    expect(c.seed).not.toBe(a.seed);
    expect(a.targetFitness).toBeGreaterThanOrEqual(80);
    expect(a.targetFitness).toBeLessThanOrEqual(90);
  });

  it('computes active, yesterday-preserved, broken, and longest research streaks', () => {
    expect(
      computeResearchStreaks(['2026-12-26', '2026-12-27', '2026-12-28'], '2026-12-28'),
    ).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      totalCompleted: 3,
      completedToday: true,
    });

    // Yesterday completed, today still open -> preserves active streak
    expect(
      computeResearchStreaks(['2026-12-26', '2026-12-27'], '2026-12-28'),
    ).toEqual({
      currentStreak: 2,
      longestStreak: 2,
      totalCompleted: 2,
      completedToday: false,
    });

    // Gap resets currentStreak to 0 while keeping longestStreak
    expect(
      computeResearchStreaks(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-25'], '2026-12-28'),
    ).toEqual({
      currentStreak: 0,
      longestStreak: 3,
      totalCompleted: 4,
      completedToday: false,
    });
  });

  it('builds a 14-day stamp calendar ordered oldest to newest', () => {
    const cal = buildStampCalendar(['2026-12-20', '2026-12-28'], '2026-12-28', 14);
    expect(cal).toHaveLength(14);
    expect(cal[0]?.dateUtc).toBe('2026-12-15');
    expect(cal[13]?.dateUtc).toBe('2026-12-28');
    expect(cal[13]?.isToday).toBe(true);
    expect(cal[13]?.completed).toBe(true);
    expect(cal.filter((d) => d.completed)).toHaveLength(2);
  });
});
