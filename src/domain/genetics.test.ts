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
    expect(decodeDna('A'.repeat(8193)).ok).toBe(false);

    // Embedded whitespace is tolerated
    expect(decodeDna(`  ${dna.slice(0, 20)}\n${dna.slice(20)}  `).ok).toBe(true);

    // Valid Base64 with invalid UTF-8 bytes returns distinct error
    const badUtf8 = decodeDna('//8=');
    expect(badUtf8.ok).toBe(false);
    if (!badUtf8.ok) expect(badUtf8.error).toMatch(/UTF-8/i);

    // Non-boolean serrations and non-string enum fields rejected
    const badBool = { ...genome, serrations: 'false' };
    expect(decodeDna(btoa(JSON.stringify(badBool))).ok).toBe(false);
    const badEnumType = { ...genome, antennaTip: 42 };
    expect(decodeDna(btoa(JSON.stringify(badEnumType))).ok).toBe(false);
    const badAllometry = { ...genome, allometricGradient: 'high' };
    expect(decodeDna(btoa(JSON.stringify(badAllometry))).ok).toBe(false);

    // Unknown string enum falls back cleanly inside clampGenome
    const futureEnum = { ...genome, antennaTip: 'laser-whisker' };
    const futureDecoded = decodeDna(btoa(JSON.stringify(futureEnum)));
    expect(futureDecoded.ok).toBe(true);
    if (futureDecoded.ok) {
      expect(futureDecoded.genome.antennaTip).toBe('bulb');
    }
  });

  it('scales mutation drift by intensity and respects bounds under fuzzing', () => {
    const parent = createGenesisGenome(createSeededRng(17));
    const subtleRng = createSeededRng(101);
    const radicalRng = createSeededRng(101);

    let subtleDrift = 0;
    let radicalDrift = 0;
    for (let i = 0; i < 60; i += 1) {
      const s = mutateGenome(parent, 'subtle', subtleRng);
      const r = mutateGenome(parent, 'radical', radicalRng);
      subtleDrift += Math.abs(s.antennaLength - parent.antennaLength) + Math.abs(s.eyeSize - parent.eyeSize);
      radicalDrift += Math.abs(r.antennaLength - parent.antennaLength) + Math.abs(r.eyeSize - parent.eyeSize);

      for (const candidate of [s, r]) {
        expect(candidate.segments.length).toBeGreaterThanOrEqual(GENOME_BOUNDS.segments.min);
        expect(candidate.segments.length).toBeLessThanOrEqual(GENOME_BOUNDS.segments.max);
        expect(candidate.limbPairs.length).toBeGreaterThanOrEqual(GENOME_BOUNDS.limbPairs.min);
        expect(candidate.limbPairs.length).toBeLessThanOrEqual(GENOME_BOUNDS.limbPairs.max);
        expect(candidate.primaryHue).toBeGreaterThanOrEqual(0);
        expect(candidate.primaryHue).toBeLessThan(360);
        expect(Number.isFinite(candidate.allometricGradient)).toBe(true);
      }
    }
    expect(radicalDrift).toBeGreaterThan(subtleDrift);
  });

  it('handles NaN/Infinity clamping, -0.001 hue wrap, all 16 biome axes, and PRNG edge cases', () => {
    const base = createGenesisGenome(createSeededRng(5));
    const clamped = clampGenome({
      ...base,
      primaryHue: -0.001,
      secondaryHue: Number.NaN,
      glowIntensity: Number.POSITIVE_INFINITY,
      segments: Array.from({ length: 10 }, () => ({ width: 20, height: 20, yOffset: 0 })),
      limbPairs: Array.from({ length: 8 }, () => ({
        length1: 20,
        length2: 20,
        angle1: 0,
        angle2: 0,
        thickness: 4,
        tipType: 'taper',
      })),
    });
    expect(clamped.primaryHue).toBe(0);
    expect(clamped.secondaryHue).toBe(0);
    expect(clamped.glowIntensity).toBe(GENOME_BOUNDS.glowIntensity.min);
    expect(clamped.segments.length).toBe(GENOME_BOUNDS.segments.max);
    expect(clamped.limbPairs.length).toBe(GENOME_BOUNDS.limbPairs.max);

    for (const t of TERRAINS) {
      for (const c of CLIMATES) {
        for (const h of THREATS) {
          const ev = calculateFitness(base, { terrain: t.id, climate: c.id, threat: h.id });
          expect(ev.score).toBeGreaterThanOrEqual(10);
          expect(ev.score).toBeLessThanOrEqual(100);
          expect(Number.isFinite(ev.metabolicCost)).toBe(true);
        }
      }
    }

    const rng = createSeededRng(99);
    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(1)).toBe(true);
    expect(Number.isFinite(rng.gaussian(0, 1))).toBe(true);
    expect(() => rng.pick([])).toThrow();
    expect(() => rng.int(5, 3)).toThrow(RangeError);
    expect(() => rng.int(1.2, 1.8)).toThrow(RangeError);
    const val = rng.int(2, 4);
    expect(val).toBeGreaterThanOrEqual(2);
    expect(val).toBeLessThanOrEqual(4);
  });
});
