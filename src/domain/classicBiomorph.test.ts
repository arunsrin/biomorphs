// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  CLASSIC_ORDER_MAX,
  CLASSIC_ORDER_MIN,
  CLASSIC_PRESETS,
  CLASSIC_VECTOR_MAX,
  CLASSIC_VECTOR_MIN,
  clampClassicGenome,
  createSeededRng,
  generateClassicLitter,
  generateClassicTree,
  mutateClassicGenome,
  randomClassicGenome,
} from './index';

describe('1986 Watchmaker classic 9-gene biomorph engine (Slice 3.5)', () => {
  it('generates exactly 2^order - 1 deterministic recursive segments', () => {
    const tree1 = generateClassicTree([3, 5, 2, -5, -3, 1, 3, 5, 4]);
    const tree2 = generateClassicTree([3, 5, 2, -5, -3, 1, 3, 5, 4]);
    expect(tree1).toEqual(tree2);
    expect(tree1.segments).toHaveLength(2 ** 4 - 1);

    const maxTree = generateClassicTree([2, 4, 1, -3, -1, 2, 2, 3, CLASSIC_ORDER_MAX]);
    expect(maxTree.segments).toHaveLength(2 ** CLASSIC_ORDER_MAX - 1);
  });

  it('clamps out-of-range genes strictly inside classic bounds', () => {
    expect(clampClassicGenome([99, -99, 3.6, 0, -2.2, 5, 1, -1, 99])).toEqual([
      CLASSIC_VECTOR_MAX,
      CLASSIC_VECTOR_MIN,
      4,
      0,
      -2,
      5,
      1,
      -1,
      CLASSIC_ORDER_MAX,
    ]);
    expect(clampClassicGenome([0, 0, 0, 0, 0, 0, 0, 0, 0])[8]).toBe(CLASSIC_ORDER_MIN);
  });

  it('mutates exactly one gene by ±1 and produces deterministic litters', () => {
    const base = CLASSIC_PRESETS[0]!.genes;
    const m = mutateClassicGenome(base, createSeededRng(1986));
    const diffs = m.genes.filter((v, i) => v !== base[i]);
    expect(diffs).toHaveLength(1);
    expect(Math.abs(m.delta)).toBe(1);

    const litterA = generateClassicLitter(base, 42, 8);
    const litterB = generateClassicLitter(base, 42, 8);
    expect(litterA).toEqual(litterB);
    expect(litterA).toHaveLength(8);

    const rand = randomClassicGenome(77);
    expect(rand[8]).toBeGreaterThanOrEqual(4);
    expect(rand[8]).toBeLessThanOrEqual(7);
  });
});
