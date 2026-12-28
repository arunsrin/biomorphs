import { act, renderHook, waitFor } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDailyChallenge } from '../domain';
import { apiClient, type AuthUser } from './apiClient';
import { clearDailySnapshot, loadDailySnapshot, saveDailySnapshot } from './dailyStorage';
import { useDailySync } from './useDailySync';

const USER_A: AuthUser = {
  id: 'user-a',
  username: 'alice',
  displayName: 'Alice',
  createdAt: 1,
};

const USER_B: AuthUser = {
  id: 'user-b',
  username: 'bob',
  displayName: 'Bob',
  createdAt: 2,
};

describe('useDailySync regression checks', () => {
  beforeEach(() => {
    clearDailySnapshot();
  });

  afterEach(() => {
    clearDailySnapshot();
    vi.restoreAllMocks();
  });

  it('returns true only on first completion under React 19 StrictMode', () => {
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const challenge = getDailyChallenge('2026-12-28');
    const { result } = renderHook(() => useDailySync({ user: null, todayUtc: '2026-12-28' }), {
      wrapper,
    });

    let firstBelow = true;
    let firstPass = false;
    let secondPass = true;

    act(() => {
      firstBelow = result.current.recordAttempt(challenge.targetFitness - 5, 2);
    });
    expect(firstBelow).toBe(false);

    act(() => {
      firstPass = result.current.recordAttempt(challenge.targetFitness, 5);
    });
    expect(firstPass).toBe(true);

    act(() => {
      secondPass = result.current.recordAttempt(98, 7);
    });
    expect(secondPass).toBe(false);
    expect(result.current.todayRecord?.bestFitness).toBe(98);
    expect(result.current.streaks.completedToday).toBe(true);
  });

  it('hydrates cached account records and persists new offline attempts when initial sync fails', async () => {
    const dec27 = getDailyChallenge('2026-12-27');
    const dec28 = getDailyChallenge('2026-12-28');
    saveDailySnapshot({
      ownerUserId: USER_A.id,
      records: [
        {
          dateUtc: '2026-12-27',
          biomeSeed: dec27.biomeSeed,
          bestFitness: dec27.targetFitness,
          generationsUsed: 6,
          completedAt: Date.UTC(2026, 11, 27, 10, 0),
        },
      ],
    });

    vi.spyOn(apiClient, 'syncDaily').mockRejectedValue(new Error('network down'));

    const { result } = renderHook(
      ({ user }: { user: AuthUser | null }) => useDailySync({ user, todayUtc: '2026-12-28' }),
      { initialProps: { user: USER_A as AuthUser | null } },
    );

    await waitFor(() => {
      expect(result.current.syncState).toBe('error');
    });

    // Cached account record from yesterday must remain visible despite failed sync
    expect(result.current.records).toHaveLength(1);
    expect(result.current.streaks.currentStreak).toBe(1);

    // Offline attempt today must persist under USER_A's ownerUserId
    act(() => {
      result.current.recordAttempt(dec28.targetFitness + 4, 8);
    });

    await waitFor(() => {
      const saved = loadDailySnapshot();
      expect(saved?.ownerUserId).toBe(USER_A.id);
      expect(saved?.records).toHaveLength(2);
      expect(saved?.records.some((r) => r.dateUtc === '2026-12-28' && r.completedAt !== null)).toBe(
        true,
      );
    });
  });

  it('isolates daily progress across logout and account switches', async () => {
    const syncSpy = vi.spyOn(apiClient, 'syncDaily').mockImplementation(async (records) => ({
      mergedCount: records.length,
      records,
    }));

    const dec28 = getDailyChallenge('2026-12-28');
    const { result, rerender } = renderHook(
      ({ user }: { user: AuthUser | null }) => useDailySync({ user, todayUtc: '2026-12-28' }),
      { initialProps: { user: USER_A as AuthUser | null } },
    );

    await waitFor(() => {
      expect(result.current.syncState).toBe('synced');
    });

    act(() => {
      result.current.recordAttempt(dec28.targetFitness, 5);
    });
    expect(result.current.records).toHaveLength(1);

    // Switching to USER_B clears USER_A's records instead of merging them into USER_B
    syncSpy.mockClear();
    rerender({ user: USER_B });
    await waitFor(() => {
      expect(result.current.syncState).toBe('synced');
    });
    expect(result.current.records).toHaveLength(0);
    expect(syncSpy).toHaveBeenCalledWith([]);

    // Logging out resets cleanly to empty guest state
    rerender({ user: null });
    expect(result.current.records).toHaveLength(0);
    expect(result.current.syncState).toBe('local');
  });
});
