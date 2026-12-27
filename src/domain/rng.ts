/**
 * Pure TypeScript deterministic seeded PRNG (Mulberry32).
 * Zero DOM, React, or Cloudflare Workers dependencies.
 */

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform float in [min, max). */
  range(min: number, max: number): number;
  /** Uniform integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  /** Returns true with probability p in [0, 1]. */
  chance(p: number): boolean;
  /** Picks a random element from a non-empty readonly array. */
  pick<T>(items: readonly T[]): T;
  /** Approximate normal variate via Box-Muller transform. */
  gaussian(mean?: number, stdDev?: number): number;
}

export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (min: number, max: number): number => min + (max - min) * next();

  const int = (min: number, max: number): number => {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (hi < lo) {
      throw new RangeError(`Invalid integer range: [${min}, ${max}]`);
    }
    return Math.floor(next() * (hi - lo + 1)) + lo;
  };

  const chance = (p: number): boolean => next() < p;

  const pick = <T,>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new Error('Cannot pick from an empty array.');
    }
    return items[Math.floor(next() * items.length)]!;
  };

  const gaussian = (mean = 0, stdDev = 1): number => {
    const u1 = Math.max(next(), 1e-12);
    const u2 = next();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * stdDev;
  };

  return { next, range, int, chance, pick, gaussian };
}
