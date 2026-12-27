// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  calculateFitness,
  clampGenome,
  CLIMATES,
  createGenesisGenome,
  createSeededRng,
  decodeDna,
  diffGenomes,
  encodeDna,
  formatEcosystemTitle,
  GENOME_BOUNDS,
  mutateGenome,
  randomEcosystem,
  TERRAINS,
  THREATS,
  TOTAL_BIOME_COMBINATIONS,
  type EcosystemConfig,
} from './index';

describe('pure-TS genetics, fitness & DNA codec (Slice 1.2)', () => {
  it('generates deterministic sequences from identical seeds', () => {
    const a = createSeededRng(1986);
    const b = createSeededRng(1986);
    expect(createGenesisGenome(a)).toEqual(createGenesisGenome(b));
  });

  it('defines 150 unique combinable ecosystems (6 x 5 x 5)', () => {
    expect(TOTAL_BIOME_COMBINATIONS).toBe(150);
    const keys = new Set<string>();
    for (const t of TERRAINS) {
      for (const c of CLIMATES) {
        for (const h of THREATS) {
          keys.add(formatEcosystemTitle({ terrain: t.id, climate: c.id, threat: h.id }));
        }
      }
    }
    expect(keys.size).toBe(150);
    expect(randomEcosystem(createSeededRng(7))).toHaveProperty('terrain');
  });

  it('enforces the Blind Mutation Invariant and immutability', () => {
    // mutateGenome must never accept EcosystemConfig or fitness targets
    expect(mutateGenome.length).toBe(3);

    const parent = createGenesisGenome(createSeededRng(42));
    const parentSnapshot = structuredClone(parent);

    const childA = mutateGenome(parent, 'moderate', createSeededRng(999));
    const childB = mutateGenome(parent, 'moderate', createSeededRng(999));

    expect(childA).toEqual(childB);
    expect(parent).toEqual(parentSnapshot);
  });

  it('clamps extreme genomes safely within biological bounds', () => {
    const base = createGenesisGenome(createSeededRng(1));
    const clamped = clampGenome({
      ...base,
      segments: [{ width: 999, height: -5, yOffset: 100 }],
      limbPairs: [],
      eyeCount: 3 as 2,
      primaryHue: -30,
      allometricGradient: 5,
    });

    expect(clamped.segments.length).toBe(GENOME_BOUNDS.segments.min);
    expect(clamped.segments[0]!.width).toBe(GENOME_BOUNDS.segmentWidth.max);
    expect(clamped.segments[0]!.height).toBe(GENOME_BOUNDS.segmentHeight.min);
    expect(clamped.limbPairs.length).toBe(GENOME_BOUNDS.limbPairs.min);
    expect([1, 2, 4, 6]).toContain(clamped.eyeCount);
    expect(clamped.primaryHue).toBe(330);
    expect(clamped.allometricGradient).toBe(GENOME_BOUNDS.allometricGradient.max);
  });

  it('models evolutionary trade-offs and keeps fitness within [10, 100]', () => {
    const base = createGenesisGenome(createSeededRng(10));
    const darkAbyss: EcosystemConfig = {
      terrain: 'abyssal-trench',
      climate: 'pitch-darkness',
      threat: 'apex-stalkers',
    };

    const dim = calculateFitness({ ...base, glowIntensity: 0.05 }, darkAbyss);
    const bright = calculateFitness({ ...base, glowIntensity: 0.95 }, darkAbyss);
    expect(bright.score).toBeGreaterThanOrEqual(10);
    expect(bright.score).toBeLessThanOrEqual(100);
    expect(bright.visibilityRisk).toBeGreaterThan(dim.visibilityRisk);
    expect(bright.metabolicCost).toBeGreaterThan(dim.metabolicCost);
  });

  it('demonstrates cumulative selection ("Mount Improbable") over 25 generations', () => {
    const rng = createSeededRng(2026);
    const biome: EcosystemConfig = {
      terrain: 'cloud-canopy',
      climate: 'oxygen-surge',
      threat: 'airborne-hunters',
    };

    let current = createGenesisGenome(rng);
    const initialScore = calculateFitness(current, biome).score;

    for (let gen = 0; gen < 25; gen += 1) {
      const a = mutateGenome(current, 'moderate', rng);
      const b = mutateGenome(current, 'moderate', rng);
      const scoreA = calculateFitness(a, biome).score;
      const scoreB = calculateFitness(b, biome).score;
      current = scoreA >= scoreB ? a : b;
    }

    const finalScore = calculateFitness(current, biome).score;
    expect(finalScore).toBeGreaterThan(initialScore);
  });

  it('produces meaningful genome diffs for Field Notes', () => {
    const parent = createGenesisGenome(createSeededRng(3));
    const child = {
      ...parent,
      serrations: !parent.serrations,
      primaryHue: (parent.primaryHue + 90) % 360,
    };
    const changes = diffGenomes(parent, child);
    expect(changes.some((c) => c.field === 'serrations')).toBe(true);
    expect(changes.some((c) => c.field === 'primaryHue' && c.isNeutral)).toBe(true);
  });

  it('round-trips DNA losslessly and accepts legacy v1 payloads missing new fields', () => {
    const genome = createGenesisGenome(createSeededRng(123));
    const dna = encodeDna(genome);
    const decoded = decodeDna(dna);
    expect(decoded).toEqual({ ok: true, genome });

    // Legacy v1 payload missing schemaVersion and allometricGradient
    const legacyPayload = { ...genome } as Partial<typeof genome>;
    delete legacyPayload.schemaVersion;
    delete legacyPayload.allometricGradient;
    const legacyB64 = btoa(JSON.stringify(legacyPayload));
    const legacyResult = decodeDna(legacyB64);
    expect(legacyResult.ok).toBe(true);
    if (legacyResult.ok) {
      expect(legacyResult.genome.schemaVersion).toBe(1);
      expect(legacyResult.genome.allometricGradient).toBe(0);
    }

    expect(decodeDna('').ok).toBe(false);
    expect(decodeDna('%%%not-base64%%%').ok).toBe(false);
    expect(decodeDna(btoa('[]')).ok).toBe(false);
    expect(decodeDna(btoa('{"segments":[],"limbPairs":[]}')).ok).toBe(false);
  });
});
