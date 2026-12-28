import { clampGenome, cloneGenome, mutateGenome } from './genetics';
import { createSeededRng, type Rng } from './rng';
import type { BiomorphGenome, BodySegment, LimbPair } from './types';

/**
 * Pure TypeScript sexual recombination (crossover breeding) engine.
 * Zero React, DOM, or Cloudflare Workers imports.
 */

export type CrossoverTraitGroupId = 'body' | 'limbs' | 'head' | 'antennae' | 'pigment';
export type CrossoverSource = 'A' | 'B' | 'blend';
export type ParentSourceChoice = CrossoverSource | 'random';

export interface CrossoverTraitGroupMeta {
  id: CrossoverTraitGroupId;
  label: string;
  summary: string;
}

export const CROSSOVER_TRAIT_GROUPS: readonly CrossoverTraitGroupMeta[] = [
  { id: 'body', label: 'Body Plan', summary: 'Segments, proportions, allometry & asymmetry' },
  { id: 'limbs', label: 'Limb Pairs', summary: 'Pair count, angles, thickness & tips' },
  { id: 'head', label: 'Head & Armor', summary: 'Eyes, mouthparts & dorsal serrations' },
  { id: 'antennae', label: 'Antennae', summary: 'Count, length, curve & tip shape' },
  { id: 'pigment', label: 'Pigment & Glow', summary: 'Hues, markings & bioluminescence' },
];

export interface InheritanceRecord {
  groupId: CrossoverTraitGroupId;
  label: string;
  source: CrossoverSource;
  detail: string;
}

export interface CrossoverOptions {
  seed: number;
  groupRules?: Partial<Record<CrossoverTraitGroupId, ParentSourceChoice>>;
  mutationRate?: 'none' | 'subtle';
}

export interface CrossoverResult {
  id: string;
  genome: BiomorphGenome;
  inheritance: InheritanceRecord[];
  mutated: boolean;
}

function circularMeanHue(hueA: number, hueB: number): number {
  const safeA = Number.isFinite(hueA) ? ((hueA % 360) + 360) % 360 : 0;
  const safeB = Number.isFinite(hueB) ? ((hueB % 360) + 360) % 360 : 0;
  const radA = (safeA * Math.PI) / 180;
  const radB = (safeB * Math.PI) / 180;
  const sinSum = Math.sin(radA) + Math.sin(radB);
  const cosSum = Math.cos(radA) + Math.cos(radB);
  if (Math.abs(sinSum) < 1e-6 && Math.abs(cosSum) < 1e-6) {
    return Math.round(safeA) % 360;
  }
  const deg = (Math.atan2(sinSum, cosSum) * 180) / Math.PI;
  return Math.round(((deg % 360) + 360) % 360) % 360;
}

function resolveSource(choice: ParentSourceChoice | undefined, rng: Rng): CrossoverSource {
  if (choice === 'A' || choice === 'B' || choice === 'blend') {
    return choice;
  }
  const roll = rng.next();
  if (roll < 0.36) return 'A';
  if (roll < 0.72) return 'B';
  return 'blend';
}

function blendSegments(segA: readonly BodySegment[], segB: readonly BodySegment[], rng: Rng): BodySegment[] {
  if (segA.length === 0) return segB.map((s) => ({ ...s }));
  if (segB.length === 0) return segA.map((s) => ({ ...s }));
  const count = rng.chance(0.5)
    ? Math.floor((segA.length + segB.length) / 2)
    : Math.ceil((segA.length + segB.length) / 2);
  const out: BodySegment[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = segA[Math.min(i, segA.length - 1)]!;
    const b = segB[Math.min(i, segB.length - 1)]!;
    out.push({
      width: Math.round((a.width + b.width) / 2),
      height: Math.round((a.height + b.height) / 2),
      yOffset: Math.round((a.yOffset + b.yOffset) / 2),
    });
  }
  return out;
}

function blendLimbs(limbsA: readonly LimbPair[], limbsB: readonly LimbPair[], rng: Rng): LimbPair[] {
  if (limbsA.length === 0) return limbsB.map((l) => ({ ...l }));
  if (limbsB.length === 0) return limbsA.map((l) => ({ ...l }));
  const count = rng.chance(0.5)
    ? Math.floor((limbsA.length + limbsB.length) / 2)
    : Math.ceil((limbsA.length + limbsB.length) / 2);
  const out: LimbPair[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = limbsA[Math.min(i, limbsA.length - 1)]!;
    const b = limbsB[Math.min(i, limbsB.length - 1)]!;
    out.push({
      length1: Math.round((a.length1 + b.length1) / 2),
      length2: Math.round((a.length2 + b.length2) / 2),
      angle1: Math.round((a.angle1 + b.angle1) / 2),
      angle2: Math.round((a.angle2 + b.angle2) / 2),
      thickness: Number(((a.thickness + b.thickness) / 2).toFixed(1)),
      tipType: rng.chance(0.5) ? a.tipType : b.tipType,
    });
  }
  return out;
}

/**
 * Recombines two parent genomes into a hybrid offspring with explicit per-group
 * inheritance tracking (independent assortment or user-directed dominance/blending).
 */
export function recombineGenomes(
  rawParentA: BiomorphGenome,
  rawParentB: BiomorphGenome,
  options: CrossoverOptions,
): CrossoverResult {
  const parentA = clampGenome(cloneGenome(rawParentA));
  const parentB = clampGenome(cloneGenome(rawParentB));
  const rng = createSeededRng(options.seed);
  const rules = options.groupRules ?? {};

  const child = cloneGenome(parentA);
  const inheritance: InheritanceRecord[] = [];

  // 1. Body Plan
  const bodySrc = resolveSource(rules.body, rng);
  if (bodySrc === 'A') {
    child.segments = parentA.segments.map((s) => ({ ...s }));
    child.allometricGradient = parentA.allometricGradient;
    child.asymmetry = parentA.asymmetry;
    inheritance.push({
      groupId: 'body',
      label: 'Body Plan',
      source: 'A',
      detail: `${child.segments.length} segments`,
    });
  } else if (bodySrc === 'B') {
    child.segments = parentB.segments.map((s) => ({ ...s }));
    child.allometricGradient = parentB.allometricGradient;
    child.asymmetry = parentB.asymmetry;
    inheritance.push({
      groupId: 'body',
      label: 'Body Plan',
      source: 'B',
      detail: `${child.segments.length} segments`,
    });
  } else {
    child.segments = blendSegments(parentA.segments, parentB.segments, rng);
    child.allometricGradient = Number(
      ((parentA.allometricGradient + parentB.allometricGradient) / 2).toFixed(3),
    );
    child.asymmetry = Number(((parentA.asymmetry + parentB.asymmetry) / 2).toFixed(3));
    inheritance.push({
      groupId: 'body',
      label: 'Body Plan',
      source: 'blend',
      detail: `${child.segments.length} blended segments`,
    });
  }

  // 2. Limb Pairs
  const limbSrc = resolveSource(rules.limbs, rng);
  if (limbSrc === 'A') {
    child.limbPairs = parentA.limbPairs.map((l) => ({ ...l }));
    inheritance.push({
      groupId: 'limbs',
      label: 'Limb Pairs',
      source: 'A',
      detail: `${child.limbPairs.length} pairs (${child.limbPairs[0]?.tipType ?? 'taper'})`,
    });
  } else if (limbSrc === 'B') {
    child.limbPairs = parentB.limbPairs.map((l) => ({ ...l }));
    inheritance.push({
      groupId: 'limbs',
      label: 'Limb Pairs',
      source: 'B',
      detail: `${child.limbPairs.length} pairs (${child.limbPairs[0]?.tipType ?? 'taper'})`,
    });
  } else {
    child.limbPairs = blendLimbs(parentA.limbPairs, parentB.limbPairs, rng);
    inheritance.push({
      groupId: 'limbs',
      label: 'Limb Pairs',
      source: 'blend',
      detail: `${child.limbPairs.length} hybrid pairs`,
    });
  }

  // 3. Head & Armor
  const headSrc = resolveSource(rules.head, rng);
  if (headSrc === 'A') {
    child.eyeCount = parentA.eyeCount;
    child.eyeSize = parentA.eyeSize;
    child.eyeSpacing = parentA.eyeSpacing;
    child.headApparatus = parentA.headApparatus;
    child.serrations = parentA.serrations;
    inheritance.push({
      groupId: 'head',
      label: 'Head & Armor',
      source: 'A',
      detail: `${child.eyeCount} eyes · ${child.headApparatus}`,
    });
  } else if (headSrc === 'B') {
    child.eyeCount = parentB.eyeCount;
    child.eyeSize = parentB.eyeSize;
    child.eyeSpacing = parentB.eyeSpacing;
    child.headApparatus = parentB.headApparatus;
    child.serrations = parentB.serrations;
    inheritance.push({
      groupId: 'head',
      label: 'Head & Armor',
      source: 'B',
      detail: `${child.eyeCount} eyes · ${child.headApparatus}`,
    });
  } else {
    child.eyeCount = rng.chance(0.5) ? parentA.eyeCount : parentB.eyeCount;
    child.eyeSize = Number(((parentA.eyeSize + parentB.eyeSize) / 2).toFixed(1));
    child.eyeSpacing = Number(((parentA.eyeSpacing + parentB.eyeSpacing) / 2).toFixed(1));
    child.headApparatus = rng.chance(0.5) ? parentA.headApparatus : parentB.headApparatus;
    child.serrations = rng.chance(0.5) ? parentA.serrations : parentB.serrations;
    inheritance.push({
      groupId: 'head',
      label: 'Head & Armor',
      source: 'blend',
      detail: `${child.eyeCount} eyes · ${child.headApparatus}`,
    });
  }

  // 4. Antennae
  const antSrc = resolveSource(rules.antennae, rng);
  if (antSrc === 'A') {
    child.antennaCount = parentA.antennaCount;
    child.antennaLength = parentA.antennaLength;
    child.antennaCurve = parentA.antennaCurve;
    child.antennaTip = parentA.antennaTip;
    inheritance.push({
      groupId: 'antennae',
      label: 'Antennae',
      source: 'A',
      detail: `${child.antennaCount} ${child.antennaTip}`,
    });
  } else if (antSrc === 'B') {
    child.antennaCount = parentB.antennaCount;
    child.antennaLength = parentB.antennaLength;
    child.antennaCurve = parentB.antennaCurve;
    child.antennaTip = parentB.antennaTip;
    inheritance.push({
      groupId: 'antennae',
      label: 'Antennae',
      source: 'B',
      detail: `${child.antennaCount} ${child.antennaTip}`,
    });
  } else {
    child.antennaCount = rng.chance(0.5)
      ? Math.floor((parentA.antennaCount + parentB.antennaCount) / 2)
      : Math.ceil((parentA.antennaCount + parentB.antennaCount) / 2);
    child.antennaLength = Math.round((parentA.antennaLength + parentB.antennaLength) / 2);
    child.antennaCurve = Number(((parentA.antennaCurve + parentB.antennaCurve) / 2).toFixed(2));
    child.antennaTip = rng.chance(0.5) ? parentA.antennaTip : parentB.antennaTip;
    inheritance.push({
      groupId: 'antennae',
      label: 'Antennae',
      source: 'blend',
      detail: `${child.antennaCount} ${child.antennaTip}`,
    });
  }

  // 5. Pigment & Glow
  const pigSrc = resolveSource(rules.pigment, rng);
  if (pigSrc === 'A') {
    child.primaryHue = parentA.primaryHue;
    child.secondaryHue = parentA.secondaryHue;
    child.glowHue = parentA.glowHue;
    child.markingsCount = parentA.markingsCount;
    child.markingsStyle = parentA.markingsStyle;
    child.glowIntensity = parentA.glowIntensity;
    inheritance.push({
      groupId: 'pigment',
      label: 'Pigment & Glow',
      source: 'A',
      detail: `${Math.round(child.primaryHue)}° · ${child.markingsStyle}`,
    });
  } else if (pigSrc === 'B') {
    child.primaryHue = parentB.primaryHue;
    child.secondaryHue = parentB.secondaryHue;
    child.glowHue = parentB.glowHue;
    child.markingsCount = parentB.markingsCount;
    child.markingsStyle = parentB.markingsStyle;
    child.glowIntensity = parentB.glowIntensity;
    inheritance.push({
      groupId: 'pigment',
      label: 'Pigment & Glow',
      source: 'B',
      detail: `${Math.round(child.primaryHue)}° · ${child.markingsStyle}`,
    });
  } else {
    child.primaryHue = Math.round(circularMeanHue(parentA.primaryHue, parentB.primaryHue));
    child.secondaryHue = Math.round(circularMeanHue(parentA.secondaryHue, parentB.secondaryHue));
    child.glowHue = Math.round(circularMeanHue(parentA.glowHue, parentB.glowHue));
    child.markingsCount = Math.round((parentA.markingsCount + parentB.markingsCount) / 2);
    child.markingsStyle = rng.chance(0.5) ? parentA.markingsStyle : parentB.markingsStyle;
    child.glowIntensity = Number(((parentA.glowIntensity + parentB.glowIntensity) / 2).toFixed(2));
    inheritance.push({
      groupId: 'pigment',
      label: 'Pigment & Glow',
      source: 'blend',
      detail: `${Math.round(child.primaryHue)}° · ${child.markingsStyle}`,
    });
  }

  const clamped = clampGenome(child);
  const mutated = options.mutationRate === 'subtle';
  const finalGenome = mutated
    ? mutateGenome(clamped, 'subtle', createSeededRng(options.seed + 7919))
    : clamped;

  return {
    id: `hybrid-${options.seed}`,
    genome: finalGenome,
    inheritance,
    mutated,
  };
}

export function generateHybridLitter(
  parentA: BiomorphGenome,
  parentB: BiomorphGenome,
  seed: number,
  count: number = 4,
  groupRules?: Partial<Record<CrossoverTraitGroupId, ParentSourceChoice>>,
  mutationRate: 'none' | 'subtle' = 'none',
): CrossoverResult[] {
  const results: CrossoverResult[] = [];
  for (let i = 0; i < count; i += 1) {
    results.push(
      recombineGenomes(parentA, parentB, {
        seed: seed + i * 97,
        groupRules,
        mutationRate,
      }),
    );
  }
  return results;
}
