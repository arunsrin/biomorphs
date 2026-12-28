import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  calculateFitness,
  clampGenome,
  cloneGenome,
  type BiomorphGenome,
  type EcosystemConfig,
} from '../domain';
import { apiClient, type AuthUser } from './apiClient';
import {
  clearVaultSnapshot,
  loadVaultSnapshot,
  saveVaultSnapshot,
} from './vaultStorage';
import type { VaultEntry } from './vaultTypes';
import {
  mergeVaultEntries,
  normalizeVaultName,
  specimenRecordToVaultEntry,
} from './vaultUtils';

export type VaultSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

interface VaultState {
  ownerUserId: string | null;
  entries: VaultEntry[];
}

export interface SaveVaultInput {
  name: string;
  genome: BiomorphGenome;
  biome: EcosystemConfig;
  generation: number;
  parentSpecimenId?: string | null;
}

export interface VaultActionResult {
  ok: boolean;
  entry?: VaultEntry;
  error?: string;
}

function createLocalVaultId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `local_${crypto.randomUUID()}`;
  }
  return `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function sameVaultEntryList(a: readonly VaultEntry[], b: readonly VaultEntry[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    if (
      x.id !== y.id ||
      x.name !== y.name ||
      x.updatedAt !== y.updatedAt ||
      x.localOnly !== y.localOnly
    ) {
      return false;
    }
  }
  return true;
}

export function useVaultSync({ user }: { user: AuthUser | null }) {
  const [vault, setVault] = useState<VaultState>(() => {
    const saved = loadVaultSnapshot();
    // Never leak a cached account's Cryo-Vault into a guest session.
    return {
      ownerUserId: null,
      entries: saved && saved.ownerUserId === null ? saved.entries : [],
    };
  });
  const [dirty, setDirty] = useState(false);
  const [syncState, setSyncState] = useState<VaultSyncStatus>('local');

  const vaultRef = useRef<VaultState>(vault);
  const prevUserIdRef = useRef<string | null>(null);
  const initialSyncDoneRef = useRef<string | null>(null);
  const syncSeqRef = useRef(0);
  const uploadingIdsRef = useRef<Set<string>>(new Set());

  // Persist locally tagged with ownerUserId, without overwriting a signed-in user's
  // cached vault before /api/auth/me resolves on reload.
  useEffect(() => {
    if (vault.ownerUserId === null) {
      if (!dirty) return;
      const existing = loadVaultSnapshot();
      if (existing && existing.ownerUserId !== null) return;
    }
    saveVaultSnapshot({
      ownerUserId: vault.ownerUserId,
      entries: vault.entries,
    });
  }, [vault.ownerUserId, vault.entries, dirty]);

  // Isolate strictly across logout/switch, hydrate cached same-account entries immediately,
  // pull cloud specimens, and upload any local-only guest/offline saves once.
  // Deliberately omits vault.entries from deps so concurrent mutations never cancel/duplicate
  // an in-flight initial upload.
  useEffect(() => {
    const prevUserId = prevUserIdRef.current;

    if (!user) {
      if (prevUserId !== null) {
        syncSeqRef.current += 1;
        prevUserIdRef.current = null;
        initialSyncDoneRef.current = null;
        uploadingIdsRef.current.clear();
        clearVaultSnapshot();
        const resetState: VaultState = { ownerUserId: null, entries: [] };
        vaultRef.current = resetState;
        setDirty(false);
        setVault(resetState);
      }
      setSyncState('local');
      return;
    }

    const currentUserId = user.id;

    if (
      (prevUserId !== null && prevUserId !== currentUserId) ||
      (vault.ownerUserId !== null && vault.ownerUserId !== currentUserId)
    ) {
      syncSeqRef.current += 1;
      prevUserIdRef.current = currentUserId;
      initialSyncDoneRef.current = null;
      uploadingIdsRef.current.clear();
      clearVaultSnapshot();
      const switchedState: VaultState = { ownerUserId: currentUserId, entries: [] };
      vaultRef.current = switchedState;
      setDirty(false);
      setVault(switchedState);
      setSyncState('syncing');
      return;
    }

    prevUserIdRef.current = currentUserId;

    if (initialSyncDoneRef.current === currentUserId) {
      return;
    }

    const saved = loadVaultSnapshot();
    if (saved && saved.ownerUserId === currentUserId) {
      const mergedCached = mergeVaultEntries(vaultRef.current.entries, saved.entries);
      if (
        vault.ownerUserId !== currentUserId ||
        !sameVaultEntryList(vaultRef.current.entries, mergedCached)
      ) {
        const hydrated: VaultState = { ownerUserId: currentUserId, entries: mergedCached };
        vaultRef.current = hydrated;
        setVault(hydrated);
        setSyncState('syncing');
        return;
      }
    } else if (saved && saved.ownerUserId !== null && saved.ownerUserId !== currentUserId) {
      clearVaultSnapshot();
    }

    let active = true;
    const seq = ++syncSeqRef.current;
    setSyncState('syncing');

    const localPending = vaultRef.current.entries.filter((e) => e.localOnly);

    apiClient
      .listSpecimens()
      .then(async (res) => {
        if (!active || seq !== syncSeqRef.current || prevUserIdRef.current !== currentUserId) {
          return;
        }
        const serverEntries = res.specimens.map(specimenRecordToVaultEntry);

        // Merge server entries right away while keeping any localOnly pending items.
        const initialCombined = mergeVaultEntries(
          serverEntries,
          vaultRef.current.entries.filter((e) => e.localOnly),
        );
        const initialNextState: VaultState = { ownerUserId: currentUserId, entries: initialCombined };
        vaultRef.current = initialNextState;
        setVault(initialNextState);

        // Upload any local-only guest/offline entries created before sign-in, reconciling
        // each 201 response immediately as long as the same user is still signed in so
        // concurrent mutations never discard created server entries or trigger duplicates.
        let hadUploadError = false;
        for (const item of localPending) {
          if (prevUserIdRef.current !== currentUserId) return;
          if (uploadingIdsRef.current.has(item.id)) continue;
          uploadingIdsRef.current.add(item.id);
          try {
            const created = await apiClient.createSpecimen({
              name: item.name,
              genome: item.genome,
              biome: item.biome,
              generation: item.generation,
              fitness: item.fitness,
              parentSpecimenId: item.parentSpecimenId?.startsWith('local_')
                ? null
                : item.parentSpecimenId,
            });
            uploadingIdsRef.current.delete(item.id);
            if (prevUserIdRef.current !== currentUserId) return;
            const serverEntry = specimenRecordToVaultEntry(created.specimen);
            const reconciled = mergeVaultEntries(
              [serverEntry],
              vaultRef.current.entries.filter((e) => e.id !== item.id),
            );
            const reconciledState: VaultState = { ownerUserId: currentUserId, entries: reconciled };
            vaultRef.current = reconciledState;
            setVault(reconciledState);
          } catch {
            uploadingIdsRef.current.delete(item.id);
            hadUploadError = true;
          }
        }

        if (!active || seq !== syncSeqRef.current || prevUserIdRef.current !== currentUserId) {
          return;
        }
        initialSyncDoneRef.current = currentUserId;
        setSyncState(hadUploadError ? 'error' : 'synced');
      })
      .catch(() => {
        if (!active || seq !== syncSeqRef.current || prevUserIdRef.current !== currentUserId) {
          return;
        }
        setSyncState('error');
      });

    return () => {
      active = false;
    };
  }, [user, vault.ownerUserId]);

  const saveEntry = useCallback(
    async (input: SaveVaultInput): Promise<VaultActionResult> => {
      const name = normalizeVaultName(input.name);
      if (!name) {
        return { ok: false, error: 'Name must be 1–60 printable characters.' };
      }

      const cleanGenome = clampGenome(cloneGenome(input.genome));
      const fitness = calculateFitness(cleanGenome, input.biome).score;
      const now = Date.now();
      const generation = Math.max(0, Math.min(100_000, Math.round(input.generation)));

      if (!user) {
        const entry: VaultEntry = {
          id: createLocalVaultId(),
          name,
          genome: cleanGenome,
          biome: { ...input.biome },
          generation,
          fitness,
          parentSpecimenId: input.parentSpecimenId ?? null,
          shareUrl: null,
          localOnly: true,
          createdAt: now,
          updatedAt: now,
        };
        const nextEntries = mergeVaultEntries(vaultRef.current.entries, [entry]);
        vaultRef.current = { ...vaultRef.current, entries: nextEntries };
        setDirty(true);
        setVault((prev) => ({
          ...prev,
          entries: mergeVaultEntries(prev.entries, [entry]),
        }));
        return { ok: true, entry };
      }

      const activeUserId = user.id;
      const seq = syncSeqRef.current;

      try {
        const res = await apiClient.createSpecimen({
          name,
          genome: cleanGenome,
          biome: input.biome,
          generation,
          fitness,
          parentSpecimenId: input.parentSpecimenId?.startsWith('local_')
            ? null
            : (input.parentSpecimenId ?? null),
        });
        // Guard against logout or account switch while request was in flight.
        if (prevUserIdRef.current !== activeUserId || syncSeqRef.current !== seq) {
          return { ok: false, error: 'Session changed before save completed.' };
        }
        const entry = specimenRecordToVaultEntry(res.specimen);
        const nextEntries = mergeVaultEntries([entry], vaultRef.current.entries);
        vaultRef.current = { ownerUserId: activeUserId, entries: nextEntries };
        setVault((prev) => {
          if (prev.ownerUserId !== null && prev.ownerUserId !== activeUserId) return prev;
          return {
            ownerUserId: activeUserId,
            entries: mergeVaultEntries([entry], prev.entries),
          };
        });
        setSyncState('synced');
        return { ok: true, entry };
      } catch {
        // Guard against logout or account switch while request was in flight.
        if (prevUserIdRef.current !== activeUserId || syncSeqRef.current !== seq) {
          return { ok: false, error: 'Session changed before save completed.' };
        }
        // Offline fallback: preserve the specimen locally tagged with activeUserId.
        const offlineEntry: VaultEntry = {
          id: createLocalVaultId(),
          name,
          genome: cleanGenome,
          biome: { ...input.biome },
          generation,
          fitness,
          parentSpecimenId: input.parentSpecimenId ?? null,
          shareUrl: null,
          localOnly: true,
          createdAt: now,
          updatedAt: now,
        };
        const nextEntries = mergeVaultEntries(vaultRef.current.entries, [offlineEntry]);
        vaultRef.current = { ownerUserId: activeUserId, entries: nextEntries };
        setDirty(true);
        setVault((prev) => {
          if (prev.ownerUserId !== null && prev.ownerUserId !== activeUserId) return prev;
          return {
            ownerUserId: activeUserId,
            entries: mergeVaultEntries(prev.entries, [offlineEntry]),
          };
        });
        setSyncState('error');
        return { ok: true, entry: offlineEntry };
      }
    },
    [user],
  );

  const renameEntry = useCallback(
    async (id: string, rawName: string): Promise<VaultActionResult> => {
      const name = normalizeVaultName(rawName);
      if (!name) {
        return { ok: false, error: 'Name must be 1–60 printable characters.' };
      }
      const existing = vaultRef.current.entries.find((e) => e.id === id);
      if (!existing) {
        return { ok: false, error: 'Specimen not found.' };
      }

      if (!user || existing.localOnly) {
        const updated: VaultEntry = { ...existing, name, updatedAt: Date.now() };
        const nextEntries = vaultRef.current.entries.map((e) => (e.id === id ? updated : e));
        vaultRef.current = { ...vaultRef.current, entries: nextEntries };
        setDirty(true);
        setVault((prev) => ({
          ...prev,
          entries: prev.entries.map((e) => (e.id === id ? updated : e)),
        }));
        return { ok: true, entry: updated };
      }

      const activeUserId = user.id;
      const seq = syncSeqRef.current;

      try {
        const res = await apiClient.updateSpecimen(id, { name });
        if (prevUserIdRef.current !== activeUserId || syncSeqRef.current !== seq) {
          return { ok: false, error: 'Session changed before rename completed.' };
        }
        const updated = specimenRecordToVaultEntry(res.specimen);
        const nextEntries = vaultRef.current.entries.map((e) => (e.id === id ? updated : e));
        vaultRef.current = { ownerUserId: activeUserId, entries: nextEntries };
        setVault((prev) => {
          if (prev.ownerUserId !== null && prev.ownerUserId !== activeUserId) return prev;
          return {
            ownerUserId: activeUserId,
            entries: prev.entries.map((e) => (e.id === id ? updated : e)),
          };
        });
        return { ok: true, entry: updated };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not rename specimen.',
        };
      }
    },
    [user],
  );

  const deleteEntry = useCallback(
    async (id: string): Promise<VaultActionResult> => {
      const existing = vaultRef.current.entries.find((e) => e.id === id);
      if (!existing) {
        return { ok: false, error: 'Specimen not found.' };
      }

      if (user && !existing.localOnly) {
        const activeUserId = user.id;
        const seq = syncSeqRef.current;
        try {
          await apiClient.deleteSpecimen(id);
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Could not remove specimen.',
          };
        }
        if (prevUserIdRef.current !== activeUserId || syncSeqRef.current !== seq) {
          return { ok: false, error: 'Session changed before delete completed.' };
        }
      }

      const nextEntries = vaultRef.current.entries.filter((e) => e.id !== id);
      vaultRef.current = { ...vaultRef.current, entries: nextEntries };
      setDirty(true);
      setVault((prev) => ({
        ...prev,
        entries: prev.entries.filter((e) => e.id !== id),
      }));
      return { ok: true };
    },
    [user],
  );

  return useMemo(
    () => ({
      entries: vault.entries,
      syncState,
      saveEntry,
      renameEntry,
      deleteEntry,
    }),
    [vault.entries, syncState, saveEntry, renameEntry, deleteEntry],
  );
}
