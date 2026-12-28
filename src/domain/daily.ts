/**
 * Pure TypeScript deterministic UTC-date daily biome expeditions,
 * research streak computation, and Field Stamp calendar builder.
 * Zero React, DOM, or Cloudflare Workers imports.
 */
import { formatEcosystemTitle, randomEcosystem } from './biomes';
import { createSeededRng } from './rng';
import type { EcosystemConfig } from './types';

export interface DailyChallenge {
  dateUtc: string;
  biomeSeed: string;
  seed: number;
  ecosystem: EcosystemConfig;
  title: string;
  targetFitness: number;
  maxGenerations: number;
  briefing: string;
}

export interface ResearchStreakSummary {
  currentStreak: number;
  longestStreak: number;
  totalCompleted: number;
  completedToday: boolean;
}

export interface StampCalendarDay {
  dateUtc: string;
  label: string;
  dayNum: number;
  completed: boolean;
  isToday: boolean;
}

const UTC_DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const TARGET_FITNESS_POOL = [80, 82, 85, 88, 90] as const;
const PAR_GENERATIONS_POOL = [10, 12, 15] as const;

export function getUtcDateKey(timestampMs: number = Date.now()): string {
  const safeMs = Number.isFinite(timestampMs) ? timestampMs : 0;
  const d = new Date(safeMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isValidUtcDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = UTC_DATE_KEY_RE.exec(value);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

export function shiftUtcDateKey(dateUtc: string, deltaDays: number): string {
  const match = UTC_DATE_KEY_RE.exec(dateUtc);
  if (!match) return dateUtc;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const next = new Date(Date.UTC(y, m - 1, d + Math.trunc(deltaDays)));
  return getUtcDateKey(next.getTime());
}

/**
 * Deterministic 32-bit FNV-1a hash mapping a UTC date key to a positive PRNG seed.
 */
export function hashDailySeed(dateUtc: string): number {
  const input = `biomorphs-daily:${dateUtc}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const positive = hash >>> 0;
  return positive === 0 ? 1 : positive;
}

export function getDailyChallenge(dateUtc: string): DailyChallenge {
  const safeDate = isValidUtcDateKey(dateUtc) ? dateUtc : getUtcDateKey(0);
  const seed = hashDailySeed(safeDate);
  const rng = createSeededRng(seed);
  const ecosystem = randomEcosystem(rng);
  const targetFitness = rng.pick(TARGET_FITNESS_POOL);
  const maxGenerations = rng.pick(PAR_GENERATIONS_POOL);
  const title = formatEcosystemTitle(ecosystem);

  return {
    dateUtc: safeDate,
    biomeSeed: `daily-${safeDate}`,
    seed,
    ecosystem,
    title,
    targetFitness,
    maxGenerations,
    briefing: `Adapt a fresh lineage to reach ${targetFitness}+ fitness in ${title} (par: ${maxGenerations} generations).`,
  };
}

export function computeResearchStreaks(
  completedDates: readonly string[],
  todayUtc: string,
): ResearchStreakSummary {
  const unique = Array.from(new Set(completedDates.filter(isValidUtcDateKey))).sort();
  if (unique.length === 0) {
    return { currentStreak: 0, longestStreak: 0, totalCompleted: 0, completedToday: false };
  }

  const completedSet = new Set(unique);
  const completedToday = completedSet.has(todayUtc);

  let longestStreak = 1;
  let running = 1;
  for (let i = 1; i < unique.length; i += 1) {
    if (shiftUtcDateKey(unique[i - 1]!, 1) === unique[i]) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 1;
    }
  }

  let currentStreak = 0;
  const anchor = completedToday ? todayUtc : shiftUtcDateKey(todayUtc, -1);
  if (completedSet.has(anchor)) {
    let cursor = anchor;
    while (completedSet.has(cursor)) {
      currentStreak += 1;
      cursor = shiftUtcDateKey(cursor, -1);
    }
  }

  return {
    currentStreak,
    longestStreak,
    totalCompleted: unique.length,
    completedToday,
  };
}

export function buildStampCalendar(
  completedDates: readonly string[],
  todayUtc: string,
  days: number = 14,
): StampCalendarDay[] {
  const count = Math.max(1, Math.min(31, Math.trunc(days)));
  const completedSet = new Set(completedDates.filter(isValidUtcDateKey));
  const result: StampCalendarDay[] = [];

  for (let offset = -(count - 1); offset <= 0; offset += 1) {
    const dateUtc = shiftUtcDateKey(todayUtc, offset);
    const match = UTC_DATE_KEY_RE.exec(dateUtc);
    const y = match ? Number(match[1]) : 1970;
    const m = match ? Number(match[2]) : 1;
    const dayNum = match ? Number(match[3]) : 1;
    const weekday = SHORT_WEEKDAYS[new Date(Date.UTC(y, m - 1, dayNum)).getUTCDay()] ?? 'Day';
    result.push({
      dateUtc,
      label: weekday,
      dayNum,
      completed: completedSet.has(dateUtc),
      isToday: offset === 0,
    });
  }

  return result;
}
