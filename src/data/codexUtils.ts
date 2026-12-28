import { isCodexEntryId, TOTAL_CODEX_ENTRIES } from '../domain';
import type { CodexUnlockRecord } from './codexTypes';

export function sanitizeCodexUnlock(
  raw: unknown,
  nowMs: number = Date.now(),
): CodexUnlockRecord | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!isCodexEntryId(obj.entryId)) return null;
  const ts =
    typeof obj.unlockedAt === 'number' && Number.isFinite(obj.unlockedAt) && obj.unlockedAt > 0
      ? Math.max(1, Math.min(Math.round(obj.unlockedAt), nowMs + 86_400_000))
      : nowMs;
  return { entryId: obj.entryId, unlockedAt: ts };
}

/**
 * Merges two Codex unlock lists, keeping the earliest discovery timestamp per entryId.
 */
export function mergeCodexUnlocks(
  first: readonly CodexUnlockRecord[],
  second: readonly CodexUnlockRecord[],
): CodexUnlockRecord[] {
  const byId = new Map<string, CodexUnlockRecord>();
  for (const list of [first, second]) {
    for (const item of list) {
      const existing = byId.get(item.entryId);
      if (!existing || item.unlockedAt < existing.unlockedAt) {
        byId.set(item.entryId, item);
      }
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => a.unlockedAt - b.unlockedAt || a.entryId.localeCompare(b.entryId))
    .slice(0, TOTAL_CODEX_ENTRIES);
}
