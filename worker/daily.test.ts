import { describe, expect, it, vi } from 'vitest';
import { getDailyChallenge } from '../src/domain';
import { listDailyLeaderboard, MAX_DAILY_SYNC_BATCH, parseIncomingDailyRecords } from './daily';

describe('worker/daily validation & leaderboard helpers', () => {
  it('validates daily records, overwrites spoofed biomeSeed, and rejects invalid completions', () => {
    const now = 1_700_000_000_000;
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

    // Valid completion deduplicates keeping higher fitness and earliest completedAt
    const merged = parseIncomingDailyRecords(
      [
        {
          dateUtc: '2026-12-28',
          biomeSeed: challenge.biomeSeed,
          bestFitness: challenge.targetFitness,
          generationsUsed: 9,
          completedAt: 2000,
        },
        {
          dateUtc: '2026-12-28',
          biomeSeed: challenge.biomeSeed,
          bestFitness: 95,
          generationsUsed: 12,
          completedAt: 5000,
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
          generationsUsed: 12,
          completedAt: 2000,
        },
      ]);
    }

    // Rejects invalid dates and oversized batches
    expect(parseIncomingDailyRecords([{ dateUtc: '2026-02-31', bestFitness: 80, generationsUsed: 5 }]).ok).toBe(false);
    expect(
      parseIncomingDailyRecords(
        Array.from({ length: MAX_DAILY_SYNC_BATCH + 1 }, () => ({
          dateUtc: '2026-12-28',
          bestFitness: 80,
          generationsUsed: 5,
        })),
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
