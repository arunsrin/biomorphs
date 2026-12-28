import { isFieldNoteId, type FieldNoteId } from '../domain';

export const FIELD_NOTES_STORAGE_KEY = 'biomorphs.fieldNotes.v1';

let memorySeen: Set<FieldNoteId> = new Set();

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadSeenFieldNoteIds(): Set<FieldNoteId> {
  const storage = getSafeStorage();
  if (!storage) {
    return new Set(memorySeen);
  }

  try {
    const raw = storage.getItem(FIELD_NOTES_STORAGE_KEY);
    if (!raw) {
      memorySeen = new Set();
      return new Set();
    }
    const parsed: unknown = JSON.parse(raw);
    const list =
      parsed && typeof parsed === 'object' && Array.isArray((parsed as { seenIds?: unknown }).seenIds)
        ? (parsed as { seenIds: unknown[] }).seenIds
        : [];
    const next = new Set<FieldNoteId>();
    for (const item of list) {
      if (isFieldNoteId(item)) {
        next.add(item);
      }
    }
    memorySeen = next;
    return new Set(next);
  } catch {
    return new Set(memorySeen);
  }
}

export function saveSeenFieldNoteIds(seenIds: ReadonlySet<FieldNoteId>): void {
  const next = new Set<FieldNoteId>(seenIds);
  memorySeen = next;

  const storage = getSafeStorage();
  if (!storage) return;

  try {
    storage.setItem(FIELD_NOTES_STORAGE_KEY, JSON.stringify({ seenIds: Array.from(next) }));
  } catch {
    // Quota exceeded or private-browsing block — keep in-memory fallback silently.
  }
}

export function markFieldNoteSeen(id: FieldNoteId): Set<FieldNoteId> {
  const next = loadSeenFieldNoteIds();
  if (!next.has(id)) {
    next.add(id);
    saveSeenFieldNoteIds(next);
  }
  return next;
}

export function clearSeenFieldNotes(): void {
  memorySeen = new Set();
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(FIELD_NOTES_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}
