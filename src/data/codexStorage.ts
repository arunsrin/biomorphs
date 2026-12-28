import { isCodexEntryId } from '../domain';
import type { CodexSnapshot, CodexUnlockRecord } from './codexTypes';
import { mergeCodexUnlocks, sanitizeCodexUnlock } from './codexUtils';

export { mergeCodexUnlocks, sanitizeCodexUnlock };

export const CODEX_STORAGE_KEY = 'biomorphs.codex.v1';

let memorySnapshot: CodexSnapshot | null = null;

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function sanitizeSnapshot(raw: unknown): CodexSnapshot | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const ownerUserId = typeof obj.ownerUserId === 'string' && obj.ownerUserId.trim() ? obj.ownerUserId : null;
  const rawList = Array.isArray(obj.unlocks) ? obj.unlocks : [];
  const clean: CodexUnlockRecord[] = [];
  for (const item of rawList) {
    const rec = sanitizeCodexUnlock(item);
    if (rec) clean.push(rec);
  }
  return {
    ownerUserId,
    unlocks: mergeCodexUnlocks([], clean),
  };
}

export function loadCodexSnapshot(): CodexSnapshot | null {
  const storage = getSafeStorage();
  if (!storage) {
    return memorySnapshot ? { ...memorySnapshot, unlocks: [...memorySnapshot.unlocks] } : null;
  }

  try {
    const raw = storage.getItem(CODEX_STORAGE_KEY);
    if (!raw) {
      memorySnapshot = null;
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    const clean = sanitizeSnapshot(parsed);
    memorySnapshot = clean;
    return clean ? { ...clean, unlocks: [...clean.unlocks] } : null;
  } catch {
    return memorySnapshot ? { ...memorySnapshot, unlocks: [...memorySnapshot.unlocks] } : null;
  }
}

export function saveCodexSnapshot(snapshot: CodexSnapshot): void {
  const clean: CodexSnapshot = {
    ownerUserId: snapshot.ownerUserId,
    unlocks: mergeCodexUnlocks([], snapshot.unlocks),
  };
  memorySnapshot = clean;

  const storage = getSafeStorage();
  if (!storage) return;

  try {
    storage.setItem(CODEX_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Quota exceeded or private-browsing block — keep in-memory fallback silently.
  }
}

export function clearCodexSnapshot(): void {
  memorySnapshot = null;
  const storage = getSafeStorage();
  if (!storage) return;

  try {
    storage.removeItem(CODEX_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}

/**
 * Convenience helper for recording unlocked Codex IDs into local storage
 * (e.g., from BiosphereView) without clobbering ownerUserId.
 */
export function recordCodexUnlocksLocal(
  entryIds: readonly CodexUnlockRecord['entryId'][],
  nowMs: number = Date.now(),
): CodexUnlockRecord[] {
  if (entryIds.length === 0) return loadCodexSnapshot()?.unlocks ?? [];
  const existing = loadCodexSnapshot();
  const incoming: CodexUnlockRecord[] = [];
  for (const id of entryIds) {
    if (isCodexEntryId(id)) {
      incoming.push({ entryId: id, unlockedAt: nowMs });
    }
  }
  const merged = mergeCodexUnlocks(existing?.unlocks ?? [], incoming);
  saveCodexSnapshot({
    ownerUserId: existing?.ownerUserId ?? null,
    unlocks: merged,
  });
  return merged;
}
