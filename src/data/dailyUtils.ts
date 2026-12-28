import { getDailyChallenge, getUtcDateKey, isValidUtcDateKey } from '../domain';
import type { DailyProgressRecord } from './dailyTypes';

const MIN_VALID_DATE_UTC = '2020-01-01';
const CLOCK_SKEW_TOLERANCE_MS = 60_000;
const DAY_MS = 86_400_000;

export function sanitizeDailyRecord(
  raw: unknown,
  nowMs: number = Date.now(),
): DailyProgressRecord | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!isValidUtcDateKey(obj.dateUtc)) return null;

  const todayUtc = getUtcDateKey(nowMs);
  if (obj.dateUtc < MIN_VALID_DATE_UTC || obj.dateUtc > todayUtc) return null;

  const challenge = getDailyChallenge(obj.dateUtc);
  const rawFitness = obj.bestFitness;
  const rawGens = obj.generationsUsed;
  if (
    typeof rawFitness !== 'number' ||
    !Number.isFinite(rawFitness) ||
    typeof rawGens !== 'number' ||
    !Number.isFinite(rawGens)
  ) {
    return null;
  }

  const bestFitness = Math.min(100, Math.max(10, Math.round(rawFitness)));
  const generationsUsed = Math.min(100_000, Math.max(0, Math.round(rawGens)));

  let completedAt: number | null = null;
  if (
    bestFitness >= challenge.targetFitness &&
    typeof obj.completedAt === 'number' &&
    Number.isFinite(obj.completedAt) &&
    obj.completedAt > 0
  ) {
    const [year, month, day] = obj.dateUtc.split('-').map(Number);
    const dayStartMs = Date.UTC(year!, month! - 1, day!);
    const dayEndMs = dayStartMs + DAY_MS - 1;
    const maxAllowedMs = Math.min(dayEndMs, nowMs + CLOCK_SKEW_TOLERANCE_MS);
    if (maxAllowedMs >= dayStartMs) {
      completedAt = Math.max(dayStartMs, Math.min(Math.round(obj.completedAt), maxAllowedMs));
    }
  }

  return {
    dateUtc: obj.dateUtc,
    biomeSeed: challenge.biomeSeed,
    bestFitness,
    generationsUsed,
    completedAt,
  };
}

/**
 * Picks the stronger of two progress records for the same UTC day:
 * higher bestFitness wins (fewer generationsUsed breaks ties), while preserving
 * the earliest non-null completedAt timestamp.
 */
export function pickBetterDailyRecord(
  a: DailyProgressRecord,
  b: DailyProgressRecord,
): DailyProgressRecord {
  const isBBetter =
    b.bestFitness > a.bestFitness ||
    (b.bestFitness === a.bestFitness && b.generationsUsed < a.generationsUsed);
  const winner = isBBetter ? b : a;
  let completedAt: number | null = null;
  if (a.completedAt !== null && b.completedAt !== null) {
    completedAt = Math.min(a.completedAt, b.completedAt);
  } else {
    completedAt = a.completedAt ?? b.completedAt;
  }
  return {
    ...winner,
    completedAt,
  };
}

export function mergeDailyRecords(
  first: readonly DailyProgressRecord[],
  second: readonly DailyProgressRecord[],
): DailyProgressRecord[] {
  const byDate = new Map<string, DailyProgressRecord>();
  for (const list of [first, second]) {
    for (const item of list) {
      const existing = byDate.get(item.dateUtc);
      byDate.set(item.dateUtc, existing ? pickBetterDailyRecord(existing, item) : item);
    }
  }
  return Array.from(byDate.values()).sort((a, b) => a.dateUtc.localeCompare(b.dateUtc));
}

export function sameDailyRecordList(
  a: readonly DailyProgressRecord[],
  b: readonly DailyProgressRecord[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    if (
      x.dateUtc !== y.dateUtc ||
      x.biomeSeed !== y.biomeSeed ||
      x.bestFitness !== y.bestFitness ||
      x.generationsUsed !== y.generationsUsed ||
      x.completedAt !== y.completedAt
    ) {
      return false;
    }
  }
  return true;
}
