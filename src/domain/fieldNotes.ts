/**
 * Pure TypeScript catalog of contextual evolutionary biology Field Notes
 * and interactive Trait "Why?" inspection helpers.
 * Zero React, DOM, or Cloudflare Workers imports.
 */
import { BASE_FITNESS_SCORE, type FitnessEvaluation, type FitnessFactor } from './fitness';
import type { GenomeChange, MutationRoll } from './genetics';
import type { BiomorphGenome } from './types';

export type FieldNoteId =
  | 'blind-mutation'
  | 'genetic-drift'
  | 'evolutionary-tradeoff'
  | 'cumulative-selection'
  | 'pleiotropy-allometry'
  | 'macromutation'
  | 'copy-error'
  | 'selection-pressure'
  | 'apex-adaptation';

export interface FieldNote {
  id: FieldNoteId;
  eyebrow: string;
  title: string;
  summary: string;
  takeaway: string;
}

export const FIELD_NOTES: readonly FieldNote[] = [
  {
    id: 'blind-mutation',
    eyebrow: 'Core Principle',
    title: 'Blind Mutation',
    summary:
      'Every offspring mutates at random without peeking at the biome. Evolution only looks purposeful because selection keeps the rare lucky variants.',
    takeaway: 'Notice how both helpful and harmful shifts appear side by side.',
  },
  {
    id: 'genetic-drift',
    eyebrow: 'Neutral Evolution',
    title: 'Genetic Drift',
    summary:
      'Pigment hues and marking styles drifted with no direct fitness payoff in this biome. In real populations, neutral traits wander randomly across generations.',
    takeaway: 'Dashed chips mark neutral variations drifting freely without affecting fitness.',
  },
  {
    id: 'evolutionary-tradeoff',
    eyebrow: 'Constraints',
    title: 'Evolutionary Trade-off',
    summary:
      'No trait is a free superpower: heavy armor deters predators yet burns extra calories, and bright glow helps in darkness while drawing hungry eyes.',
    takeaway: 'Check Metabolism, Visibility, and Agility to see what each bonus costs.',
  },
  {
    id: 'cumulative-selection',
    eyebrow: 'Mount Improbable',
    title: 'Cumulative Selection',
    summary:
      'Complex forms are nearly impossible in a single lucky roll, yet reachable step by step. Keeping modest improvements climbs Mount Improbable rapidly.',
    takeaway: 'Watch your fitness curve rise across generations from your Gen 0 start.',
  },
  {
    id: 'pleiotropy-allometry',
    eyebrow: 'Evo-Devo',
    title: 'Pleiotropy & Allometry',
    summary:
      'Genes act as a growth recipe, not a coordinate blueprint. Shifting the allometric gradient rescales successive segments together, rippling through bulk and balance.',
    takeaway: 'Extreme growth gradients cause developmental strain even with neat shapes.',
  },
  {
    id: 'macromutation',
    eyebrow: 'Mutation Mechanics',
    title: 'Macromutation ("Hopeful Monster")',
    summary:
      'A Natural 6 triggers a rare, oversized leap in structure or proportion. Because mutations stay blind, bold leaps can land on a higher peak—or tumble sharply.',
    takeaway: 'Wild mutations show why big jumps often miss the biome’s sweet spot.',
  },
  {
    id: 'copy-error',
    eyebrow: 'Mutation Mechanics',
    title: 'Replication Error',
    summary:
      'A Natural 1 mimics a DNA copying slip during cell division—shrinking parts, dimming glow, or skewing symmetry. Most real mutations are mildly harmful or neutral.',
    takeaway: 'You can still select it to explore weird drift or recover later.',
  },
  {
    id: 'selection-pressure',
    eyebrow: 'Ecology',
    title: 'Selection Pressure',
    summary:
      'When the environment shifts—or a specimen enters the Living Biosphere—traits that once thrived can suddenly become liabilities that thin the lineage.',
    takeaway: 'Change a biome axis to watch fitness re-score instantaneously.',
  },
  {
    id: 'apex-adaptation',
    eyebrow: 'Fitness Landscape',
    title: 'Adaptive Peak',
    summary:
      'Crossing 90 fitness means this lineage sits near a local summit for the active biome. Still, every peak is temporary if the climate or threats change.',
    takeaway: 'Test your Apex Candidate inside the Living Biosphere or shift the biome.',
  },
] as const;

export const TOTAL_FIELD_NOTES = FIELD_NOTES.length;

const FIELD_NOTE_BY_ID: Readonly<Record<FieldNoteId, FieldNote>> = FIELD_NOTES.reduce(
  (acc, note) => {
    acc[note.id] = note;
    return acc;
  },
  {} as Record<FieldNoteId, FieldNote>,
);

export function getFieldNote(id: FieldNoteId): FieldNote {
  return FIELD_NOTE_BY_ID[id];
}

export function isFieldNoteId(value: unknown): value is FieldNoteId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FIELD_NOTE_BY_ID, value);
}

export interface BreedingFieldNoteInput {
  generation: number;
  startFitness: number;
  chosenFitness: number;
  prevParentFitness: number;
  parent: BiomorphGenome;
  child: BiomorphGenome;
  chosenRoll: MutationRoll;
  diff: readonly GenomeChange[];
  fitness: FitnessEvaluation;
  alreadySeenIds: ReadonlySet<FieldNoteId>;
}

/**
 * Selects the single highest-priority unseen Field Note after a breeding pick,
 * avoiding notification spam while surfacing concepts right after they happen.
 */
export function selectBreedingFieldNote(input: BreedingFieldNoteInput): FieldNoteId | null {
  const unseen = (id: FieldNoteId) => !input.alreadySeenIds.has(id);

  if (input.chosenFitness >= 90 && unseen('apex-adaptation')) {
    return 'apex-adaptation';
  }
  if (input.generation >= 3 && input.chosenFitness - input.startFitness >= 8 && unseen('cumulative-selection')) {
    return 'cumulative-selection';
  }
  if (input.chosenRoll.outcome === 'critical-leap' && unseen('macromutation')) {
    return 'macromutation';
  }
  if (input.chosenRoll.outcome === 'critical-miss' && unseen('copy-error')) {
    return 'copy-error';
  }
  if (
    (Math.abs(input.parent.allometricGradient - input.child.allometricGradient) >= 0.08 ||
      Math.abs(input.child.allometricGradient) > 0.22) &&
    unseen('pleiotropy-allometry')
  ) {
    return 'pleiotropy-allometry';
  }
  if (input.diff.some((change) => change.isNeutral) && unseen('genetic-drift')) {
    return 'genetic-drift';
  }
  if (input.fitness.pros.length > 0 && input.fitness.cons.length > 0 && unseen('evolutionary-tradeoff')) {
    return 'evolutionary-tradeoff';
  }
  if (input.prevParentFitness - input.chosenFitness >= 10 && unseen('selection-pressure')) {
    return 'selection-pressure';
  }
  if (input.generation >= 1 && unseen('blind-mutation')) {
    return 'blind-mutation';
  }

  return null;
}

/**
 * Checks whether a biome shift produced a sharp fitness drop worth explaining.
 */
export function selectBiomeShiftFieldNote(
  prevScore: number,
  nextScore: number,
  alreadySeenIds: ReadonlySet<FieldNoteId>,
): FieldNoteId | null {
  if (!alreadySeenIds.has('selection-pressure') && prevScore - nextScore >= 8) {
    return 'selection-pressure';
  }
  return null;
}

export interface AnatomyTraitInsight {
  id: string;
  label: string;
  value: string;
  why: string;
}

export interface AxisFactorGroup {
  axis: FitnessFactor['axis'];
  title: string;
  factors: FitnessFactor[];
}

export interface TraitInspectionReport {
  baselineScore: number;
  finalScore: number;
  rawScore: number;
  groups: AxisFactorGroup[];
  anatomy: AnatomyTraitInsight[];
}

const AXIS_TITLES: Readonly<Record<FitnessFactor['axis'], string>> = {
  terrain: 'Terrain Pressure',
  climate: 'Climate Pressure',
  threat: 'Threat Pressure',
  tradeoff: 'Physiological Trade-offs',
};

const AXIS_ORDER: readonly FitnessFactor['axis'][] = ['terrain', 'climate', 'threat', 'tradeoff'];

/**
 * Builds a structured educational breakdown explaining why a specimen scored
 * as it did in the active biome, plus what its key developmental genes do.
 */
export function buildTraitInspectionReport(
  genome: BiomorphGenome,
  fitness: FitnessEvaluation,
): TraitInspectionReport {
  const groups: AxisFactorGroup[] = AXIS_ORDER.map((axis) => ({
    axis,
    title: AXIS_TITLES[axis],
    factors: fitness.allFactors
      .filter((f) => f.axis === axis)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)),
  })).filter((g) => g.factors.length > 0);

  const tipCounts = new Map<string, number>();
  for (const limb of genome.limbPairs) {
    tipCounts.set(limb.tipType, (tipCounts.get(limb.tipType) ?? 0) + 1);
  }
  const tipSummary =
    tipCounts.size > 0
      ? Array.from(tipCounts.entries())
          .map(([tip, count]) => `${count}× ${tip}`)
          .join(', ')
      : 'none';

  const eyeLabel = genome.eyeCount === 1 ? 'eye' : 'eyes';
  const antennaLabel = genome.antennaCount === 1 ? 'antenna' : 'antennae';

  const anatomy: AnatomyTraitInsight[] = [
    {
      id: 'body-plan',
      label: 'Segmented Body Plan',
      value: `${genome.segments.length} ${genome.segments.length === 1 ? 'segment' : 'segments'}`,
      why: 'More segments increase torso mass and metabolic upkeep, while slender frames slip through tight or murky terrain.',
    },
    {
      id: 'limbs',
      label: 'Articulated Limbs',
      value: `${genome.limbPairs.length} ${genome.limbPairs.length === 1 ? 'pair' : 'pairs'} (${tipSummary})`,
      why: 'Limb tips specialize locomotion and defense (pads for silt, claws for rock/parasites, wings for canopy lift, tapers for depth).',
    },
    {
      id: 'armament',
      label: 'Head & Dorsal Armor',
      value: `${genome.headApparatus}${genome.serrations ? ' + serrations' : ''}`,
      why: 'Jaws, fangs, and dorsal ridges deter stalkers and swarms—at the cost of extra caloric drain and slower turns.',
    },
    {
      id: 'sensory',
      label: 'Sensory Organs',
      value: `${genome.eyeCount} ${eyeLabel} · ${genome.antennaCount} ${genome.antennaTip} ${antennaLabel}`,
      why: 'Larger eyes and longer antennae expand detection in pitch darkness and crystal caverns.',
    },
    {
      id: 'biolum',
      label: 'Pigment & Bioluminescence',
      value: `${Math.round(genome.glowIntensity * 100)}% glow · ${genome.markingsStyle}`,
      why: 'Pigment hue and markings often undergo neutral genetic drift, while bright glow trades stealth for deep-water prey attraction.',
    },
    {
      id: 'allometry',
      label: 'Allometric Growth Gradient',
      value: `${genome.allometricGradient >= 0 ? '+' : ''}${genome.allometricGradient.toFixed(2)}`,
      why: 'A single developmental gene rescales successive segments together (pleiotropy). Extreme gradients add developmental strain.',
    },
    {
      id: 'asymmetry',
      label: 'Bilateral Asymmetry',
      value: `${Math.round(genome.asymmetry * 100)}%`,
      why: 'Slight skew adds organic variety, while strong asymmetry (often from copy errors) creates steering drag.',
    },
  ];

  return {
    baselineScore: BASE_FITNESS_SCORE,
    finalScore: fitness.score,
    rawScore: fitness.rawScore,
    groups,
    anatomy,
  };
}
