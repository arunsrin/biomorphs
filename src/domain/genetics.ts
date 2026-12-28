import type { Rng } from './rng';
import type {
  AntennaTipType,
  BiomorphGenome,
  BodySegment,
  HeadApparatusType,
  LimbPair,
  LimbTipType,
  MarkingsStyle,
  MutationIntensity,
} from './types';

export const GENOME_SCHEMA_VERSION = 1;

export const LIMB_TIP_TYPES: readonly LimbTipType[] = ['claw', 'pad', 'taper', 'glow-orb', 'wing'];
export const ANTENNA_TIP_TYPES: readonly AntennaTipType[] = ['beaded', 'bulb', 'feather'];
export const HEAD_APPARATUS_TYPES: readonly HeadApparatusType[] = [
  'none',
  'proboscis',
  'mandibles',
  'fangs',
  'serrated-jaws',
];
export const MARKINGS_STYLES: readonly MarkingsStyle[] = ['stripes', 'dots', 'chevrons'];
export const EYE_COUNTS: readonly (1 | 2 | 4 | 6)[] = [1, 2, 4, 6];

export const GENOME_BOUNDS = {
  segments: { min: 2, max: 6 },
  limbPairs: { min: 1, max: 5 },
  segmentWidth: { min: 12, max: 56 },
  segmentHeight: { min: 12, max: 54 },
  yOffset: { min: -24, max: 24 },
  limbLength: { min: 12, max: 58 },
  limbAngle1: { min: -1.35, max: 1.35 },
  limbAngle2: { min: -1.45, max: 1.45 },
  limbThickness: { min: 2, max: 12 },
  antennaCount: { min: 0, max: 4 },
  antennaLength: { min: 8, max: 52 },
  antennaCurve: { min: -1, max: 1 },
  eyeSize: { min: 2.5, max: 10 },
  eyeSpacing: { min: 0.25, max: 1 },
  markingsCount: { min: 0, max: 8 },
  glowIntensity: { min: 0, max: 1 },
  asymmetry: { min: 0, max: 1 },
  allometricGradient: { min: -0.35, max: 0.35 },
} as const;

export interface GenomeChange {
  field: string;
  label: string;
  category: 'morphology' | 'sensory' | 'ornament' | 'development';
  isNeutral: boolean;
}

export type MutationDieFace = 1 | 2 | 3 | 4 | 5 | 6;
export type MutationRollOutcome = 'critical-miss' | 'normal' | 'critical-leap';

export interface MutationRoll {
  die: MutationDieFace;
  outcome: MutationRollOutcome;
}

export interface MutationResult {
  genome: BiomorphGenome;
  roll: MutationRoll;
}

const INTENSITY_CONFIG: Record<
  MutationIntensity,
  {
    numericScale: number;
    traitFlipChance: number;
    structuralChangeChance: number;
    colorShift: number;
  }
> = {
  subtle: {
    numericScale: 0.08,
    traitFlipChance: 0.08,
    structuralChangeChance: 0.05,
    colorShift: 12,
  },
  moderate: {
    numericScale: 0.18,
    traitFlipChance: 0.22,
    structuralChangeChance: 0.14,
    colorShift: 28,
  },
  radical: {
    numericScale: 0.36,
    traitFlipChance: 0.48,
    structuralChangeChance: 0.32,
    colorShift: 65,
  },
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function normalizeHue(hue: number): number {
  if (!Number.isFinite(hue)) return 0;
  const rounded = round2(((hue % 360) + 360) % 360);
  return rounded >= 360 ? 0 : rounded;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function nearestEyeCount(count: number): 1 | 2 | 4 | 6 {
  let best: 1 | 2 | 4 | 6 = 2;
  let bestDist = Infinity;
  for (const candidate of EYE_COUNTS) {
    const dist = Math.abs(count - candidate);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

function clampSegment(seg: BodySegment): BodySegment {
  return {
    width: round2(clamp(seg.width, GENOME_BOUNDS.segmentWidth.min, GENOME_BOUNDS.segmentWidth.max)),
    height: round2(
      clamp(seg.height, GENOME_BOUNDS.segmentHeight.min, GENOME_BOUNDS.segmentHeight.max),
    ),
    yOffset: round2(clamp(seg.yOffset, GENOME_BOUNDS.yOffset.min, GENOME_BOUNDS.yOffset.max)),
  };
}

function clampLimbPair(limb: LimbPair): LimbPair {
  return {
    length1: round2(clamp(limb.length1, GENOME_BOUNDS.limbLength.min, GENOME_BOUNDS.limbLength.max)),
    length2: round2(clamp(limb.length2, GENOME_BOUNDS.limbLength.min, GENOME_BOUNDS.limbLength.max)),
    angle1: round2(clamp(limb.angle1, GENOME_BOUNDS.limbAngle1.min, GENOME_BOUNDS.limbAngle1.max)),
    angle2: round2(clamp(limb.angle2, GENOME_BOUNDS.limbAngle2.min, GENOME_BOUNDS.limbAngle2.max)),
    thickness: round2(
      clamp(limb.thickness, GENOME_BOUNDS.limbThickness.min, GENOME_BOUNDS.limbThickness.max),
    ),
    tipType: LIMB_TIP_TYPES.includes(limb.tipType) ? limb.tipType : 'taper',
  };
}

export function cloneGenome(genome: BiomorphGenome): BiomorphGenome {
  return {
    ...genome,
    segments: genome.segments.map((s) => ({ ...s })),
    limbPairs: genome.limbPairs.map((l) => ({ ...l })),
  };
}

export function clampGenome(genome: BiomorphGenome): BiomorphGenome {
  const segments = genome.segments
    .slice(0, GENOME_BOUNDS.segments.max)
    .map(clampSegment);
  while (segments.length < GENOME_BOUNDS.segments.min) {
    segments.push({ width: 22, height: 22, yOffset: 0 });
  }

  const limbPairs = genome.limbPairs
    .slice(0, GENOME_BOUNDS.limbPairs.max)
    .map(clampLimbPair);
  while (limbPairs.length < GENOME_BOUNDS.limbPairs.min) {
    limbPairs.push({
      length1: 24,
      length2: 20,
      angle1: 0.35,
      angle2: 0.45,
      thickness: 4.5,
      tipType: 'taper',
    });
  }

  return {
    schemaVersion: GENOME_SCHEMA_VERSION,
    segments,
    limbPairs,
    antennaCount: Math.round(
      clamp(genome.antennaCount, GENOME_BOUNDS.antennaCount.min, GENOME_BOUNDS.antennaCount.max),
    ),
    antennaLength: round2(
      clamp(genome.antennaLength, GENOME_BOUNDS.antennaLength.min, GENOME_BOUNDS.antennaLength.max),
    ),
    antennaCurve: round2(
      clamp(genome.antennaCurve, GENOME_BOUNDS.antennaCurve.min, GENOME_BOUNDS.antennaCurve.max),
    ),
    antennaTip: ANTENNA_TIP_TYPES.includes(genome.antennaTip) ? genome.antennaTip : 'bulb',
    eyeCount: nearestEyeCount(genome.eyeCount),
    eyeSize: round2(clamp(genome.eyeSize, GENOME_BOUNDS.eyeSize.min, GENOME_BOUNDS.eyeSize.max)),
    eyeSpacing: round2(
      clamp(genome.eyeSpacing, GENOME_BOUNDS.eyeSpacing.min, GENOME_BOUNDS.eyeSpacing.max),
    ),
    headApparatus: HEAD_APPARATUS_TYPES.includes(genome.headApparatus)
      ? genome.headApparatus
      : 'none',
    serrations: Boolean(genome.serrations),
    primaryHue: normalizeHue(genome.primaryHue),
    secondaryHue: normalizeHue(genome.secondaryHue),
    glowHue: normalizeHue(genome.glowHue),
    markingsCount: Math.round(
      clamp(genome.markingsCount, GENOME_BOUNDS.markingsCount.min, GENOME_BOUNDS.markingsCount.max),
    ),
    markingsStyle: MARKINGS_STYLES.includes(genome.markingsStyle)
      ? genome.markingsStyle
      : 'stripes',
    glowIntensity: round2(
      clamp(genome.glowIntensity, GENOME_BOUNDS.glowIntensity.min, GENOME_BOUNDS.glowIntensity.max),
    ),
    asymmetry: round2(
      clamp(genome.asymmetry, GENOME_BOUNDS.asymmetry.min, GENOME_BOUNDS.asymmetry.max),
    ),
    allometricGradient: round2(
      clamp(
        genome.allometricGradient,
        GENOME_BOUNDS.allometricGradient.min,
        GENOME_BOUNDS.allometricGradient.max,
      ),
    ),
  };
}

/**
 * Generates a balanced primordial Generation 0 specimen from a deterministic RNG.
 */
export function createGenesisGenome(rng: Rng): BiomorphGenome {
  const primaryHue = rng.range(160, 220);
  return clampGenome({
    schemaVersion: GENOME_SCHEMA_VERSION,
    segments: [
      { width: rng.range(20, 26), height: rng.range(18, 24), yOffset: rng.range(-3, 2) },
      { width: rng.range(24, 32), height: rng.range(24, 30), yOffset: rng.range(-2, 3) },
      { width: rng.range(18, 26), height: rng.range(22, 30), yOffset: rng.range(-2, 3) },
    ],
    limbPairs: [
      {
        length1: rng.range(20, 28),
        length2: rng.range(16, 24),
        angle1: rng.range(0.15, 0.55),
        angle2: rng.range(0.2, 0.7),
        thickness: rng.range(4, 6),
        tipType: rng.pick(['taper', 'pad', 'claw']),
      },
      {
        length1: rng.range(22, 30),
        length2: rng.range(18, 26),
        angle1: rng.range(-0.45, 0.25),
        angle2: rng.range(0.25, 0.75),
        thickness: rng.range(3.5, 5.5),
        tipType: rng.pick(['taper', 'pad']),
      },
    ],
    antennaCount: 2,
    antennaLength: rng.range(18, 28),
    antennaCurve: rng.range(-0.35, 0.35),
    antennaTip: rng.pick(ANTENNA_TIP_TYPES),
    eyeCount: 2,
    eyeSize: rng.range(4.2, 5.8),
    eyeSpacing: rng.range(0.48, 0.7),
    headApparatus: rng.chance(0.5) ? 'none' : rng.pick(['proboscis', 'mandibles']),
    serrations: rng.chance(0.25),
    primaryHue,
    secondaryHue: primaryHue + rng.range(25, 55),
    glowHue: primaryHue - rng.range(10, 40),
    markingsCount: rng.int(1, 3),
    markingsStyle: rng.pick(MARKINGS_STYLES),
    glowIntensity: rng.range(0.15, 0.35),
    asymmetry: rng.range(0, 0.08),
    allometricGradient: rng.range(-0.06, 0.06),
  });
}

function jitter(value: number, min: number, max: number, scale: number, rng: Rng): number {
  const span = max - min;
  return clamp(value + rng.gaussian(0, span * scale), min, max);
}

/**
 * Rolls a deterministic 6-sided mutation die from the seeded RNG.
 * Natural 1 = copy error (developmental slip), 2-5 = standard drift, Natural 6 = 2x gene leap.
 */
export function rollMutationDie(rng: Rng): MutationRoll {
  const die = rng.int(1, 6) as MutationDieFace;
  const outcome: MutationRollOutcome =
    die === 1 ? 'critical-miss' : die === 6 ? 'critical-leap' : 'normal';
  return { die, outcome };
}

/**
 * BLIND MUTATION INVARIANT:
 * This function MUST NEVER accept EcosystemConfig, fitness scores, or target traits.
 * Variation is strictly undirected; only selection (player choice or biosphere survival)
 * introduces evolutionary direction.
 *
 * Returns both the mutated genome and the deterministic d6 mutation roll that scaled it.
 */
export function mutateGenomeWithRoll(
  parent: BiomorphGenome,
  intensity: MutationIntensity,
  rng: Rng,
): MutationResult {
  const roll = rollMutationDie(rng);
  const baseCfg = INTENSITY_CONFIG[intensity];
  const cfg =
    roll.outcome === 'critical-leap'
      ? {
          numericScale: baseCfg.numericScale * 2,
          traitFlipChance: Math.min(0.92, baseCfg.traitFlipChance * 2),
          structuralChangeChance: Math.min(0.85, baseCfg.structuralChangeChance * 2.5),
          colorShift: Math.min(120, baseCfg.colorShift * 2),
        }
      : roll.outcome === 'critical-miss'
        ? {
            numericScale: baseCfg.numericScale * 1.15,
            traitFlipChance: baseCfg.traitFlipChance,
            structuralChangeChance: baseCfg.structuralChangeChance,
            colorShift: baseCfg.colorShift,
          }
        : baseCfg;

  const next = cloneGenome(parent);
  let structuralMutated = false;

  // Continuous morphological drift
  next.segments = next.segments.map((seg) => ({
    width: jitter(
      seg.width,
      GENOME_BOUNDS.segmentWidth.min,
      GENOME_BOUNDS.segmentWidth.max,
      cfg.numericScale,
      rng,
    ),
    height: jitter(
      seg.height,
      GENOME_BOUNDS.segmentHeight.min,
      GENOME_BOUNDS.segmentHeight.max,
      cfg.numericScale,
      rng,
    ),
    yOffset: jitter(
      seg.yOffset,
      GENOME_BOUNDS.yOffset.min,
      GENOME_BOUNDS.yOffset.max,
      cfg.numericScale,
      rng,
    ),
  }));

  next.limbPairs = next.limbPairs.map((limb) => ({
    length1: jitter(
      limb.length1,
      GENOME_BOUNDS.limbLength.min,
      GENOME_BOUNDS.limbLength.max,
      cfg.numericScale,
      rng,
    ),
    length2: jitter(
      limb.length2,
      GENOME_BOUNDS.limbLength.min,
      GENOME_BOUNDS.limbLength.max,
      cfg.numericScale,
      rng,
    ),
    angle1: jitter(
      limb.angle1,
      GENOME_BOUNDS.limbAngle1.min,
      GENOME_BOUNDS.limbAngle1.max,
      cfg.numericScale,
      rng,
    ),
    angle2: jitter(
      limb.angle2,
      GENOME_BOUNDS.limbAngle2.min,
      GENOME_BOUNDS.limbAngle2.max,
      cfg.numericScale,
      rng,
    ),
    thickness: jitter(
      limb.thickness,
      GENOME_BOUNDS.limbThickness.min,
      GENOME_BOUNDS.limbThickness.max,
      cfg.numericScale,
      rng,
    ),
    tipType: rng.chance(cfg.traitFlipChance) ? rng.pick(LIMB_TIP_TYPES) : limb.tipType,
  }));

  // Structural macro-mutations (adding/removing segments or limb pairs)
  if (rng.chance(cfg.structuralChangeChance)) {
    if (rng.chance(0.5) && next.segments.length < GENOME_BOUNDS.segments.max) {
      const template = next.segments[next.segments.length - 1]!;
      next.segments.push({
        width: template.width * rng.range(0.75, 1.15),
        height: template.height * rng.range(0.75, 1.15),
        yOffset: template.yOffset + rng.range(-4, 4),
      });
      structuralMutated = true;
    } else if (next.segments.length > GENOME_BOUNDS.segments.min) {
      next.segments.pop();
      structuralMutated = true;
    }
  }

  if (rng.chance(cfg.structuralChangeChance)) {
    if (rng.chance(0.5) && next.limbPairs.length < GENOME_BOUNDS.limbPairs.max) {
      const template = rng.pick(next.limbPairs);
      next.limbPairs.push({
        ...template,
        angle1: template.angle1 + rng.range(-0.35, 0.35),
        tipType: rng.chance(0.4) ? rng.pick(LIMB_TIP_TYPES) : template.tipType,
      });
      structuralMutated = true;
    } else if (next.limbPairs.length > GENOME_BOUNDS.limbPairs.min) {
      next.limbPairs.pop();
      structuralMutated = true;
    }
  }

  // Sensory & cranial apparatus
  if (rng.chance(cfg.traitFlipChance * 0.7)) {
    const delta = rng.chance(0.5) ? 1 : -1;
    next.antennaCount = clamp(
      next.antennaCount + delta,
      GENOME_BOUNDS.antennaCount.min,
      GENOME_BOUNDS.antennaCount.max,
    );
  }
  next.antennaLength = jitter(
    next.antennaLength,
    GENOME_BOUNDS.antennaLength.min,
    GENOME_BOUNDS.antennaLength.max,
    cfg.numericScale,
    rng,
  );
  next.antennaCurve = jitter(
    next.antennaCurve,
    GENOME_BOUNDS.antennaCurve.min,
    GENOME_BOUNDS.antennaCurve.max,
    cfg.numericScale,
    rng,
  );
  if (rng.chance(cfg.traitFlipChance)) {
    next.antennaTip = rng.pick(ANTENNA_TIP_TYPES);
  }

  if (rng.chance(cfg.traitFlipChance * 0.65)) {
    next.eyeCount = rng.pick(EYE_COUNTS);
  }
  next.eyeSize = jitter(
    next.eyeSize,
    GENOME_BOUNDS.eyeSize.min,
    GENOME_BOUNDS.eyeSize.max,
    cfg.numericScale,
    rng,
  );
  next.eyeSpacing = jitter(
    next.eyeSpacing,
    GENOME_BOUNDS.eyeSpacing.min,
    GENOME_BOUNDS.eyeSpacing.max,
    cfg.numericScale,
    rng,
  );

  if (rng.chance(cfg.traitFlipChance * 0.75)) {
    next.headApparatus = rng.pick(HEAD_APPARATUS_TYPES);
  }
  if (rng.chance(cfg.traitFlipChance * 0.65)) {
    next.serrations = !next.serrations;
  }

  // Pigmentation, bioluminescence & developmental pleiotropy
  next.primaryHue = normalizeHue(next.primaryHue + rng.gaussian(0, cfg.colorShift));
  next.secondaryHue = normalizeHue(next.secondaryHue + rng.gaussian(0, cfg.colorShift));
  next.glowHue = normalizeHue(next.glowHue + rng.gaussian(0, cfg.colorShift));
  next.glowIntensity = jitter(
    next.glowIntensity,
    GENOME_BOUNDS.glowIntensity.min,
    GENOME_BOUNDS.glowIntensity.max,
    cfg.numericScale,
    rng,
  );
  next.asymmetry = jitter(
    next.asymmetry,
    GENOME_BOUNDS.asymmetry.min,
    GENOME_BOUNDS.asymmetry.max,
    cfg.numericScale * 0.7,
    rng,
  );
  next.allometricGradient = jitter(
    next.allometricGradient,
    GENOME_BOUNDS.allometricGradient.min,
    GENOME_BOUNDS.allometricGradient.max,
    cfg.numericScale * 0.9,
    rng,
  );

  if (rng.chance(cfg.traitFlipChance * 0.6)) {
    const delta = rng.chance(0.5) ? 1 : -1;
    next.markingsCount = clamp(
      next.markingsCount + delta,
      GENOME_BOUNDS.markingsCount.min,
      GENOME_BOUNDS.markingsCount.max,
    );
  }
  if (rng.chance(cfg.traitFlipChance * 0.7)) {
    next.markingsStyle = rng.pick(MARKINGS_STYLES);
  }

  // Natural 6: guarantee a visible undirected macromutation / developmental leap
  if (roll.outcome === 'critical-leap' && !structuralMutated) {
    if (next.segments.length < GENOME_BOUNDS.segments.max && rng.chance(0.5)) {
      const template = next.segments[next.segments.length - 1]!;
      next.segments.push({
        width: template.width * rng.range(0.8, 1.2),
        height: template.height * rng.range(0.8, 1.2),
        yOffset: template.yOffset + rng.range(-5, 5),
      });
    } else if (next.limbPairs.length < GENOME_BOUNDS.limbPairs.max) {
      const template = rng.pick(next.limbPairs);
      next.limbPairs.push({
        ...template,
        angle1: template.angle1 + rng.range(-0.4, 0.4),
        tipType: rng.chance(0.5) ? rng.pick(LIMB_TIP_TYPES) : template.tipType,
      });
    } else {
      const direction =
        next.allometricGradient > 0.2
          ? -1
          : next.allometricGradient < -0.2
            ? 1
            : rng.chance(0.5)
              ? 1
              : -1;
      next.allometricGradient += direction * rng.range(0.14, 0.24);
    }
  }

  // Natural 1: blind developmental copy error / transcription slip
  if (roll.outcome === 'critical-miss') {
    next.asymmetry += rng.range(0.18, 0.38);

    const shrinkFactor = rng.range(0.68, 0.82);
    if (rng.chance(0.5)) {
      const idx = rng.int(0, next.segments.length - 1);
      const targetSeg = next.segments[idx]!;
      next.segments[idx] = {
        ...targetSeg,
        width: targetSeg.width * shrinkFactor,
        height: targetSeg.height * shrinkFactor,
      };
    } else {
      const idx = rng.int(0, next.limbPairs.length - 1);
      const targetLimb = next.limbPairs[idx]!;
      next.limbPairs[idx] = {
        ...targetLimb,
        length1: targetLimb.length1 * shrinkFactor,
        length2: targetLimb.length2 * shrinkFactor,
        thickness: targetLimb.thickness * shrinkFactor,
      };
    }

    next.glowIntensity *= 0.55;

    if (next.antennaCount > GENOME_BOUNDS.antennaCount.min && rng.chance(0.55)) {
      next.antennaCount -= 1;
    } else if (next.serrations && rng.chance(0.6)) {
      next.serrations = false;
    } else if (next.eyeSize > GENOME_BOUNDS.eyeSize.min) {
      next.eyeSize *= 0.8;
    }
  }

  return { genome: clampGenome(next), roll };
}

/**
 * BLIND MUTATION INVARIANT:
 * This function MUST NEVER accept EcosystemConfig, fitness scores, or target traits.
 * Variation is strictly undirected; only selection (player choice or biosphere survival)
 * introduces evolutionary direction.
 */
export function mutateGenome(
  parent: BiomorphGenome,
  intensity: MutationIntensity,
  rng: Rng,
): BiomorphGenome {
  return mutateGenomeWithRoll(parent, intensity, rng).genome;
}

/**
 * Summarizes discrete & meaningful shifts between a parent and offspring genome.
 * Useful for Field Notes ("Genetic Drift", "Pleiotropy", "Macro-mutation") in later slices.
 */
export function diffGenomes(parent: BiomorphGenome, child: BiomorphGenome): GenomeChange[] {
  const changes: GenomeChange[] = [];

  if (parent.segments.length !== child.segments.length) {
    changes.push({
      field: 'segments',
      label: `Segments ${parent.segments.length} → ${child.segments.length}`,
      category: 'morphology',
      isNeutral: false,
    });
  }
  if (parent.limbPairs.length !== child.limbPairs.length) {
    changes.push({
      field: 'limbPairs',
      label: `Limb pairs ${parent.limbPairs.length} → ${child.limbPairs.length}`,
      category: 'morphology',
      isNeutral: false,
    });
  }
  if (parent.headApparatus !== child.headApparatus) {
    changes.push({
      field: 'headApparatus',
      label: `Mouthpart: ${parent.headApparatus} → ${child.headApparatus}`,
      category: 'morphology',
      isNeutral: false,
    });
  }
  if (parent.serrations !== child.serrations) {
    changes.push({
      field: 'serrations',
      label: child.serrations ? 'Gained dorsal serrations' : 'Lost dorsal serrations',
      category: 'morphology',
      isNeutral: false,
    });
  }
  if (parent.eyeCount !== child.eyeCount) {
    changes.push({
      field: 'eyeCount',
      label: `Eyes ${parent.eyeCount} → ${child.eyeCount}`,
      category: 'sensory',
      isNeutral: false,
    });
  }
  if (parent.antennaTip !== child.antennaTip) {
    changes.push({
      field: 'antennaTip',
      label: `Antenna tip: ${parent.antennaTip} → ${child.antennaTip}`,
      category: 'sensory',
      isNeutral: false,
    });
  }
  if (Math.abs(parent.allometricGradient - child.allometricGradient) >= 0.08) {
    changes.push({
      field: 'allometricGradient',
      label: 'Allometric growth gradient shifted',
      category: 'development',
      isNeutral: false,
    });
  }
  const hueDiff = Math.min(
    Math.abs(parent.primaryHue - child.primaryHue),
    360 - Math.abs(parent.primaryHue - child.primaryHue),
  );
  if (hueDiff >= 20) {
    changes.push({
      field: 'primaryHue',
      label: 'Primary pigment drifted',
      category: 'ornament',
      isNeutral: true,
    });
  }
  if (parent.markingsStyle !== child.markingsStyle) {
    changes.push({
      field: 'markingsStyle',
      label: `Markings: ${parent.markingsStyle} → ${child.markingsStyle}`,
      category: 'ornament',
      isNeutral: true,
    });
  }

  return changes;
}
