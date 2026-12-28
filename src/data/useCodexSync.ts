import { useCallback, useEffect, useRef, useState } from 'react';
import {
  detectCodexUnlocksForSpecimen,
  detectConvergentEvolution,
  fieldNoteIdToCodexId,
  type BiomorphGenome,
  type CodexEntryId,
  type ConvergentRunCandidate,
  type EcosystemConfig,
  type FieldNoteId,
  type FitnessEvaluation,
} from '../domain';
import { apiClient, type AuthUser } from './apiClient';
import {
  clearCodexSnapshot,
  loadCodexSnapshot,
  mergeCodexUnlocks,
  saveCodexSnapshot,
} from './codexStorage';
import type { CodexUnlockRecord } from './codexTypes';
import { loadSeenFieldNoteIds } from './fieldNotesStorage';

export type CodexSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

interface CodexState {
  ownerUserId: string | null;
  unlocks: CodexUnlockRecord[];
}

function sameUnlockList(
  a: readonly CodexUnlockRecord[],
  b: readonly CodexUnlockRecord[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i]!.entryId !== b[i]!.entryId || a[i]!.unlockedAt !== b[i]!.unlockedAt) {
      return false;
    }
  }
  return true;
}

function collectSeedUnlocks(
  genome: BiomorphGenome,
  ecosystem: EcosystemConfig,
  fitness: FitnessEvaluation,
  seenFieldNotes: ReadonlySet<FieldNoteId>,
  runs: readonly ConvergentRunCandidate[],
): CodexUnlockRecord[] {
  const now = Date.now();
  const ids = new Set<CodexEntryId>(detectCodexUnlocksForSpecimen(genome, ecosystem, fitness));
  for (const noteId of seenFieldNotes) {
    ids.add(fieldNoteIdToCodexId(noteId));
  }
  if (detectConvergentEvolution(runs)) {
    ids.add('concept:convergent-evolution');
  }
  return Array.from(ids).map((entryId) => ({ entryId, unlockedAt: now }));
}

export interface UseCodexSyncInput {
  user: AuthUser | null;
  /** Owner ID of the active lineage/lab props so stale user data cannot leak during switches. */
  sourceOwnerUserId: string | null;
  /** True while the guest session is still on the untouched default Gen 0 specimen. */
  sourceIsFreshDefault: boolean;
  genome: BiomorphGenome;
  ecosystem: EcosystemConfig;
  fitness: FitnessEvaluation;
  seenFieldNotes: ReadonlySet<FieldNoteId>;
  convergentCandidates: readonly ConvergentRunCandidate[];
  paused?: boolean;
}

export function useCodexSync({
  user,
  sourceOwnerUserId,
  sourceIsFreshDefault,
  genome,
  ecosystem,
  fitness,
  seenFieldNotes,
  convergentCandidates,
  paused = false,
}: UseCodexSyncInput): {
  unlocks: CodexUnlockRecord[];
  syncState: CodexSyncStatus;
  recordEntries: (ids: readonly CodexEntryId[]) => void;
} {
  const [codex, setCodex] = useState<CodexState>(() => {
    const saved = loadCodexSnapshot();
    // Never leak a cached account's unlocks into a signed-out guest session.
    const base = saved && saved.ownerUserId == null ? saved.unlocks : [];
    const seeded = collectSeedUnlocks(
      genome,
      ecosystem,
      fitness,
      seenFieldNotes,
      convergentCandidates,
    );
    return {
      ownerUserId: null,
      unlocks: mergeCodexUnlocks(base, seeded),
    };
  });
  const [syncState, setSyncState] = useState<CodexSyncStatus>('local');

  const prevUserIdRef = useRef<string | null>(null);
  const initialSyncDoneRef = useRef<string | null>(null);
  const ackedIdsRef = useRef<Set<string>>(new Set());
  const failedBatchKeyRef = useRef<string | null>(null);
  const syncSeqRef = useRef(0);
  const justResetForUserRef = useRef<string | null | undefined>(undefined);

  const expectedOwnerId = user?.id ?? null;
  const sourceMatchesUser = sourceOwnerUserId === expectedOwnerId;

  const recordEntries = useCallback((ids: readonly CodexEntryId[]) => {
    if (ids.length === 0) return;
    const now = Date.now();
    const incoming: CodexUnlockRecord[] = ids.map((entryId) => ({ entryId, unlockedAt: now }));
    setCodex((prev) => {
      const merged = mergeCodexUnlocks(prev.unlocks, incoming);
      if (sameUnlockList(prev.unlocks, merged)) {
        return prev;
      }
      return { ...prev, unlocks: merged };
    });
  }, []);

  // Automatically discover traits, biome hazards, Field Note concepts, and convergent evolution,
  // strictly guarded so stale props from a previous account never seed into a new session.
  useEffect(() => {
    if (!sourceMatchesUser) return;
    if (justResetForUserRef.current !== undefined && justResetForUserRef.current !== expectedOwnerId) {
      return;
    }
    justResetForUserRef.current = undefined;
    const ids = detectCodexUnlocksForSpecimen(genome, ecosystem, fitness);
    for (const noteId of seenFieldNotes) {
      ids.push(fieldNoteIdToCodexId(noteId));
    }
    if (detectConvergentEvolution(convergentCandidates)) {
      ids.push('concept:convergent-evolution');
    }
    recordEntries(ids);
  }, [
    sourceMatchesUser,
    expectedOwnerId,
    genome,
    ecosystem,
    fitness,
    seenFieldNotes,
    convergentCandidates,
    recordEntries,
  ]);

  // Refresh local unlocks when returning from Biosphere overlay (strictly scoped to current owner).
  useEffect(() => {
    if (paused || !sourceMatchesUser) return;
    const saved = loadCodexSnapshot();
    const fromStorage =
      saved && saved.ownerUserId === expectedOwnerId ? saved.unlocks : [];
    const localNotes = loadSeenFieldNoteIds();
    const fromNotes: CodexUnlockRecord[] = Array.from(localNotes).map((noteId) => ({
      entryId: fieldNoteIdToCodexId(noteId),
      unlockedAt: Date.now(),
    }));
    if (fromStorage.length === 0 && fromNotes.length === 0) return;
    setCodex((prev) => {
      if (prev.ownerUserId !== expectedOwnerId) return prev;
      const merged = mergeCodexUnlocks(prev.unlocks, [...fromStorage, ...fromNotes]);
      if (sameUnlockList(prev.unlocks, merged)) return prev;
      return { ...prev, unlocks: merged };
    });
  }, [paused, sourceMatchesUser, expectedOwnerId]);

  // Persist locally tagged with ownerUserId, without overwriting a signed-in user's cached
  // offline unlocks during unauthenticated initial hydration before /api/auth/me resolves.
  useEffect(() => {
    if (codex.ownerUserId === null) {
      if (sourceIsFreshDefault) return;
      const existing = loadCodexSnapshot();
      if (existing && existing.ownerUserId !== null) return;
    }
    saveCodexSnapshot({
      ownerUserId: codex.ownerUserId,
      unlocks: codex.unlocks,
    });
  }, [codex.ownerUserId, codex.unlocks, sourceIsFreshDefault]);

  // Sync guest/offline unlocks upward on sign-in, pull cloud unlocks, and strictly isolate
  // across logout and account switches without seeding from stale props.
  useEffect(() => {
    const prevUserId = prevUserIdRef.current;

    if (!user) {
      if (prevUserId !== null) {
        syncSeqRef.current += 1;
        prevUserIdRef.current = null;
        initialSyncDoneRef.current = null;
        ackedIdsRef.current.clear();
        failedBatchKeyRef.current = null;
        justResetForUserRef.current = null;
        clearCodexSnapshot();
        setCodex({ ownerUserId: null, unlocks: [] });
      }
      setSyncState('local');
      return;
    }

    const currentUserId = user.id;

    if (
      (prevUserId !== null && prevUserId !== currentUserId) ||
      (codex.ownerUserId !== null && codex.ownerUserId !== currentUserId)
    ) {
      syncSeqRef.current += 1;
      prevUserIdRef.current = currentUserId;
      initialSyncDoneRef.current = null;
      ackedIdsRef.current.clear();
      failedBatchKeyRef.current = null;
      justResetForUserRef.current = currentUserId;
      clearCodexSnapshot();
      setCodex({ ownerUserId: currentUserId, unlocks: [] });
      setSyncState('syncing');
      return;
    }

    prevUserIdRef.current = currentUserId;

    const isInitialSync = initialSyncDoneRef.current !== currentUserId;
    let candidateUnlocks = codex.unlocks;

    if (isInitialSync) {
      const saved = loadCodexSnapshot();
      if (saved && saved.ownerUserId === currentUserId) {
        // Restore same-account offline unlocks captured before reload and push them upward.
        candidateUnlocks = mergeCodexUnlocks(saved.unlocks, candidateUnlocks);
      } else if (saved && saved.ownerUserId !== null && saved.ownerUserId !== currentUserId) {
        // Never leak another account's cached unlocks.
        clearCodexSnapshot();
        candidateUnlocks = [];
      }
    }

    const unacked = candidateUnlocks.filter((item) => !ackedIdsRef.current.has(item.entryId));

    if (!isInitialSync && unacked.length === 0) {
      return;
    }

    const batchKey = `${currentUserId}:${isInitialSync ? 'init' : 'delta'}:${unacked
      .map((u) => u.entryId)
      .sort()
      .join(',')}`;
    if (failedBatchKeyRef.current === batchKey) {
      return;
    }

    let active = true;
    const seq = ++syncSeqRef.current;
    setSyncState('syncing');

    apiClient
      .syncCodex(unacked)
      .then((res) => {
        if (!active || seq !== syncSeqRef.current) return;
        for (const item of unacked) {
          ackedIdsRef.current.add(item.entryId);
        }
        for (const item of res.unlocks) {
          ackedIdsRef.current.add(item.entryId);
        }
        initialSyncDoneRef.current = currentUserId;
        failedBatchKeyRef.current = null;
        setCodex((prev) => {
          if (prev.ownerUserId !== null && prev.ownerUserId !== currentUserId) {
            return prev;
          }
          const merged = mergeCodexUnlocks(
            mergeCodexUnlocks(prev.unlocks, candidateUnlocks),
            res.unlocks,
          );
          if (prev.ownerUserId === currentUserId && sameUnlockList(prev.unlocks, merged)) {
            return prev;
          }
          return { ownerUserId: currentUserId, unlocks: merged };
        });
        setSyncState('synced');
      })
      .catch(() => {
        if (!active || seq !== syncSeqRef.current) return;
        failedBatchKeyRef.current = batchKey;
        setSyncState('error');
      });

    return () => {
      active = false;
    };
  }, [user, codex.unlocks, codex.ownerUserId]);

  return {
    unlocks: codex.unlocks,
    syncState,
    recordEntries,
  };
}
