import type { DailyLeaderboardEntry, DailyProgressRecord } from '../src/data/dailyTypes';
import { mergeDailyRecords, sanitizeDailyRecord } from '../src/data/dailyUtils';
import { isValidUtcDateKey } from '../src/domain';

export const MAX_DAILY_SYNC_BATCH = 90;

export interface DailyProgressRow {
  user_id: string;
  date_utc: string;
  biome_seed: string;
  best_fitness: number;
  generations_used: number;
  completed_at: number | null;
}

export interface DailyLeaderboardRow {
  username: string;
  display_name: string;
  best_fitness: number;
  generations_used: number;
  completed_at: number;
}

export function parseIncomingDailyRecords(
  rawRecords: unknown,
  nowMs: number = Date.now(),
): { ok: true; records: DailyProgressRecord[] } | { ok: false; error: string } {
  if (!Array.isArray(rawRecords)) {
    return { ok: false, error: 'records must be an array.' };
  }
  if (rawRecords.length > MAX_DAILY_SYNC_BATCH) {
    return { ok: false, error: `Maximum ${MAX_DAILY_SYNC_BATCH} daily records per sync batch.` };
  }

  const parsed: DailyProgressRecord[] = [];
  for (const item of rawRecords) {
    const clean = sanitizeDailyRecord(item, nowMs);
    if (!clean) {
      return { ok: false, error: 'One or more daily progress records are invalid.' };
    }
    parsed.push(clean);
  }

  return { ok: true, records: mergeDailyRecords([], parsed) };
}

export async function listUserDailyRecords(
  db: D1Database,
  userId: string,
): Promise<DailyProgressRecord[]> {
  const result = await db
    .prepare(
      `SELECT user_id, date_utc, biome_seed, best_fitness, generations_used, completed_at
       FROM daily_progress
       WHERE user_id = ?
       ORDER BY date_utc ASC`,
    )
    .bind(userId)
    .all<DailyProgressRow>();

  const rows = result.results ?? [];
  const records: DailyProgressRecord[] = [];
  for (const row of rows) {
    if (!isValidUtcDateKey(row.date_utc)) continue;
    records.push({
      dateUtc: row.date_utc,
      biomeSeed: row.biome_seed,
      bestFitness: row.best_fitness,
      generationsUsed: row.generations_used,
      completedAt: row.completed_at,
    });
  }
  return records;
}

export async function listDailyLeaderboard(
  db: D1Database,
  dateUtc: string,
  limit: number = 10,
): Promise<DailyLeaderboardEntry[]> {
  const safeLimit = Math.max(1, Math.min(25, Math.trunc(limit)));
  const result = await db
    .prepare(
      `SELECT u.username, u.display_name, d.best_fitness, d.generations_used, d.completed_at
       FROM daily_progress d
       JOIN users u ON u.id = d.user_id
       WHERE d.date_utc = ? AND d.completed_at IS NOT NULL
       ORDER BY d.best_fitness DESC, d.generations_used ASC, d.completed_at ASC
       LIMIT ?`,
    )
    .bind(dateUtc, safeLimit)
    .all<DailyLeaderboardRow>();

  return (result.results ?? []).map((row) => ({
    username: row.username,
    displayName: row.display_name,
    bestFitness: row.best_fitness,
    generationsUsed: row.generations_used,
    completedAt: row.completed_at,
  }));
}
