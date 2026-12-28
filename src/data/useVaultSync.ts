import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { calculateFitness, clampGenome, cloneGenome, type BiomorphGenome, type EcosystemConfig } from '../domain';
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
      const mergedCached = mergeVaultEntries(vault.entries, saved.entries);
      if (
        vault.ownerUserId !== currentUserId ||
        mergedCached.length !== vault.entries.length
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
        if (!active || seq !== syncSeqRef.current) return;
        const serverEntries = res.specimens.map(specimenRecordToVaultEntry);

        // Upload any local-only guest/offline entries created before sign-in
        const uploadedIds = new Set<string>();
        const newlyUploaded: VaultEntry[] = [];
        for (const item of localPending) {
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
            uploadedIds.add(item.id);
            newlyUploaded.push(specimenRecordToVaultEntry(created.specimen));
          } catch {
            uploadingIdsRef.current.delete(item.id);
          }
        }

        if (!active || seq !== syncSeqRef.current) return;
        initialSyncDoneRef.current = currentUserId;

        const remainingLocal = vaultRef.current.entries.filter(
          (e) => e.localOnly && !uploadedIds.has(e.id),
        );
        const combined = mergeVaultEntries([...newlyUploaded, ...serverEntries], remainingLocal);
        const nextState: VaultState = { ownerUserId: currentUserId, entries: combined };
        vaultRef.current = nextState;
        setVault(nextState);
        setSyncState(remainingLocal.length > 0 ? 'error' : 'synced');
      })
      .catch(() => {
        if (!active || seq !== syncSeqRef.current) return;
        setSyncState('error');
      });

    return () => {
      active = false;
    };
  }, [user, vault.ownerUserId, vault.entries]);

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
        const entry = specimenRecordToVaultEntry(res.specimen);
        const nextEntries = mergeVaultEntries([entry], vaultRef.current.entries);
        vaultRef.current = { ownerUserId: user.id, entries: nextEntries };
        setVault((prev) => ({
          ownerUserId: user.id,
          entries: mergeVaultEntries([entry], prev.entries),
        }));
        setSyncState('synced');
        return { ok: true, entry };
      } catch {
        // Offline fallback: preserve the specimen locally tagged with user.id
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
        vaultRef.current = { ownerUserId: user.id, entries: nextEntries };
        setDirty(true);
        setVault((prev) => ({
          ownerUserId: user.id,
          entries: mergeVaultEntries(prev.entries, [offlineEntry]),
        }));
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

      try {
        const res = await apiClient.updateSpecimen(id, { name });
        const updated = specimenRecordToVaultEntry(res.specimen);
        const nextEntries = vaultRef.current.entries.map((e) => (e.id === id ? updated : e));
        vaultRef.current = { ownerUserId: user.id, entries: nextEntries };
        setVault((prev) => ({
          ownerUserId: user.id,
          entries: prev.entries.map((e) => (e.id === id ? updated : e)),
        }));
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
        try {
          await apiClient.deleteSpecimen(id);
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Could not remove specimen.',
          };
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
