import { createSeededRng, type Rng } from './rng';

/**
 * Dawkins's classic 1986 Blind Watchmaker 9-gene genome:
 * - genes[0..7]: integer dx/dy vector genes in [-9, 9]
 * - genes[8]:    recursive branching order (depth) in [1, 9]
 *
 * Pure TypeScript — zero React, DOM, or Cloudflare Workers imports.
 */
export type ClassicGenome = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export const CLASSIC_VECTOR_MIN = -9;
export const CLASSIC_VECTOR_MAX = 9;
export const CLASSIC_ORDER_MIN = 1;
export const CLASSIC_ORDER_MAX = 9;
export const CLASSIC_EXHIBIT_UNLOCK_THRESHOLD = 3;

export interface ClassicGeneMeta {
  index: number;
  symbol: string;
  label: string;
  role: string;
  min: number;
  max: number;
}

export const CLASSIC_GENE_META: readonly ClassicGeneMeta[] = [
  { index: 0, symbol: 'g₁', label: 'Inner Spread', role: 'dx (upper-mid)', min: CLASSIC_VECTOR_MIN, max: CLASSIC_VECTOR_MAX },
  { index: 1, symbol: 'g₂', label: 'Outer Spread', role: 'dx (diagonal)', min: CLASSIC_VECTOR_MIN, max: CLASSIC_VECTOR_MAX },
  { index: 2, symbol: 'g₃', label: 'Lower Spread', role: 'dx (base)', min: CLASSIC_VECTOR_MIN, max: CLASSIC_VECTOR_MAX },
  { index: 3, symbol: 'g₄', label: 'Crown Height', role: 'dy (vertical top)', min: CLASSIC_VECTOR_MIN, max: CLASSIC_VECTOR_MAX },
  { index: 4, symbol: 'g₅', label: 'Upper Lift', role: 'dy (upper-mid)', min: CLASSIC_VECTOR_MIN, max: CLASSIC_VECTOR_MAX },
  { index: 5, symbol: 'g₆', label: 'Wing Pitch', role: 'dy (horizontal)', min: CLASSIC_VECTOR_MIN, max: CLASSIC_VECTOR_MAX },
  { index: 6, symbol: 'g₇', label: 'Base Drop', role: 'dy (lower-mid)', min: CLASSIC_VECTOR_MIN, max: CLASSIC_VECTOR_MAX },
  { index: 7, symbol: 'g₈', label: 'Tail Stem', role: 'dy (vertical base)', min: CLASSIC_VECTOR_MIN, max: CLASSIC_VECTOR_MAX },
  { index: 8, symbol: 'g₉', label: 'Branch Order', role: 'recursion depth', min: CLASSIC_ORDER_MIN, max: CLASSIC_ORDER_MAX },
];

export interface ClassicPreset {
  id: string;
  name: string;
  note: string;
  genes: ClassicGenome;
}

export const CLASSIC_PRESETS: readonly ClassicPreset[] = [
  {
    id: 'tree',
    name: 'Classic Tree',
    note: 'Balanced botanical symmetry — the textbook first step in 1986.',
    genes: [3, 5, 2, -5, -3, 1, 3, 5, 6],
  },
  {
    id: 'insect',
    name: 'Vector Insect',
    note: 'Sharp outward diagonal legs and compact thorax.',
    genes: [4, 7, -3, -4, -1, 3, 4, -2, 6],
  },
  {
    id: 'bat',
    name: 'Night Wing',
    note: 'Wide sweeping lateral wings with deep negative pitch.',
    genes: [6, 9, 3, -2, 2, -5, 1, 4, 6],
  },
  {
    id: 'spitfire',
    name: 'Spitfire',
    note: 'Swept aerodynamic silhouette reminiscent of Dawkins’s aircraft find.',
    genes: [8, 2, -6, -6, 3, 0, -2, 5, 6],
  },
  {
    id: 'fox',
    name: 'Fox Head',
    note: 'Pointed ears and long downward muzzle emerging purely from vectors.',
    genes: [-4, 5, 1, -7, -2, 4, 6, 3, 6],
  },
  {
    id: 'chalice',
    name: 'Chalice',
    note: 'Flared geometric goblet with delicate repeating ribs.',
    genes: [5, -3, 4, -6, -4, 2, 5, -3, 5],
  },
];

export interface ClassicSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Remaining recursion depth (1 = twig tip, order = trunk). */
  order: number;
}

export interface ClassicTreeGeometry {
  segments: ClassicSegment[];
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
  };
}

export function clampClassicGene(index: number, value: number): number {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  if (index === 8) {
    return Math.max(CLASSIC_ORDER_MIN, Math.min(CLASSIC_ORDER_MAX, rounded));
  }
  return Math.max(CLASSIC_VECTOR_MIN, Math.min(CLASSIC_VECTOR_MAX, rounded));
}

export function clampClassicGenome(genes: readonly number[]): ClassicGenome {
  return [
    clampClassicGene(0, genes[0] ?? 0),
    clampClassicGene(1, genes[1] ?? 0),
    clampClassicGene(2, genes[2] ?? 0),
    clampClassicGene(3, genes[3] ?? 0),
    clampClassicGene(4, genes[4] ?? 0),
    clampClassicGene(5, genes[5] ?? 0),
    clampClassicGene(6, genes[6] ?? 0),
    clampClassicGene(7, genes[7] ?? 0),
    clampClassicGene(8, genes[8] ?? 5),
  ];
}

/**
 * Generates the exact symmetric 8-direction recursive line segments from
 * Dawkins's 1986 Blind Watchmaker algorithm:
 *   dx = [-g2, -g1, 0, g1, g2, g3, 0, -g3]
 *   dy = [g6, g5, g4, g5, g6, g7, g8, g7]
 * with recursive branch angles `(dir + 1) mod 8` and `(dir + 7) mod 8`.
 */
export function generateClassicTree(rawGenes: ClassicGenome): ClassicTreeGeometry {
  const g = clampClassicGenome(rawGenes);
  const dx = [-g[1], -g[0], 0, g[0], g[1], g[2], 0, -g[2]];
  const dy = [g[5], g[4], g[3], g[4], g[5], g[6], g[7], g[6]];
  const maxOrder = g[8];

  const segments: ClassicSegment[] = [];
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;

  const branch = (x: number, y: number, order: number, dir: number): void => {
    const d = ((dir % 8) + 8) % 8;
    const x2 = x + order * dx[d]!;
    const y2 = y + order * dy[d]!;
    segments.push({ x1: x, y1: y, x2, y2, order });

    if (x2 < minX) minX = x2;
    if (x2 > maxX) maxX = x2;
    if (y2 < minY) minY = y2;
    if (y2 > maxY) maxY = y2;

    if (order > 1) {
      branch(x2, y2, order - 1, d + 1);
      branch(x2, y2, order - 1, d - 1);
    }
  };

  branch(0, 0, maxOrder, 2);

  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  return {
    segments,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      width,
      height,
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
    },
  };
}

/**
 * Mutates exactly one randomly chosen gene by +1 or -1 (reflecting inward if at a bound).
 */
export function mutateClassicGenome(
  rawGenes: ClassicGenome,
  rng: Rng = createSeededRng(Date.now()),
): { genes: ClassicGenome; mutatedIndex: number; delta: -1 | 1 } {
  const genes = [...clampClassicGenome(rawGenes)];
  const idx = rng.int(0, 8);
  const min = idx === 8 ? CLASSIC_ORDER_MIN : CLASSIC_VECTOR_MIN;
  const max = idx === 8 ? CLASSIC_ORDER_MAX : CLASSIC_VECTOR_MAX;
  let delta: -1 | 1 = rng.chance(0.5) ? -1 : 1;
  if (genes[idx]! + delta < min) delta = 1;
  if (genes[idx]! + delta > max) delta = -1;
  genes[idx] = genes[idx]! + delta;
  return {
    genes: clampClassicGenome(genes),
    mutatedIndex: idx,
    delta,
  };
}

export interface ClassicLitterChild {
  id: string;
  genes: ClassicGenome;
  mutatedIndex: number;
  delta: -1 | 1;
}

export function generateClassicLitter(
  parent: ClassicGenome,
  seed: number = 1986,
  count: number = 8,
): ClassicLitterChild[] {
  const rng = createSeededRng(seed);
  const children: ClassicLitterChild[] = [];
  for (let i = 0; i < count; i += 1) {
    const res = mutateClassicGenome(parent, rng);
    children.push({
      id: `classic-${seed}-${i}`,
      genes: res.genes,
      mutatedIndex: res.mutatedIndex,
      delta: res.delta,
    });
  }
  return children;
}

export function randomClassicGenome(seed: number = 1986): ClassicGenome {
  const rng = createSeededRng(seed);
  const genes: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    genes.push(rng.int(CLASSIC_VECTOR_MIN, CLASSIC_VECTOR_MAX));
  }
  // Keep depth in visually rich 4..7 range on random genesis
  genes.push(rng.int(4, 7));
  return clampClassicGenome(genes);
}
