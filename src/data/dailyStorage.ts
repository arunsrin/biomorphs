import type { DailyProgressRecord, DailySnapshot } from './dailyTypes';
import { mergeDailyRecords, sanitizeDailyRecord } from './dailyUtils';

export const DAILY_STORAGE_KEY = 'biomorphs.daily.v1';

let memorySnapshot: DailySnapshot | null = null;

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function sanitizeSnapshot(raw: unknown): DailySnapshot | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const ownerUserId =
    typeof obj.ownerUserId === 'string' && obj.ownerUserId.trim() ? obj.ownerUserId : null;
  const rawList = Array.isArray(obj.records) ? obj.records : [];
  const clean: DailyProgressRecord[] = [];
  for (const item of rawList) {
    const rec = sanitizeDailyRecord(item);
    if (rec) clean.push(rec);
  }
  return {
    ownerUserId,
    records: mergeDailyRecords([], clean),
  };
}

export function loadDailySnapshot(): DailySnapshot | null {
  const storage = getSafeStorage();
  if (!storage) {
    return memorySnapshot ? { ...memorySnapshot, records: [...memorySnapshot.records] } : null;
  }

  try {
    const raw = storage.getItem(DAILY_STORAGE_KEY);
    if (!raw) {
      memorySnapshot = null;
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    const clean = sanitizeSnapshot(parsed);
    memorySnapshot = clean;
    return clean ? { ...clean, records: [...clean.records] } : null;
  } catch {
    return memorySnapshot ? { ...memorySnapshot, records: [...memorySnapshot.records] } : null;
  }
}

export function saveDailySnapshot(snapshot: DailySnapshot): void {
  const clean: DailySnapshot = {
    ownerUserId: snapshot.ownerUserId,
    records: mergeDailyRecords([], snapshot.records),
  };
  memorySnapshot = clean;

  const storage = getSafeStorage();
  if (!storage) return;

  try {
    storage.setItem(DAILY_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Quota exceeded or private-browsing block — keep in-memory fallback silently.
  }
}

export function clearDailySnapshot(): void {
  memorySnapshot = null;
  const storage = getSafeStorage();
  if (!storage) return;

  try {
    storage.removeItem(DAILY_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}
