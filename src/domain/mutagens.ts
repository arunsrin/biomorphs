import {
  ANTENNA_TIP_TYPES,
  clampGenome,
  cloneGenome,
  EYE_COUNTS,
  GENOME_BOUNDS,
  HEAD_APPARATUS_TYPES,
  LIMB_TIP_TYPES,
  MARKINGS_STYLES,
  mutateGenomeWithRoll,
  type MutationRoll,
} from './genetics';
import type { Rng } from './rng';
import type { BiomorphGenome, MutationIntensity } from './types';

/**
 * Pure TypeScript gene pinning & targeted mutagen mechanics.
 *
 * BLIND MUTATION INVARIANT:
 * None of these functions accept EcosystemConfig, fitness scores, or target traits.
 * Pins preserve selected loci verbatim; mutagens bias variation toward anatomical
 * module families with honest developmental trade-offs.
 */

export type GenePinId = 'body' | 'limbs' | 'head' | 'antennae' | 'pigment';
export type TargetedMutagenId = 'none' | 'radiation' | 'hox-pulse' | 'chitin-serum';

export const MAX_PINNED_GENES = 3;

export interface GenePinMeta {
  id: GenePinId;
  label: string;
  shortLabel: string;
  description: string;
}

export const GENE_PIN_LOCI: readonly GenePinMeta[] = [
  { id: 'body', label: 'Body Plan', shortLabel: 'Body', description: 'Segments, allometry & asymmetry' },
  { id: 'limbs', label: 'Limb Pairs', shortLabel: 'Limbs', description: 'Pair count, lengths, angles & tips' },
  { id: 'head', label: 'Head & Armor', shortLabel: 'Head', description: 'Eyes, mouthparts & dorsal serrations' },
  { id: 'antennae', label: 'Antennae', shortLabel: 'Antennae', description: 'Count, length, curve & tip shape' },
  { id: 'pigment', label: 'Pigment & Glow', shortLabel: 'Pigment', description: 'Hues, markings & bioluminescence' },
];

export interface TargetedMutagenMeta {
  id: TargetedMutagenId;
  label: string;
  targetLoci: readonly GenePinId[];
  effect: string;
  tradeOff: string;
}

export const TARGETED_MUTAGENS: readonly TargetedMutagenMeta[] = [
  {
    id: 'none',
    label: 'Natural Drift',
    targetLoci: [],
    effect: 'Balanced undirected variation across all traits.',
    tradeOff: 'No extra instability or canalization cost.',
  },
  {
    id: 'radiation',
    label: 'UV Radiation',
    targetLoci: ['pigment', 'antennae'],
    effect: 'Accelerates pigment shifts, markings & antenna variation.',
    tradeOff: 'Adds mild asymmetry / copy-error drift.',
  },
  {
    id: 'hox-pulse',
    label: 'Hox Pulse',
    targetLoci: ['body', 'limbs'],
    effect: 'Biases variation toward segments, limbs & allometric scaling.',
    tradeOff: 'Heightens developmental instability (asymmetry).',
  },
  {
    id: 'chitin-serum',
    label: 'Chitin Surge',
    targetLoci: ['head'],
    effect: 'Focuses variation on eyes, mouthparts & dorsal armor spines.',
    tradeOff: 'Dulls bioluminescent glow intensity slightly.',
  },
];

export interface GenePinTradeOffSummary {
  pinCount: number;
  maxPins: number;
  spilloverLevel: 'none' | 'mild' | 'high';
  note: string;
}

export interface DirectedMutationOptions {
  pinnedGenes?: readonly GenePinId[];
  mutagen?: TargetedMutagenId;
}

export interface DirectedMutationResult {
  genome: BiomorphGenome;
  roll: MutationRoll;
  pinnedApplied: GenePinId[];
  mutagenApplied: TargetedMutagenId;
  spilloverApplied: boolean;
}

function wrapHue(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const mod = value % 360;
  return mod < 0 ? mod + 360 : mod;
}

export function normalizePinnedGenes(raw: readonly GenePinId[] | undefined): GenePinId[] {
  if (!raw || raw.length === 0) return [];
  const validIds = new Set<GenePinId>(GENE_PIN_LOCI.map((g) => g.id));
  const unique: GenePinId[] = [];
  for (const id of raw) {
    if (validIds.has(id) && !unique.includes(id)) {
      unique.push(id);
      if (unique.length >= MAX_PINNED_GENES) break;
    }
  }
  return unique;
}

export function getPinTradeOffSummary(
  pinnedGenes: readonly GenePinId[],
  mutagen: TargetedMutagenId = 'none',
): GenePinTradeOffSummary {
  const pins = normalizePinnedGenes(pinnedGenes);
  const count = pins.length;
  const mutagenMeta = TARGETED_MUTAGENS.find((m) => m.id === mutagen) ?? TARGETED_MUTAGENS[0]!;

  if (count === 0 && mutagen === 'none') {
    return {
      pinCount: 0,
      maxPins: MAX_PINNED_GENES,
      spilloverLevel: 'none',
      note: 'Natural blind variation — no traits locked.',
    };
  }

  const spilloverLevel: GenePinTradeOffSummary['spilloverLevel'] =
    count >= 3 ? 'high' : count >= 2 ? 'mild' : 'none';

  const parts: string[] = [];
  if (count === 1) {
    parts.push('1 trait locked (minimal spillover).');
  } else if (count === 2) {
    parts.push('2 traits locked: unlocked traits absorb mild spillover drift.');
  } else if (count >= 3) {
    parts.push('3/3 locked: high spillover drift on remaining traits.');
  }
  if (mutagen !== 'none') {
    parts.push(`${mutagenMeta.label}: ${mutagenMeta.tradeOff}`);
  }

  return {
    pinCount: count,
    maxPins: MAX_PINNED_GENES,
    spilloverLevel,
    note: parts.join(' '),
  };
}

/**
 * Restores every pinned trait module verbatim from `parent` onto `child`.
 */
export function applyGenePins(
  parent: BiomorphGenome,
  child: BiomorphGenome,
  pinnedGenes: readonly GenePinId[],
): BiomorphGenome {
  const pins = normalizePinnedGenes(pinnedGenes);
  if (pins.length === 0) return clampGenome(cloneGenome(child));

  const out = cloneGenome(child);
  const src = cloneGenome(parent);

  for (const pin of pins) {
    switch (pin) {
      case 'body':
        out.segments = src.segments.map((s) => ({ ...s }));
        out.allometricGradient = src.allometricGradient;
        out.asymmetry = src.asymmetry;
        break;
      case 'limbs':
        out.limbPairs = src.limbPairs.map((l) => ({ ...l }));
        break;
      case 'head':
        out.eyeCount = src.eyeCount;
        out.eyeSize = src.eyeSize;
        out.eyeSpacing = src.eyeSpacing;
        out.headApparatus = src.headApparatus;
        out.serrations = src.serrations;
        break;
      case 'antennae':
        out.antennaCount = src.antennaCount;
        out.antennaLength = src.antennaLength;
        out.antennaCurve = src.antennaCurve;
        out.antennaTip = src.antennaTip;
        break;
      case 'pigment':
        out.primaryHue = src.primaryHue;
        out.secondaryHue = src.secondaryHue;
        out.glowHue = src.glowHue;
        out.markingsCount = src.markingsCount;
        out.markingsStyle = src.markingsStyle;
        out.glowIntensity = src.glowIntensity;
        break;
    }
  }

  return clampGenome(out);
}

function applySpilloverToUnlocked(
  genome: BiomorphGenome,
  pinnedSet: ReadonlySet<GenePinId>,
  severity: 1 | 2,
  rng: Rng,
): void {
  const scale = severity === 2 ? 1.5 : 0.9;
  if (!pinnedSet.has('pigment')) {
    genome.primaryHue = wrapHue(genome.primaryHue + rng.gaussian(0, 18 * scale));
    genome.secondaryHue = wrapHue(genome.secondaryHue + rng.gaussian(0, 15 * scale));
    genome.glowIntensity = Math.max(
      GENOME_BOUNDS.glowIntensity.min,
      Math.min(GENOME_BOUNDS.glowIntensity.max, genome.glowIntensity + rng.gaussian(0, 0.14 * scale)),
    );
  }
  if (!pinnedSet.has('antennae')) {
    genome.antennaLength = Math.max(
      GENOME_BOUNDS.antennaLength.min,
      Math.min(GENOME_BOUNDS.antennaLength.max, genome.antennaLength + rng.gaussian(0, 6 * scale)),
    );
    genome.antennaCurve = Math.max(
      GENOME_BOUNDS.antennaCurve.min,
      Math.min(GENOME_BOUNDS.antennaCurve.max, genome.antennaCurve + rng.gaussian(0, 0.25 * scale)),
    );
  }
  if (!pinnedSet.has('body')) {
    genome.allometricGradient = Math.max(
      GENOME_BOUNDS.allometricGradient.min,
      Math.min(
        GENOME_BOUNDS.allometricGradient.max,
        genome.allometricGradient + rng.gaussian(0, 0.08 * scale),
      ),
    );
    genome.asymmetry = Math.max(
      GENOME_BOUNDS.asymmetry.min,
      Math.min(GENOME_BOUNDS.asymmetry.max, genome.asymmetry + rng.range(0.02, 0.1 * scale)),
    );
  }
  if (!pinnedSet.has('head') && severity === 2 && rng.chance(0.55)) {
    genome.eyeSize = Math.max(
      GENOME_BOUNDS.eyeSize.min,
      Math.min(GENOME_BOUNDS.eyeSize.max, genome.eyeSize + rng.gaussian(0, 1.4)),
    );
  }
  if (!pinnedSet.has('limbs') && severity === 2 && rng.chance(0.55)) {
    const idx = rng.int(0, genome.limbPairs.length - 1);
    const target = genome.limbPairs[idx];
    if (target) {
      genome.limbPairs[idx] = {
        ...target,
        angle1: target.angle1 + rng.gaussian(0, 0.35),
      };
    }
  }
}

function applyTargetedMutagen(
  genome: BiomorphGenome,
  mutagen: TargetedMutagenId,
  rng: Rng,
): void {
  switch (mutagen) {
    case 'none':
      return;
    case 'radiation':
      genome.primaryHue = wrapHue(genome.primaryHue + rng.range(24, 65) * (rng.chance(0.5) ? 1 : -1));
      genome.glowHue = wrapHue(genome.glowHue + rng.gaussian(0, 40));
      genome.markingsStyle = rng.pick(MARKINGS_STYLES);
      genome.antennaTip = rng.pick(ANTENNA_TIP_TYPES);
      genome.antennaLength += rng.range(-8, 12);
      // Trade-off: mild copy-error asymmetry
      genome.asymmetry += rng.range(0.06, 0.16);
      return;
    case 'hox-pulse':
      if (genome.segments.length < GENOME_BOUNDS.segments.max && rng.chance(0.55)) {
        const last = genome.segments[genome.segments.length - 1]!;
        genome.segments.push({
          width: last.width * rng.range(0.82, 1.16),
          height: last.height * rng.range(0.85, 1.14),
          yOffset: last.yOffset + rng.range(-4, 5),
        });
      } else if (genome.limbPairs.length < GENOME_BOUNDS.limbPairs.max && rng.chance(0.65)) {
        const ref = rng.pick(genome.limbPairs);
        genome.limbPairs.push({
          ...ref,
          tipType: rng.pick(LIMB_TIP_TYPES),
        });
      } else {
        genome.allometricGradient += (rng.chance(0.5) ? 1 : -1) * rng.range(0.1, 0.2);
      }
      // Trade-off: stronger developmental instability
      genome.asymmetry += rng.range(0.1, 0.24);
      return;
    case 'chitin-serum':
      genome.headApparatus = rng.pick(HEAD_APPARATUS_TYPES);
      genome.serrations = rng.chance(0.75) ? true : !genome.serrations;
      if (rng.chance(0.55)) {
        genome.eyeCount = rng.pick(EYE_COUNTS);
      }
      genome.eyeSize += rng.range(0.5, 2.2);
      // Trade-off: thick cuticle dims bioluminescence slightly
      genome.glowIntensity *= 0.72;
      return;
  }
}

/**
 * Biome-blind mutation with optional gene pinning (restored verbatim from parent)
 * and optional targeted mutagen + realistic mutational spillover trade-offs.
 */
export function mutateGenomeDirected(
  parent: BiomorphGenome,
  intensity: MutationIntensity,
  rng: Rng,
  options: DirectedMutationOptions = {},
): DirectedMutationResult {
  const pinnedApplied = normalizePinnedGenes(options.pinnedGenes);
  const rawMutagen = options.mutagen ?? 'none';
  const mutagenApplied: TargetedMutagenId = TARGETED_MUTAGENS.some((m) => m.id === rawMutagen)
    ? rawMutagen
    : 'none';
  const base = mutateGenomeWithRoll(parent, intensity, rng);
  const working = cloneGenome(base.genome);

  if (mutagenApplied !== 'none') {
    applyTargetedMutagen(working, mutagenApplied, rng);
  }

  const spilloverApplied = pinnedApplied.length >= 2;
  if (spilloverApplied) {
    applySpilloverToUnlocked(
      working,
      new Set(pinnedApplied),
      pinnedApplied.length >= 3 ? 2 : 1,
      rng,
    );
  }

  const finalGenome = applyGenePins(parent, working, pinnedApplied);
  return {
    genome: finalGenome,
    roll: base.roll,
    pinnedApplied,
    mutagenApplied,
    spilloverApplied,
  };
}
