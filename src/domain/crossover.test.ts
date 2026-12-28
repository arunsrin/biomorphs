// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  createGenesisGenome,
  createSeededRng,
  generateHybridLitter,
  recombineGenomes,
} from './index';

describe('sexual recombination / crossover genetics (Slice 4.1)', () => {
  const parentA = {
    ...createGenesisGenome(createSeededRng(101)),
    primaryHue: 350,
    secondaryHue: 340,
    glowHue: 355,
    headApparatus: 'fangs' as const,
    serrations: true,
    eyeCount: 6 as const,
  };

  const parentB = {
    ...createGenesisGenome(createSeededRng(202)),
    primaryHue: 10,
    secondaryHue: 20,
    glowHue: 5,
    headApparatus: 'proboscis' as const,
    serrations: false,
    eyeCount: 2 as const,
  };

  it('recombines deterministically and tracks inheritance source for all 5 trait groups', () => {
    const a = recombineGenomes(parentA, parentB, { seed: 42 });
    const b = recombineGenomes(parentA, parentB, { seed: 42 });
    expect(a).toEqual(b);
    expect(a.inheritance).toHaveLength(5);
    expect(a.mutated).toBe(false);
    expect(a.inheritance.map((r) => r.groupId)).toEqual([
      'body',
      'limbs',
      'head',
      'antennae',
      'pigment',
    ]);
  });

  it('honors explicit Parent A, Parent B, and circular-hue Blend rules', () => {
    const hybrid = recombineGenomes(parentA, parentB, {
      seed: 9,
      groupRules: {
        body: 'A',
        limbs: 'B',
        head: 'A',
        antennae: 'B',
        pigment: 'blend',
      },
    });

    expect(hybrid.genome.segments).toEqual(parentA.segments);
    expect(hybrid.genome.limbPairs).toEqual(parentB.limbPairs);
    expect(hybrid.genome.headApparatus).toBe('fangs');
    expect(hybrid.genome.serrations).toBe(true);
    expect(hybrid.genome.antennaTip).toBe(parentB.antennaTip);
    // Circular mean of 350° and 10° wraps cleanly to 0° (red), NOT 180° (cyan)
    expect(hybrid.genome.primaryHue).toBe(0);
    expect(hybrid.genome.secondaryHue).toBe(0);
    expect(hybrid.genome.glowHue).toBe(0);
  });

  it('generates a deterministic 4-sibling hybrid litter and supports subtle crossover mutation', () => {
    const litterA = generateHybridLitter(parentA, parentB, 700, 4, undefined, 'subtle');
    const litterB = generateHybridLitter(parentA, parentB, 700, 4, undefined, 'subtle');
    expect(litterA).toEqual(litterB);
    expect(litterA).toHaveLength(4);
    expect(litterA.every((item) => item.mutated)).toBe(true);
  });

  it('preserves input immutability, handles hue wrap/antipodal cases, and survives empty/extreme arrays', () => {
    const snapshotA = structuredClone(parentA);
    const snapshotB = structuredClone(parentB);

    const wrapHybrid = recombineGenomes(
      { ...parentA, primaryHue: 359.6, segments: [], limbPairs: [] },
      { ...parentB, primaryHue: 359.8, secondaryHue: 180 },
      { seed: 12, groupRules: { body: 'blend', limbs: 'blend', pigment: 'blend' } },
    );
    expect(parentA).toEqual(snapshotA);
    expect(parentB).toEqual(snapshotB);
    expect(wrapHybrid.genome.primaryHue).toBe(0);
    expect(wrapHybrid.inheritance.find((r) => r.groupId === 'pigment')?.detail).not.toContain('360°');
    expect(wrapHybrid.genome.segments.length).toBeGreaterThanOrEqual(2);
    expect(wrapHybrid.genome.limbPairs.length).toBeGreaterThanOrEqual(1);

    const antipodal = recombineGenomes(
      { ...parentA, primaryHue: 0 },
      { ...parentB, primaryHue: 180 },
      { seed: 5, groupRules: { pigment: 'blend' } },
    );
    expect(antipodal.genome.primaryHue).toBe(0);

    const extreme = recombineGenomes(
      {
        ...parentA,
        segments: Array.from({ length: 10 }, () => ({ width: 20, height: 15, yOffset: 0 })),
      },
      parentB,
      { seed: 3, groupRules: { body: 'A' } },
    );
    expect(extreme.genome.segments.length).toBeLessThanOrEqual(6);
    expect(extreme.inheritance.find((r) => r.groupId === 'body')?.detail).toBe('6 segments');
  });
});
