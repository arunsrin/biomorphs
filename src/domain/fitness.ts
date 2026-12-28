import type { BiomorphGenome, EcosystemConfig, LimbTipType } from './types';

export interface FitnessFactor {
  id: string;
  label: string;
  delta: number;
  axis: 'terrain' | 'climate' | 'threat' | 'tradeoff';
  explanation: string;
}

export const BASE_FITNESS_SCORE = 52;

export interface FitnessEvaluation {
  score: number;
  rawScore: number;
  /** Top 4 positive modifiers (for compact card chips). */
  pros: FitnessFactor[];
  /** Top 4 negative modifiers (for compact card chips). */
  cons: FitnessFactor[];
  /** Complete unsliced list of modifiers whose deltas sum to rawScore - BASE_FITNESS_SCORE. */
  allFactors: FitnessFactor[];
  /** Relative metabolic upkeep (higher = drains energy faster in Biosphere). */
  metabolicCost: number;
  /** Relative silhouette/glow visibility (higher = easier for sight hunters to spot). */
  visibilityRisk: number;
  /** Relative movement agility (higher = sharper steering & escape speed). */
  agility: number;
  isApexCandidate: boolean;
}

function countTips(genome: BiomorphGenome, tip: LimbTipType): number {
  return genome.limbPairs.filter((l) => l.tipType === tip).length;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Evaluates a genome's morphological traits against an active EcosystemConfig,
 * enforcing explicit evolutionary trade-offs (every advantage carries a cost).
 */
export function calculateFitness(
  genome: BiomorphGenome,
  ecosystem: EcosystemConfig,
): FitnessEvaluation {
  const factors: FitnessFactor[] = [];
  const push = (
    id: string,
    label: string,
    delta: number,
    axis: FitnessFactor['axis'],
    explanation: string,
  ) => {
    if (Math.abs(delta) < 0.5) return;
    factors.push({ id, label, delta: Math.round(delta), axis, explanation });
  };

  // Derived developmental morphology (allometric gradient scales successive segments & limbs)
  const effectiveSegments = genome.segments.map((seg, idx) => {
    const scale = Math.max(0.55, Math.min(1.6, 1 + genome.allometricGradient * idx));
    return { width: seg.width * scale, height: seg.height * scale };
  });

  const bodyArea = effectiveSegments.reduce((sum, s) => sum + s.width * s.height, 0);
  const avgWidth = average(effectiveSegments.map((s) => s.width));
  const avgLimbLength = average(genome.limbPairs.map((l) => l.length1 + l.length2));
  const avgThickness = average(genome.limbPairs.map((l) => l.thickness));

  const wings = countTips(genome, 'wing');
  const claws = countTips(genome, 'claw');
  const pads = countTips(genome, 'pad');
  const tapers = countTips(genome, 'taper');
  const glowOrbs = countTips(genome, 'glow-orb');

  const hasWeapon =
    genome.headApparatus === 'mandibles' ||
    genome.headApparatus === 'fangs' ||
    genome.headApparatus === 'serrated-jaws';
  const hasProboscis = genome.headApparatus === 'proboscis';

  // Core physical trade-offs (biome-independent physiology)
  const metabolicCost =
    bodyArea / 1400 +
    genome.limbPairs.length * 0.22 +
    (genome.serrations ? 0.35 : 0) +
    genome.glowIntensity * 0.45 +
    (hasWeapon ? 0.25 : 0);

  const visibilityRisk =
    genome.glowIntensity * 0.65 +
    glowOrbs * 0.18 +
    Math.min(0.4, bodyArea / 10000) +
    wings * 0.12;

  const agility = Math.max(
    0.2,
    1.1 +
      wings * 0.22 +
      tapers * 0.14 -
      bodyArea / 5500 -
      (genome.serrations ? 0.14 : 0) -
      Math.max(0, avgThickness - 6) * 0.05,
  );

  // Baseline physiology trade-off feedback
  if (metabolicCost > 2.8) {
    push(
      'high-metabolism',
      'Heavy Metabolic Load',
      -(metabolicCost - 2.6) * 6,
      'tradeoff',
      'Large mass, armor, and glow demand continuous caloric intake.',
    );
  }
  if (genome.asymmetry > 0.35) {
    push(
      'asymmetry-drag',
      'Asymmetric Drag',
      -(genome.asymmetry - 0.35) * 14,
      'tradeoff',
      'Strong left-right imbalance destabilizes locomotion and steering.',
    );
  }
  if (Math.abs(genome.allometricGradient) > 0.22) {
    push(
      'extreme-allometry',
      'Developmental Strain',
      -(Math.abs(genome.allometricGradient) - 0.22) * 28,
      'tradeoff',
      'Extreme growth gradients distort limb-to-torso balance (pleiotropy cost).',
    );
  }

  // --- Terrain axis ---
  switch (ecosystem.terrain) {
    case 'murky-swamp':
      push(
        'swamp-pads',
        'Broad Silt Pads',
        pads * 9,
        'terrain',
        'Wide pads distribute weight across soft mud and submerged roots.',
      );
      push(
        'swamp-streamline',
        'Streamlined Hull',
        avgWidth < 28 ? 8 : -7,
        'terrain',
        'Narrow segments slip smoothly through murky reeds.',
      );
      if (wings > 0) {
        push('swamp-wings', 'Soggy Wings', -wings * 4, 'terrain', 'Wing membranes foul easily in thick muck.');
      }
      break;
    case 'basalt-crags':
      push('crags-claws', 'Rock-Grip Claws', claws * 10, 'terrain', 'Hooked claws anchor against sheer basalt ledges.');
      push(
        'crags-stout',
        'Stout Limb Joints',
        avgThickness >= 5.5 ? 7 : -6,
        'terrain',
        'Thicker limbs withstand sharp volcanic impacts.',
      );
      if (bodyArea > 2600) {
        push('crags-bulk', 'Unwieldy Frame', -8, 'terrain', 'Excess torso bulk raises fall risk on narrow crags.');
      }
      break;
    case 'cloud-canopy':
      push('canopy-wings', 'Glider Wings', wings * 12, 'terrain', 'Winged limbs convert updrafts into effortless lift.');
      push(
        'canopy-light',
        'Featherweight Build',
        bodyArea < 2100 ? 9 : -8,
        'terrain',
        'Low mass stays aloft longer between thermal currents.',
      );
      if (genome.antennaTip === 'feather' && genome.antennaCount > 0) {
        push('canopy-feather', 'Barometric Antennae', 7, 'terrain', 'Feathered tips sense micro-shifts in wind shear.');
      }
      break;
    case 'glass-desert':
      push(
        'desert-legs',
        'Strider Reach',
        avgLimbLength > 48 ? 8 : -4,
        'terrain',
        'Long legs lift the torso above scorching silica flats.',
      );
      push(
        'desert-stealth',
        'Sun-Damped Shell',
        genome.glowIntensity < 0.35 ? 7 : -9,
        'terrain',
        'Low bioluminescence avoids heat waste and mirror glare.',
      );
      if (pads > 0) {
        push('desert-pads', 'Heat-Shield Pads', pads * 6, 'terrain', 'Wide pads resist sinking into loose glass sand.');
      }
      break;
    case 'abyssal-trench':
      push(
        'abyss-glow',
        'Abyssal Bioluminescence',
        genome.glowIntensity * 14 + glowOrbs * 6,
        'terrain',
        'Controlled glow attracts curious prey in deep pelagic darkness.',
      );
      push('abyss-taper', 'Hydrodynamic Taper', tapers * 8, 'terrain', 'Tapered limbs reduce drag under crushing depth.');
      push(
        'abyss-eyes',
        'Low-Light Optics',
        genome.eyeSize >= 5.5 ? 7 : -5,
        'terrain',
        'Enlarged eyes capture faint bioluminescent flashes.',
      );
      break;
    case 'crystalline-caverns':
      push(
        'cavern-antennae',
        'Echo Antennae',
        genome.antennaCount >= 2 && genome.antennaLength >= 24 ? 9 : -5,
        'terrain',
        'Long antennae map narrow crystal corridors without collision.',
      );
      push(
        'cavern-agile',
        'Nimble Proportions',
        avgWidth < 29 ? 8 : -7,
        'terrain',
        'Slender segments thread cleanly between jagged mineral spires.',
      );
      break;
  }

  // --- Climate axis ---
  switch (ecosystem.climate) {
    case 'acidic-smog':
      push(
        'smog-armor',
        'Acid-Resistant Carapace',
        genome.serrations ? 10 : -7,
        'climate',
        'Thickened dorsal chitin buffers corrosive smog exposure.',
      );
      push(
        'smog-bulk',
        'Low Surface-to-Volume',
        genome.segments.length >= 3 ? 5 : -4,
        'climate',
        'Layered segments limit damage to vital organs.',
      );
      break;
    case 'geothermal-heat':
      push(
        'heat-lean',
        'Heat-Dissipating Frame',
        bodyArea < 2200 ? 9 : -9,
        'climate',
        'Compact mass sheds waste heat faster near thermal vents.',
      );
      if (genome.serrations) {
        push('heat-armor', 'Overheating Plates', -7, 'climate', 'Heavy dorsal spines trap excess internal heat.');
      }
      if (avgLimbLength > 45) {
        push('heat-radiators', 'Radiator Limbs', 6, 'climate', 'Long appendages act as thermal cooling fins.');
      }
      break;
    case 'sub-zero-frost':
      push(
        'frost-insulation',
        'Insulated Core',
        bodyArea >= 2300 ? 10 : -8,
        'climate',
        'Greater volume-to-surface ratio retains precious body heat.',
      );
      if (genome.limbPairs.length >= 4) {
        push('frost-limbs', 'Exposed Extremities', -8, 'climate', 'Extra limbs bleed warmth rapidly in sub-zero air.');
      }
      break;
    case 'oxygen-surge':
      push(
        'o2-vigor',
        'Hyper-Oxygenated Growth',
        genome.limbPairs.length >= 3 ? 9 : 0,
        'climate',
        'Rich oxygen easily fuels extra articulated limb pairs.',
      );
      if (wings > 0) {
        push('o2-wings', 'High-Output Flight', wings * 6, 'climate', 'Dense oxygen supercharges wing thrust.');
      }
      if (bodyArea >= 2400) {
        push('o2-size', 'Giantism Advantage', 7, 'climate', 'Oxygen abundance offsets the usual size ceiling.');
      }
      break;
    case 'pitch-darkness':
      push(
        'dark-glow',
        'Bioluminescent Beacon',
        genome.glowIntensity * 14 + glowOrbs * 7,
        'climate',
        'Self-generated light exposes prey hidden in total darkness.',
      );
      push(
        'dark-sensors',
        'Nocturnal Sensors',
        (genome.eyeSize >= 5.5 ? 6 : -4) +
          (genome.antennaCount >= 2 && genome.antennaLength >= 24 ? 5 : -5),
        'climate',
        'Large eyes paired with long antennae navigate pitch blackness.',
      );
      break;
  }

  // --- Threat axis ---
  switch (ecosystem.threat) {
    case 'apex-stalkers':
      push(
        'stalkers-defense',
        'Defensive Armament',
        (genome.serrations ? 9 : -6) + (hasWeapon ? 8 : -5),
        'threat',
        'Serrations and jaws deter or counter-strike ambush stalkers.',
      );
      if (visibilityRisk > 1.0) {
        push(
          'stalkers-spotted',
          'Conspicuous Silhouette',
          -(visibilityRisk - 0.9) * 10,
          'threat',
          'Bright glow and bulk make stalkers lock onto you from afar.',
        );
      }
      break;
    case 'airborne-hunters':
      push(
        'air-evasion',
        'Evasive Agility',
        agility > 1.1 ? 10 : -7,
        'threat',
        'Rapid turning outpaces diving aerial hunters.',
      );
      if (genome.glowIntensity > 0.45) {
        push(
          'air-glow-risk',
          'High Sky Visibility',
          -(genome.glowIntensity - 0.35) * 18,
          'threat',
          'Bright luminescence acts like a target beacon from above.',
        );
      }
      break;
    case 'parasite-swarms':
      push(
        'parasite-carapace',
        'Serrated Armor',
        genome.serrations ? 10 : -8,
        'threat',
        'Dorsal ridges prevent swarms from latching onto soft tissue.',
      );
      push(
        'parasite-claws',
        'Grooming Claws',
        claws > 0 ? Math.min(8, claws * 5) : -4,
        'threat',
        'Sharp claw tips scrape away clinging parasites.',
      );
      break;
    case 'extreme-gravity':
      push(
        'grav-pillars',
        'Load-Bearing Limbs',
        avgThickness >= 6 ? 11 : -8,
        'threat',
        'Thick joints prevent collapse under crushing gravity.',
      );
      if (wings > 0) {
        push('grav-wings', 'Crushed Wings', -wings * 8, 'threat', 'Broad fragile wings become dead weight in high gravity.');
      }
      if (bodyArea > 2600) {
        push('grav-mass', 'Crushing Body Mass', -8, 'threat', 'Heavy torsos drain stamina against relentless downward pull.');
      }
      break;
    case 'resource-scarcity':
      push(
        'scarcity-thrift',
        'Metabolic Thrift',
        metabolicCost < 2.2 ? 12 : -(metabolicCost - 2.0) * 9,
        'threat',
        'Lean anatomy stretches scarce calories far longer.',
      );
      if (hasProboscis) {
        push('scarcity-proboscis', 'Nectar Proboscis', 8, 'threat', 'Precision siphon extracts trace nutrients efficiently.');
      }
      break;
  }

  const rawScore = BASE_FITNESS_SCORE + factors.reduce((sum, f) => sum + f.delta, 0);
  const score = Math.round(Math.max(10, Math.min(100, rawScore)));

  const pros = factors
    .filter((f) => f.delta > 0)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 4);
  const cons = factors
    .filter((f) => f.delta < 0)
    .sort((a, b) => a.delta - b.delta)
    .slice(0, 4);

  return {
    score,
    rawScore: Math.round(rawScore),
    pros,
    cons,
    allFactors: factors,
    metabolicCost: Math.round(metabolicCost * 100) / 100,
    visibilityRisk: Math.round(visibilityRisk * 100) / 100,
    agility: Math.round(agility * 100) / 100,
    isApexCandidate: score >= 90,
  };
}
