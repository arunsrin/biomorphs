import { describe, expect, it, vi } from 'vitest';
import { listUserCodexUnlocks, MAX_CODEX_SYNC_BATCH, parseIncomingCodexUnlocks } from './codex';

describe('worker/codex validation & D1 sync helpers', () => {
  it('accepts valid codex unlocks, deduplicates keeping earliest timestamp, and rejects invalid entries', () => {
    const now = 1_700_000_000_000;
    const ok = parseIncomingCodexUnlocks(
      [
        { entryId: 'mouthpart:mandibles', unlockedAt: 1000 },
        { entryId: 'mouthpart:mandibles', unlockedAt: 500 },
        { entryId: 'concept:convergent-evolution', unlockedAt: 2000 },
      ],
      now,
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.unlocks).toEqual([
        { entryId: 'mouthpart:mandibles', unlockedAt: 500 },
        { entryId: 'concept:convergent-evolution', unlockedAt: 2000 },
      ]);
    }

    expect(parseIncomingCodexUnlocks('not-an-array', now).ok).toBe(false);
    expect(
      parseIncomingCodexUnlocks([{ entryId: 'fake:unknown', unlockedAt: 1000 }], now).ok,
    ).toBe(false);
    expect(
      parseIncomingCodexUnlocks(
        Array.from({ length: MAX_CODEX_SYNC_BATCH + 1 }, () => ({
          entryId: 'eyes:2',
          unlockedAt: 1000,
        })),
        now,
      ).ok,
    ).toBe(false);

    // Future timestamps clamp safely to <= now + 86_400_000
    const future = parseIncomingCodexUnlocks(
      [{ entryId: 'eyes:2', unlockedAt: now + 999_999_999 }],
      now,
    );
    expect(future.ok).toBe(true);
    if (future.ok) {
      expect(future.unlocks[0]?.unlockedAt).toBe(now + 86_400_000);
    }

    // Tiny positive timestamp rounds to >= 1 so D1 listing never drops it
    const tiny = parseIncomingCodexUnlocks([{ entryId: 'eyes:1', unlockedAt: 0.4 }], now);
    expect(tiny.ok).toBe(true);
    if (tiny.ok) {
      expect(tiny.unlocks[0]?.unlockedAt).toBe(1);
    }
  });

  it('filters unknown D1 rows cleanly when listing user codex unlocks', async () => {
    const all = vi.fn().mockResolvedValue({
      results: [
        { user_id: 'u1', entry_id: 'eyes:4', unlocked_at: 1234 },
        { user_id: 'u1', entry_id: 'legacy:removed', unlocked_at: 1000 },
        { user_id: 'u1', entry_id: 'hazard:acidic-smog', unlocked_at: 0 },
      ],
    });
    const bind = vi.fn().mockReturnValue({ all });
    const prepare = vi.fn().mockReturnValue({ bind });
    const mockDb = { prepare } as unknown as D1Database;

    const unlocks = await listUserCodexUnlocks(mockDb, 'u1');
    expect(unlocks).toEqual([{ entryId: 'eyes:4', unlockedAt: 1234 }]);
  });
});
