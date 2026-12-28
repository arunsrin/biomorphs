import { describe, expect, it, vi } from 'vitest';
import { getDailyChallenge } from '../src/domain';
import { listDailyLeaderboard, MAX_DAILY_SYNC_BATCH, parseIncomingDailyRecords } from './daily';

describe('worker/daily validation & leaderboard helpers', () => {
  it('validates daily records, overwrites spoofed biomeSeed, and rejects invalid/future dates', () => {
    const dayStart = Date.UTC(2026, 11, 28, 0, 0, 0);
    const now = Date.UTC(2026, 11, 28, 12, 0, 0);
    const challenge = getDailyChallenge('2026-12-28');

    // Spoofed biomeSeed overwritten with authoritative seed; spoofed completedAt stripped below target
    const lowRes = parseIncomingDailyRecords(
      [
        {
          dateUtc: '2026-12-28',
          biomeSeed: 'fake-seed',
          bestFitness: challenge.targetFitness - 5,
          generationsUsed: 4,
          completedAt: now,
        },
      ],
      now,
    );
    expect(lowRes.ok).toBe(true);
    if (lowRes.ok) {
      expect(lowRes.records[0]?.biomeSeed).toBe(challenge.biomeSeed);
      expect(lowRes.records[0]?.completedAt).toBeNull();
    }

    // Backdated completedAt (e.g. 1970-01-01) is clamped to start of dateUtc;
    // future completedAt is clamped to now + 60_000ms.
    const clamped = parseIncomingDailyRecords(
      [
        {
          dateUtc: '2026-12-28',
          biomeSeed: challenge.biomeSeed,
          bestFitness: challenge.targetFitness,
          generationsUsed: 9,
          completedAt: 1,
        },
        {
          dateUtc: '2026-12-27',
          biomeSeed: getDailyChallenge('2026-12-27').biomeSeed,
          bestFitness: 92,
          generationsUsed: 8,
          completedAt: now + 86_400_000,
        },
      ],
      now,
    );
    expect(clamped.ok).toBe(true);
    if (clamped.ok) {
      const dec27 = clamped.records.find((r) => r.dateUtc === '2026-12-27');
      const dec28 = clamped.records.find((r) => r.dateUtc === '2026-12-28');
      expect(dec28?.completedAt).toBe(dayStart);
      expect(dec27?.completedAt).toBe(Date.UTC(2026, 11, 27, 23, 59, 59, 999));
    }

    // Valid completion deduplicates keeping higher fitness (fewer gens breaks ties) and earliest completedAt
    const merged = parseIncomingDailyRecords(
      [
        {
          dateUtc: '2026-12-28',
          biomeSeed: challenge.biomeSeed,
          bestFitness: challenge.targetFitness,
          generationsUsed: 9,
          completedAt: dayStart + 5_000,
        },
        {
          dateUtc: '2026-12-28',
          biomeSeed: challenge.biomeSeed,
          bestFitness: 95,
          generationsUsed: 12,
          completedAt: dayStart + 9_000,
        },
        {
          dateUtc: '2026-12-28',
          biomeSeed: challenge.biomeSeed,
          bestFitness: 95,
          generationsUsed: 7,
          completedAt: dayStart + 12_000,
        },
      ],
      now,
    );
    expect(merged.ok).toBe(true);
    if (merged.ok) {
      expect(merged.records).toEqual([
        {
          dateUtc: '2026-12-28',
          biomeSeed: challenge.biomeSeed,
          bestFitness: 95,
          generationsUsed: 7,
          completedAt: dayStart + 5_000,
        },
      ]);
    }

    // Rejects invalid, pre-2020, and future dates plus oversized batches
    expect(parseIncomingDailyRecords([{ dateUtc: '2026-02-31', bestFitness: 80, generationsUsed: 5 }], now).ok).toBe(false);
    expect(parseIncomingDailyRecords([{ dateUtc: '0050-01-01', bestFitness: 80, generationsUsed: 5 }], now).ok).toBe(false);
    expect(parseIncomingDailyRecords([{ dateUtc: '2026-12-29', bestFitness: 80, generationsUsed: 5 }], now).ok).toBe(false);
    expect(parseIncomingDailyRecords([{ dateUtc: '2099-12-31', bestFitness: 80, generationsUsed: 5 }], now).ok).toBe(false);
    expect(
      parseIncomingDailyRecords(
        Array.from({ length: MAX_DAILY_SYNC_BATCH + 1 }, () => ({
          dateUtc: '2026-12-28',
          bestFitness: 80,
          generationsUsed: 5,
        })),
        now,
      ).ok,
    ).toBe(false);
  });

  it('maps D1 leaderboard rows without exposing user IDs', async () => {
    const all = vi.fn().mockResolvedValue({
      results: [
        {
          username: 'darwin',
          display_name: 'Charles',
          best_fitness: 96,
          generations_used: 8,
          completed_at: 1700000000000,
        },
      ],
    });
    const bind = vi.fn().mockReturnValue({ all });
    const prepare = vi.fn().mockReturnValue({ bind });
    const mockDb = { prepare } as unknown as D1Database;

    const entries = await listDailyLeaderboard(mockDb, '2026-12-28', 10);
    expect(entries).toEqual([
      {
        username: 'darwin',
        displayName: 'Charles',
        bestFitness: 96,
        generationsUsed: 8,
        completedAt: 1700000000000,
      },
    ]);
  });
});
