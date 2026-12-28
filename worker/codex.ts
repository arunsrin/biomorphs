import { isCodexEntryId, TOTAL_CODEX_ENTRIES } from '../src/domain';
import type { CodexUnlockRecord } from '../src/data/codexTypes';
import { sanitizeCodexUnlock } from '../src/data/codexUtils';

export const MAX_CODEX_SYNC_BATCH = 100;

export interface CodexUnlockRow {
  user_id: string;
  entry_id: string;
  unlocked_at: number;
}

export function parseIncomingCodexUnlocks(
  rawUnlocks: unknown,
  nowMs: number = Date.now(),
): { ok: true; unlocks: CodexUnlockRecord[] } | { ok: false; error: string } {
  if (!Array.isArray(rawUnlocks)) {
    return { ok: false, error: 'unlocks must be an array.' };
  }
  if (rawUnlocks.length > MAX_CODEX_SYNC_BATCH) {
    return { ok: false, error: `Maximum ${MAX_CODEX_SYNC_BATCH} codex unlocks per sync batch.` };
  }

  const byId = new Map<string, CodexUnlockRecord>();
  for (const item of rawUnlocks) {
    const clean = sanitizeCodexUnlock(item, nowMs);
    if (!clean) {
      return { ok: false, error: 'One or more codex unlock entries are invalid.' };
    }
    const existing = byId.get(clean.entryId);
    if (!existing || clean.unlockedAt < existing.unlockedAt) {
      byId.set(clean.entryId, clean);
    }
  }

  const unlocks = Array.from(byId.values()).sort(
    (a, b) => a.unlockedAt - b.unlockedAt || a.entryId.localeCompare(b.entryId),
  );
  return { ok: true, unlocks };
}

export async function listUserCodexUnlocks(
  db: D1Database,
  userId: string,
): Promise<CodexUnlockRecord[]> {
  const result = await db
    .prepare(
      `SELECT user_id, entry_id, unlocked_at
       FROM codex_unlocks
       WHERE user_id = ?
       ORDER BY unlocked_at ASC, entry_id ASC
       LIMIT ?`,
    )
    .bind(userId, TOTAL_CODEX_ENTRIES + 20)
    .all<CodexUnlockRow>();

  const rows = result.results ?? [];
  const unlocks: CodexUnlockRecord[] = [];
  for (const row of rows) {
    if (isCodexEntryId(row.entry_id) && Number.isFinite(row.unlocked_at) && row.unlocked_at > 0) {
      unlocks.push({ entryId: row.entry_id, unlockedAt: row.unlocked_at });
    }
  }
  return unlocks;
}
