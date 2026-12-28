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
  genome: BiomorphGenome;
  ecosystem: EcosystemConfig;
  fitness: FitnessEvaluation;
  seenFieldNotes: ReadonlySet<FieldNoteId>;
  convergentCandidates: readonly ConvergentRunCandidate[];
  paused?: boolean;
}

export function useCodexSync({
  user,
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

  const recordEntries = useCallback((ids: readonly CodexEntryId[]) => {
    if (ids.length === 0) return;
    const now = Date.now();
    const incoming: CodexUnlockRecord[] = ids.map((entryId) => ({ entryId, unlockedAt: now }));
    setCodex((prev) => {
      const existingIds = new Set(prev.unlocks.map((u) => u.entryId));
      if (ids.every((id) => existingIds.has(id))) {
        return prev;
      }
      return {
        ...prev,
        unlocks: mergeCodexUnlocks(prev.unlocks, incoming),
      };
    });
  }, []);

  // Automatically discover traits, biome hazards, Field Note concepts, and convergent evolution.
  useEffect(() => {
    const ids = detectCodexUnlocksForSpecimen(genome, ecosystem, fitness);
    for (const noteId of seenFieldNotes) {
      ids.push(fieldNoteIdToCodexId(noteId));
    }
    if (detectConvergentEvolution(convergentCandidates)) {
      ids.push('concept:convergent-evolution');
    }
    recordEntries(ids);
  }, [genome, ecosystem, fitness, seenFieldNotes, convergentCandidates, recordEntries]);

  // Refresh local unlocks when returning from Biosphere overlay.
  useEffect(() => {
    if (paused) return;
    const saved = loadCodexSnapshot();
    const localNotes = loadSeenFieldNoteIds();
    const fromNotes: CodexUnlockRecord[] = Array.from(localNotes).map((noteId) => ({
      entryId: fieldNoteIdToCodexId(noteId),
      unlockedAt: Date.now(),
    }));
    const fromStorage = saved && (saved.ownerUserId == null || saved.ownerUserId === user?.id) ? saved.unlocks : [];
    if (fromStorage.length === 0 && fromNotes.length === 0) return;
    setCodex((prev) => {
      const merged = mergeCodexUnlocks(prev.unlocks, [...fromStorage, ...fromNotes]);
      if (merged.length === prev.unlocks.length) return prev;
      return { ...prev, unlocks: merged };
    });
  }, [paused, user?.id]);

  // Persist locally tagged with ownerUserId.
  useEffect(() => {
    saveCodexSnapshot({
      ownerUserId: codex.ownerUserId,
      unlocks: codex.unlocks,
    });
  }, [codex.ownerUserId, codex.unlocks]);

  // Sync guest unlocks upward on sign-in, pull cloud unlocks, and isolate across logout/account switch.
  useEffect(() => {
    const prevUserId = prevUserIdRef.current;

    if (!user) {
      if (prevUserId !== null) {
        syncSeqRef.current += 1;
        prevUserIdRef.current = null;
        initialSyncDoneRef.current = null;
        ackedIdsRef.current.clear();
        failedBatchKeyRef.current = null;
        clearCodexSnapshot();
        const seeded = collectSeedUnlocks(
          genome,
          ecosystem,
          fitness,
          seenFieldNotes,
          convergentCandidates,
        );
        setCodex({ ownerUserId: null, unlocks: seeded });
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
      clearCodexSnapshot();
      const seeded = collectSeedUnlocks(
        genome,
        ecosystem,
        fitness,
        seenFieldNotes,
        convergentCandidates,
      );
      setCodex({ ownerUserId: currentUserId, unlocks: seeded });
      setSyncState('syncing');
      return;
    }

    prevUserIdRef.current = currentUserId;

    const isInitialSync = initialSyncDoneRef.current !== currentUserId;
    const unacked = codex.unlocks.filter((item) => !ackedIdsRef.current.has(item.entryId));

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
          return {
            ownerUserId: currentUserId,
            unlocks: mergeCodexUnlocks(prev.unlocks, res.unlocks),
          };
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
  }, [user, codex.unlocks, codex.ownerUserId, genome, ecosystem, fitness, seenFieldNotes, convergentCandidates]);

  return {
    unlocks: codex.unlocks,
    syncState,
    recordEntries,
  };
}
