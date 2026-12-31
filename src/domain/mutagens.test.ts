// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  applyGenePins,
  createGenesisGenome,
  createSeededRng,
  getPinTradeOffSummary,
  MAX_PINNED_GENES,
  mutateGenomeDirected,
  normalizePinnedGenes,
} from './index';

describe('gene pinning & targeted mutagens (Slice 4.2)', () => {
  it('caps and deduplicates pinned genes at MAX_PINNED_GENES', () => {
    expect(
      normalizePinnedGenes(['body', 'body', 'limbs', 'head', 'antennae', 'pigment']),
    ).toEqual(['body', 'limbs', 'head']);
    expect(MAX_PINNED_GENES).toBe(3);
  });

  it('preserves pinned trait loci verbatim across mutations and triggers spillover at >=2 pins', () => {
    const parent = createGenesisGenome(createSeededRng(1986));

    const res = mutateGenomeDirected(parent, 'radical', createSeededRng(404), {
      pinnedGenes: ['body', 'head', 'pigment'],
      mutagen: 'radiation',
    });

    expect(res.pinnedApplied).toEqual(['body', 'head', 'pigment']);
    expect(res.mutagenApplied).toBe('radiation');
    expect(res.spilloverApplied).toBe(true);

    // Pinned modules match parent verbatim (even under radical + UV radiation!)
    expect(res.genome.segments).toEqual(parent.segments);
    expect(res.genome.allometricGradient).toBe(parent.allometricGradient);
    expect(res.genome.asymmetry).toBe(parent.asymmetry);
    expect(res.genome.headApparatus).toBe(parent.headApparatus);
    expect(res.genome.serrations).toBe(parent.serrations);
    expect(res.genome.eyeCount).toBe(parent.eyeCount);
    expect(res.genome.primaryHue).toBe(parent.primaryHue);
    expect(res.genome.glowIntensity).toBe(parent.glowIntensity);
  });

  it('applies mutagen trade-offs when target traits are unlocked', () => {
    const parent = { ...createGenesisGenome(createSeededRng(55)), asymmetry: 0.05, glowIntensity: 0.8 };

    const hox = mutateGenomeDirected(parent, 'subtle', createSeededRng(77), {
      mutagen: 'hox-pulse',
    });
    expect(hox.genome.asymmetry).toBeGreaterThan(parent.asymmetry);

    const chitin = mutateGenomeDirected(parent, 'subtle', createSeededRng(77), {
      mutagen: 'chitin-serum',
    });
    expect(chitin.genome.glowIntensity).toBeLessThan(parent.glowIntensity);

    const restored = applyGenePins(parent, chitin.genome, ['pigment']);
    expect(restored.glowIntensity).toBe(parent.glowIntensity);
  });

  it('reports accurate trade-off summaries for 0, 1, 2, and 3 pinned genes', () => {
    expect(getPinTradeOffSummary([], 'none').spilloverLevel).toBe('none');
    expect(getPinTradeOffSummary(['body'], 'none').spilloverLevel).toBe('none');
    expect(getPinTradeOffSummary(['body', 'limbs'], 'none').spilloverLevel).toBe('mild');
    expect(getPinTradeOffSummary(['body', 'limbs', 'head'], 'hox-pulse').spilloverLevel).toBe('high');
    expect(getPinTradeOffSummary(['body'], 'hox-pulse').note).toContain('Hox Pulse');
  });
});
