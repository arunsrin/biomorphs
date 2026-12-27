import type { LineageSnapshot } from './lineageTypes';
import { pruneLineageNodes, sanitizeLineageSnapshot } from './lineageUtils';

export const LINEAGE_STORAGE_KEY = 'biomorphs.lineage.v1';

let memoryFallback: LineageSnapshot | null = null;

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadGuestLineage(): LineageSnapshot | null {
  const storage = getSafeStorage();
  if (!storage) {
    return memoryFallback;
  }

  try {
    const raw = storage.getItem(LINEAGE_STORAGE_KEY);
    if (!raw) {
      memoryFallback = null;
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    const clean = sanitizeLineageSnapshot(parsed);
    memoryFallback = clean;
    return clean;
  } catch {
    return memoryFallback;
  }
}

export function saveGuestLineage(snapshot: LineageSnapshot): void {
  const pruned: LineageSnapshot = {
    ...snapshot,
    nodes: pruneLineageNodes(snapshot.nodes, snapshot.activeRunId),
  };
  memoryFallback = pruned;

  const storage = getSafeStorage();
  if (!storage) return;

  try {
    storage.setItem(LINEAGE_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Quota exceeded or private-browsing block — keep in-memory fallback silently.
  }
}

export function clearGuestLineage(): void {
  memoryFallback = null;
  const storage = getSafeStorage();
  if (!storage) return;

  try {
    storage.removeItem(LINEAGE_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}
