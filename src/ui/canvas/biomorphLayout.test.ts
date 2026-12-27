import { describe, expect, it } from 'vitest';
import {
  createGenesisGenome,
  createSeededRng,
  EYE_COUNTS,
  GENOME_BOUNDS,
  type BiomorphGenome,
} from '../../domain';
import {
  computeAllometricScale,
  computeBiomorphLayout,
  computeFitScale,
} from './biomorphLayout';

function makeExtremeGenome(): BiomorphGenome {
  return {
    schemaVersion: 1,
    segments: Array.from({ length: GENOME_BOUNDS.segments.max }, () => ({
      width: GENOME_BOUNDS.segmentWidth.max,
      height: GENOME_BOUNDS.segmentHeight.max,
      yOffset: GENOME_BOUNDS.yOffset.max,
    })),
    limbPairs: Array.from({ length: GENOME_BOUNDS.limbPairs.max }, (_, idx) => ({
      length1: GENOME_BOUNDS.limbLength.max,
      length2: GENOME_BOUNDS.limbLength.max,
      angle1: idx % 2 === 0 ? GENOME_BOUNDS.limbAngle1.max : GENOME_BOUNDS.limbAngle1.min,
      angle2: GENOME_BOUNDS.limbAngle2.max,
      thickness: GENOME_BOUNDS.limbThickness.max,
      tipType: idx % 2 === 0 ? 'wing' : 'glow-orb',
    })),
    antennaCount: GENOME_BOUNDS.antennaCount.max,
    antennaLength: GENOME_BOUNDS.antennaLength.max,
    antennaCurve: GENOME_BOUNDS.antennaCurve.max,
    antennaTip: 'feather',
    eyeCount: 6,
    eyeSize: GENOME_BOUNDS.eyeSize.max,
    eyeSpacing: GENOME_BOUNDS.eyeSpacing.max,
    headApparatus: 'proboscis',
    serrations: true,
    primaryHue: 190,
    secondaryHue: 250,
    glowHue: 165,
    markingsCount: GENOME_BOUNDS.markingsCount.max,
    markingsStyle: 'chevrons',
    glowIntensity: GENOME_BOUNDS.glowIntensity.max,
    asymmetry: GENOME_BOUNDS.asymmetry.max,
    allometricGradient: GENOME_BOUNDS.allometricGradient.max,
  };
}

describe('biomorphLayout', () => {
  it('computes bounded allometric scaling factors', () => {
    expect(computeAllometricScale(0, 0.35)).toBe(1);
    expect(computeAllometricScale(3, 0.35)).toBeGreaterThan(1);
    expect(computeAllometricScale(3, -0.35)).toBeLessThan(1);
    expect(computeAllometricScale(10, 1)).toBe(1.65);
    expect(computeAllometricScale(10, -1)).toBe(0.45);
    expect(computeAllometricScale(2, Number.NaN)).toBe(1);
  });

  it('produces finite centered geometry for genesis and extreme genomes', () => {
    const genesis = createGenesisGenome(createSeededRng(42));
    for (const genome of [genesis, makeExtremeGenome()]) {
      const layout = computeBiomorphLayout(genome, { time: 0.75, animated: true });
      expect(layout.segments).toHaveLength(genome.segments.length);
      expect(layout.limbs).toHaveLength(genome.limbPairs.length * 2);
      expect(layout.antennae).toHaveLength(genome.antennaCount);
      expect(layout.eyes).toHaveLength(genome.eyeCount);
      expect(Number.isFinite(layout.bounds.width)).toBe(true);
      expect(Number.isFinite(layout.bounds.height)).toBe(true);
      expect(layout.bounds.width).toBeGreaterThan(0);
      expect(layout.bounds.height).toBeGreaterThan(0);

      for (const seg of layout.segments) {
        expect(Number.isFinite(seg.cx)).toBe(true);
        expect(Number.isFinite(seg.cy)).toBe(true);
        expect(seg.rx).toBeGreaterThan(0);
        expect(seg.ry).toBeGreaterThan(0);
      }
    }
  });

  it('applies breathing pulse and sway when animated, and stays static when disabled', () => {
    const genome = createGenesisGenome(createSeededRng(101));
    const t0 = computeBiomorphLayout(genome, { time: 0, animated: true });
    const t1 = computeBiomorphLayout(genome, { time: Math.PI / (2 * 2.4), animated: true });
    expect(t1.breathPhase).not.toBeCloseTo(t0.breathPhase, 3);
    expect(t1.segments[1].rx).not.toBeCloseTo(t0.segments[1].rx, 4);

    const staticA = computeBiomorphLayout(genome, { time: 0, animated: false });
    const staticB = computeBiomorphLayout(genome, { time: 12.3, animated: false });
    expect(staticA.breathPhase).toBe(0);
    expect(staticB.breathPhase).toBe(0);
    expect(staticB.segments[1].rx).toBe(staticA.segments[1].rx);
    expect(staticB.limbs[0].tip.x).toBe(staticA.limbs[0].tip.x);
  });

  it('biases right-side limb length when asymmetry > 0', () => {
    const base = createGenesisGenome(createSeededRng(7));
    base.asymmetry = 0.8;
    const layout = computeBiomorphLayout(base, { animated: false });
    const left = layout.limbs.find((l) => l.pairIndex === 0 && l.side === -1)!;
    const right = layout.limbs.find((l) => l.pairIndex === 0 && l.side === 1)!;
    expect(right.length1).toBeGreaterThan(left.length1);
  });

  it('places the exact eye count for every valid EYE_COUNTS value', () => {
    const base = createGenesisGenome(createSeededRng(9));
    for (const count of EYE_COUNTS) {
      const layout = computeBiomorphLayout({ ...base, eyeCount: count }, { animated: false });
      expect(layout.eyes).toHaveLength(count);
    }
  });

  it('computes uniform fitScale respecting padding across thumbnail and poster sizes', () => {
    const layout = computeBiomorphLayout(makeExtremeGenome(), { animated: false });
    const thumbScale = computeFitScale(layout.bounds, 56, 56, 0.14);
    const posterScale = computeFitScale(layout.bounds, 1024, 1024, 0.13);
    expect(thumbScale).toBeGreaterThan(0);
    expect(posterScale).toBeGreaterThan(thumbScale);
    expect(layout.bounds.width * posterScale).toBeLessThanOrEqual(1024 * 0.74 + 0.01);
    expect(layout.bounds.height * posterScale).toBeLessThanOrEqual(1024 * 0.74 + 0.01);

    const nanPadScale = computeFitScale(layout.bounds, 200, 200, Number.NaN);
    expect(Number.isFinite(nanPadScale)).toBe(true);
    expect(nanPadScale).toBeGreaterThan(0);
  });

  it('expands bounds to cover dorsal serrations and glow-orb halos, and supports 0/1/4 antennae', () => {
    const base = createGenesisGenome(createSeededRng(33));
    const serrated = computeBiomorphLayout({ ...base, serrations: true }, { animated: false });
    const maxSeg = serrated.segments.reduce((acc, s) => (s.rx > acc.rx ? s : acc));
    const expectedSpinePad = Math.max(4, maxSeg.rx * 0.34) + 1;
    expect(serrated.bounds.maxX).toBeGreaterThanOrEqual(maxSeg.cx + maxSeg.rx + expectedSpinePad - 0.01);

    const orbed = computeBiomorphLayout(
      {
        ...base,
        glowIntensity: 1,
        limbPairs: base.limbPairs.map((l) => ({ ...l, thickness: 12, tipType: 'glow-orb' })),
      },
      { animated: false },
    );
    const orbLimb = orbed.limbs[0];
    const orbR = Math.max(4.2, orbLimb.thickness * 1.15);
    expect(orbed.bounds.maxX).toBeGreaterThanOrEqual(orbLimb.tip.x + orbR * 1.5 - 0.01);

    for (const antennaCount of [0, 1, 4]) {
      const antLayout = computeBiomorphLayout({ ...base, antennaCount }, { animated: false });
      expect(antLayout.antennae).toHaveLength(antennaCount);
    }
  });
});
