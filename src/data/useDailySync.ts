import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildStampCalendar,
  computeResearchStreaks,
  getDailyChallenge,
  getUtcDateKey,
  type DailyChallenge,
  type ResearchStreakSummary,
  type StampCalendarDay,
} from '../domain';
import { apiClient, type AuthUser } from './apiClient';
import {
  clearDailySnapshot,
  loadDailySnapshot,
  saveDailySnapshot,
} from './dailyStorage';
import type { DailyProgressRecord } from './dailyTypes';
import { mergeDailyRecords, sameDailyRecordList } from './dailyUtils';

export type DailySyncStatus = 'local' | 'syncing' | 'synced' | 'error';

interface DailyState {
  ownerUserId: string | null;
  records: DailyProgressRecord[];
}

export interface UseDailySyncInput {
  user: AuthUser | null;
  todayUtc?: string;
}

export function useDailySync({ user, todayUtc }: UseDailySyncInput): {
  todayKey: string;
  challenge: DailyChallenge;
  records: DailyProgressRecord[];
  todayRecord: DailyProgressRecord | null;
  streaks: ResearchStreakSummary;
  calendar: StampCalendarDay[];
  syncState: DailySyncStatus;
  recordAttempt: (bestFitness: number, generationsUsed: number) => boolean;
} {
  const todayKey = todayUtc ?? getUtcDateKey();
  const challenge = useMemo(() => getDailyChallenge(todayKey), [todayKey]);

  const [daily, setDaily] = useState<DailyState>(() => {
    const saved = loadDailySnapshot();
    // Never leak a cached account's daily history into a signed-out guest session.
    return {
      ownerUserId: null,
      records: saved && saved.ownerUserId == null ? saved.records : [],
    };
  });
  const [dirty, setDirty] = useState(false);
  const [syncState, setSyncState] = useState<DailySyncStatus>('local');

  const dailyRef = useRef<DailyState>(daily);
  const prevUserIdRef = useRef<string | null>(null);
  const initialSyncDoneRef = useRef<string | null>(null);
  const ackedSignaturesRef = useRef<Map<string, string>>(new Map());
  const failedBatchKeyRef = useRef<string | null>(null);
  const inFlightBatchKeyRef = useRef<string | null>(null);
  const syncSeqRef = useRef(0);

  const recordSignature = (r: DailyProgressRecord) =>
    `${r.bestFitness}|${r.generationsUsed}|${r.completedAt ?? ''}`;

  const recordAttempt = useCallback(
    (bestFitness: number, generationsUsed: number): boolean => {
      const clampedFit = Math.min(100, Math.max(10, Math.round(bestFitness)));
      const clampedGens = Math.min(100_000, Math.max(0, Math.round(generationsUsed)));
      const now = Date.now();
      const meetsGoal = clampedFit >= challenge.targetFitness;

      // Compute newlyCompleted synchronously from dailyRef so React 19 queued/StrictMode
      // state updaters remain strictly pure and callers always get the accurate result.
      const current = dailyRef.current;
      const prevToday = current.records.find((r) => r.dateUtc === challenge.dateUtc) ?? null;
      const newlyCompleted = meetsGoal && (!prevToday || prevToday.completedAt === null);

      const incoming: DailyProgressRecord = {
        dateUtc: challenge.dateUtc,
        biomeSeed: challenge.biomeSeed,
        bestFitness: clampedFit,
        generationsUsed: clampedGens,
        completedAt: meetsGoal ? now : null,
      };
      const mergedCurrent = mergeDailyRecords(current.records, [incoming]);
      if (!sameDailyRecordList(current.records, mergedCurrent)) {
        dailyRef.current = { ...current, records: mergedCurrent };
      }

      setDirty(true);
      setDaily((prev) => {
        const merged = mergeDailyRecords(prev.records, [incoming]);
        if (sameDailyRecordList(prev.records, merged)) {
          return prev;
        }
        return { ...prev, records: merged };
      });

      return newlyCompleted;
    },
    [challenge],
  );

  // Persist locally tagged with ownerUserId, without overwriting a signed-in user's
  // cached offline history before /api/auth/me resolves on reload.
  useEffect(() => {
    if (daily.ownerUserId === null) {
      if (!dirty) return;
      const existing = loadDailySnapshot();
      if (existing && existing.ownerUserId !== null) return;
    }
    saveDailySnapshot({
      ownerUserId: daily.ownerUserId,
      records: daily.records,
    });
  }, [daily.ownerUserId, daily.records, dirty]);

  // Sync guest/offline progress upward on login, pull cloud progress, and isolate
  // strictly across logout and account switches.
  useEffect(() => {
    const prevUserId = prevUserIdRef.current;

    if (!user) {
      if (prevUserId !== null) {
        syncSeqRef.current += 1;
        prevUserIdRef.current = null;
        initialSyncDoneRef.current = null;
        ackedSignaturesRef.current.clear();
        failedBatchKeyRef.current = null;
        inFlightBatchKeyRef.current = null;
        clearDailySnapshot();
        const resetState: DailyState = { ownerUserId: null, records: [] };
        dailyRef.current = resetState;
        setDirty(false);
        setDaily(resetState);
      }
      setSyncState('local');
      return;
    }

    const currentUserId = user.id;

    if (
      (prevUserId !== null && prevUserId !== currentUserId) ||
      (daily.ownerUserId !== null && daily.ownerUserId !== currentUserId)
    ) {
      syncSeqRef.current += 1;
      prevUserIdRef.current = currentUserId;
      initialSyncDoneRef.current = null;
      ackedSignaturesRef.current.clear();
      failedBatchKeyRef.current = null;
      inFlightBatchKeyRef.current = null;
      clearDailySnapshot();
      const switchedState: DailyState = { ownerUserId: currentUserId, records: [] };
      dailyRef.current = switchedState;
      setDirty(false);
      setDaily(switchedState);
      setSyncState('syncing');
      return;
    }

    prevUserIdRef.current = currentUserId;

    const isInitialSync = initialSyncDoneRef.current !== currentUserId;
    let candidateRecords = daily.records;

    if (isInitialSync) {
      const saved = loadDailySnapshot();
      if (saved && saved.ownerUserId === currentUserId) {
        candidateRecords = mergeDailyRecords(saved.records, candidateRecords);
        // Immediately hydrate cached same-account records into state/ref so offline
        // reloads display progress and allow new offline attempts to persist safely.
        if (
          daily.ownerUserId !== currentUserId ||
          !sameDailyRecordList(daily.records, candidateRecords)
        ) {
          const hydratedState: DailyState = {
            ownerUserId: currentUserId,
            records: candidateRecords,
          };
          dailyRef.current = hydratedState;
          setDaily((prev) => {
            if (prev.ownerUserId !== null && prev.ownerUserId !== currentUserId) {
              return prev;
            }
            const merged = mergeDailyRecords(saved.records, prev.records);
            if (prev.ownerUserId === currentUserId && sameDailyRecordList(prev.records, merged)) {
              return prev;
            }
            return { ownerUserId: currentUserId, records: merged };
          });
          setSyncState('syncing');
          return;
        }
      } else if (saved && saved.ownerUserId !== null && saved.ownerUserId !== currentUserId) {
        clearDailySnapshot();
        candidateRecords = [];
      }
    }

    const unacked = candidateRecords.filter(
      (r) => ackedSignaturesRef.current.get(r.dateUtc) !== recordSignature(r),
    );

    if (!isInitialSync && unacked.length === 0) {
      return;
    }

    const batchKey = `${currentUserId}:${isInitialSync ? 'init' : 'delta'}:${unacked
      .map((r) => `${r.dateUtc}:${recordSignature(r)}`)
      .join(',')}`;
    if (failedBatchKeyRef.current === batchKey || inFlightBatchKeyRef.current === batchKey) {
      return;
    }

    let active = true;
    const seq = ++syncSeqRef.current;
    inFlightBatchKeyRef.current = batchKey;
    setSyncState('syncing');

    apiClient
      .syncDaily(unacked)
      .then((res) => {
        if (!active || seq !== syncSeqRef.current) return;
        inFlightBatchKeyRef.current = null;
        for (const r of unacked) {
          ackedSignaturesRef.current.set(r.dateUtc, recordSignature(r));
        }
        for (const r of res.records) {
          ackedSignaturesRef.current.set(r.dateUtc, recordSignature(r));
        }
        initialSyncDoneRef.current = currentUserId;
        failedBatchKeyRef.current = null;
        const latestCurrent = dailyRef.current;
        if (latestCurrent.ownerUserId === null || latestCurrent.ownerUserId === currentUserId) {
          const mergedRef = mergeDailyRecords(
            mergeDailyRecords(latestCurrent.records, candidateRecords),
            res.records,
          );
          dailyRef.current = { ownerUserId: currentUserId, records: mergedRef };
        }
        setDaily((prev) => {
          if (prev.ownerUserId !== null && prev.ownerUserId !== currentUserId) {
            return prev;
          }
          const merged = mergeDailyRecords(
            mergeDailyRecords(prev.records, candidateRecords),
            res.records,
          );
          if (prev.ownerUserId === currentUserId && sameDailyRecordList(prev.records, merged)) {
            return prev;
          }
          return { ownerUserId: currentUserId, records: merged };
        });
        setSyncState('synced');
      })
      .catch(() => {
        if (!active || seq !== syncSeqRef.current) return;
        inFlightBatchKeyRef.current = null;
        failedBatchKeyRef.current = batchKey;
        setSyncState('error');
      });

    return () => {
      active = false;
      if (inFlightBatchKeyRef.current === batchKey) {
        inFlightBatchKeyRef.current = null;
      }
    };
  }, [user, daily.records, daily.ownerUserId]);

  const todayRecord = useMemo(
    () => daily.records.find((r) => r.dateUtc === challenge.dateUtc) ?? null,
    [daily.records, challenge.dateUtc],
  );

  const completedDates = useMemo(
    () => daily.records.filter((r) => r.completedAt !== null).map((r) => r.dateUtc),
    [daily.records],
  );

  const streaks = useMemo(
    () => computeResearchStreaks(completedDates, challenge.dateUtc),
    [completedDates, challenge.dateUtc],
  );

  const calendar = useMemo(
    () => buildStampCalendar(completedDates, challenge.dateUtc, 14),
    [completedDates, challenge.dateUtc],
  );

  return useMemo(
    () => ({
      todayKey: challenge.dateUtc,
      challenge,
      records: daily.records,
      todayRecord,
      streaks,
      calendar,
      syncState,
      recordAttempt,
    }),
    [challenge, daily.records, todayRecord, streaks, calendar, syncState, recordAttempt],
  );
}
