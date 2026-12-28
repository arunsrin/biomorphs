import type { VaultEntry, VaultSnapshot } from './vaultTypes';
import { sanitizeVaultEntry } from './vaultUtils';

const STORAGE_KEY = 'biomorphs.vault.v1';

let memoryFallback: string | null = null;

function readRaw(): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(STORAGE_KEY);
    }
  } catch {
    // Fallback to memory when storage is unavailable
  }
  return memoryFallback;
}

function writeRaw(value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, value);
      return;
    }
  } catch {
    // Fallback to memory when storage quota is full or blocked
  }
  memoryFallback = value;
}

function deleteRaw(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage removal errors
  }
  memoryFallback = null;
}

export function loadVaultSnapshot(): VaultSnapshot | null {
  const raw = readRaw();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    const ownerUserId =
      typeof obj.ownerUserId === 'string' && obj.ownerUserId.trim()
        ? obj.ownerUserId.trim()
        : null;
    if (!Array.isArray(obj.entries)) return null;
    const entries: VaultEntry[] = [];
    for (const item of obj.entries) {
      const clean = sanitizeVaultEntry(item);
      if (clean) entries.push(clean);
    }
    return { ownerUserId, entries };
  } catch {
    return null;
  }
}

export function saveVaultSnapshot(snapshot: VaultSnapshot): void {
  writeRaw(JSON.stringify(snapshot));
}

export function clearVaultSnapshot(): void {
  deleteRaw();
}
