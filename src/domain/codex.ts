/**
 * Pure TypeScript Species Codex catalog and discovery detectors.
 * Zero React, DOM, or Cloudflare Workers imports.
 */
import type { FieldNoteId } from './fieldNotes';
import { calculateFitness, type FitnessEvaluation } from './fitness';
import type { BiomorphGenome, EcosystemConfig } from './types';

export type CodexCategory = 'mouthpart' | 'appendage' | 'eyes' | 'hazard' | 'concept';

export type CodexEntryId =
  // Mouthparts (5)
  | 'mouthpart:none'
  | 'mouthpart:proboscis'
  | 'mouthpart:mandibles'
  | 'mouthpart:fangs'
  | 'mouthpart:serrated-jaws'
  // Appendages & armor (6)
  | 'limb:claw'
  | 'limb:pad'
  | 'limb:taper'
  | 'limb:glow-orb'
  | 'limb:wing'
  | 'trait:serrations'
  // Eye clusters (4)
  | 'eyes:1'
  | 'eyes:2'
  | 'eyes:4'
  | 'eyes:6'
  // Biome hazards & climates (10)
  | 'hazard:acidic-smog'
  | 'hazard:geothermal-heat'
  | 'hazard:sub-zero-frost'
  | 'hazard:oxygen-surge'
  | 'hazard:pitch-darkness'
  | 'hazard:apex-stalkers'
  | 'hazard:airborne-hunters'
  | 'hazard:parasite-swarms'
  | 'hazard:extreme-gravity'
  | 'hazard:resource-scarcity'
  // Dawkins & evolutionary concepts (11)
  | 'concept:blind-mutation'
  | 'concept:genetic-drift'
  | 'concept:evolutionary-tradeoff'
  | 'concept:cumulative-selection'
  | 'concept:pleiotropy-allometry'
  | 'concept:developmental-constraints'
  | 'concept:convergent-evolution'
  | 'concept:macromutation'
  | 'concept:copy-error'
  | 'concept:selection-pressure'
  | 'concept:apex-adaptation';

export interface CodexEntry {
  id: CodexEntryId;
  category: CodexCategory;
  title: string;
  summary: string;
  hint: string;
}

export interface CodexCategoryMeta {
  id: CodexCategory;
  label: string;
  description: string;
}

export const CODEX_CATEGORIES: readonly CodexCategoryMeta[] = [
  { id: 'mouthpart', label: 'Mouthparts', description: 'Feeding and defensive cranial structures.' },
  { id: 'appendage', label: 'Appendages', description: 'Limb tips and dorsal carapace adaptations.' },
  { id: 'eyes', label: 'Eye Clusters', description: 'Visual organ arrangements across morphospace.' },
  { id: 'hazard', label: 'Biome Hazards', description: 'Climates and threats shaping selection.' },
  { id: 'concept', label: 'Concepts', description: 'Core Dawkins and evolutionary biology ideas.' },
] as const;

export const CODEX_ENTRIES: readonly CodexEntry[] = [
  // Mouthparts
  {
    id: 'mouthpart:none',
    category: 'mouthpart',
    title: 'Smooth Oral Rim',
    summary: 'An unarmed mouth saves metabolic energy and keeps head mass nimble when predators are scarce.',
    hint: 'Observe a specimen with no specialized mouthpart.',
  },
  {
    id: 'mouthpart:proboscis',
    category: 'mouthpart',
    title: 'Nectar Proboscis',
    summary: 'A slender siphon built for sipping trace nutrients efficiently during resource scarcity.',
    hint: 'Breed a specimen with a proboscis.',
  },
  {
    id: 'mouthpart:mandibles',
    category: 'mouthpart',
    title: 'Crushing Mandibles',
    summary: 'Articulated pincers deter ambush stalkers and overpower tougher prey at modest energy cost.',
    hint: 'Breed a specimen with mandibles.',
  },
  {
    id: 'mouthpart:fangs',
    category: 'mouthpart',
    title: 'Curved Fangs',
    summary: 'Twin piercing fangs deliver rapid counter-strikes against apex stalkers and rival lineages.',
    hint: 'Breed a specimen with fangs.',
  },
  {
    id: 'mouthpart:serrated-jaws',
    category: 'mouthpart',
    title: 'Serrated Jaws',
    summary: 'Heavy toothed jaws provide top defensive armament while increasing caloric upkeep.',
    hint: 'Breed a specimen with serrated jaws.',
  },

  // Appendages & armor
  {
    id: 'limb:claw',
    category: 'appendage',
    title: 'Rock-Grip Claws',
    summary: 'Hooked claws anchor across sheer basalt crags and scrape away clinging parasite swarms.',
    hint: 'Evolve a limb pair with claw tips.',
  },
  {
    id: 'limb:pad',
    category: 'appendage',
    title: 'Broad Silt Pads',
    summary: 'Wide surface pads distribute body weight across murky swamp mud and loose glass sand.',
    hint: 'Evolve a limb pair with pad tips.',
  },
  {
    id: 'limb:taper',
    category: 'appendage',
    title: 'Hydrodynamic Tapers',
    summary: 'Streamlined tapered limbs slice through crushing abyssal currents with minimal drag.',
    hint: 'Evolve a limb pair with tapered tips.',
  },
  {
    id: 'limb:glow-orb',
    category: 'appendage',
    title: 'Bioluminescent Orbs',
    summary: 'Glowing limb bulbs lure prey in pitch darkness while making silhouettes easier to spot.',
    hint: 'Evolve a limb pair tipped with glow orbs.',
  },
  {
    id: 'limb:wing',
    category: 'appendage',
    title: 'Glider Wings',
    summary: 'Broad membranes harness cloud-canopy updrafts for lift, but foul in mud and fold under gravity.',
    hint: 'Evolve a limb pair with wing tips.',
  },
  {
    id: 'trait:serrations',
    category: 'appendage',
    title: 'Dorsal Serrations',
    summary: 'Thickened chitin spines shield against acidic smog, stalkers, and swarms at the cost of heat trapping and mass.',
    hint: 'Breed a specimen with dorsal serrations.',
  },

  // Eye clusters
  {
    id: 'eyes:1',
    category: 'eyes',
    title: 'Cyclops Eye',
    summary: 'A single centered visual organ minimizes head complexity while narrowing stereo depth perception.',
    hint: 'Observe a specimen with 1 eye.',
  },
  {
    id: 'eyes:2',
    category: 'eyes',
    title: 'Binocular Pair',
    summary: 'Two balanced eyes provide clean forward depth cues—the classic ancestral arthropod layout.',
    hint: 'Observe a specimen with 2 eyes.',
  },
  {
    id: 'eyes:4',
    category: 'eyes',
    title: 'Quad Ocelli',
    summary: 'Four clustered eyes expand peripheral awareness against flanking rivals and sudden dives.',
    hint: 'Breed a specimen with 4 eyes.',
  },
  {
    id: 'eyes:6',
    category: 'eyes',
    title: 'Hexa Compound Cluster',
    summary: 'Six eyes create near-panoramic tracking in dim or cluttered habitats.',
    hint: 'Breed a specimen with 6 eyes.',
  },

  // Biome hazards & climates
  {
    id: 'hazard:acidic-smog',
    category: 'hazard',
    title: 'Acidic Smog',
    summary: 'Corrosive vapor punishes soft exposed frames and favors armored, layered body segments.',
    hint: 'Explore a biome with Acidic Smog.',
  },
  {
    id: 'hazard:geothermal-heat',
    category: 'hazard',
    title: 'Geothermal Heat',
    summary: 'Thermal vents penalize heavy dorsal plates while rewarding lean frames and long radiator limbs.',
    hint: 'Explore a biome with Geothermal Heat.',
  },
  {
    id: 'hazard:sub-zero-frost',
    category: 'hazard',
    title: 'Sub-Zero Frost',
    summary: 'Freezing air drains warmth from spindly limbs, favoring compact insulated cores.',
    hint: 'Explore a biome with Sub-Zero Frost.',
  },
  {
    id: 'hazard:oxygen-surge',
    category: 'hazard',
    title: 'Oxygen Surge',
    summary: 'Dense oxygen lifts the metabolic ceiling, fueling giantism, extra limbs, and powerful flight.',
    hint: 'Explore a biome with Oxygen Surge.',
  },
  {
    id: 'hazard:pitch-darkness',
    category: 'hazard',
    title: 'Pitch Darkness',
    summary: 'Total night turns bioluminescence, enlarged eyes, and sweeping antennae into lifelines.',
    hint: 'Explore a biome with Pitch Darkness.',
  },
  {
    id: 'hazard:apex-stalkers',
    category: 'hazard',
    title: 'Apex Stalkers',
    summary: 'Ambush predators lock onto bright silhouettes and relentlessly test jaws and dorsal armor.',
    hint: 'Face Apex Stalkers in a biome.',
  },
  {
    id: 'hazard:airborne-hunters',
    category: 'hazard',
    title: 'Airborne Hunters',
    summary: 'Diving sky predators punish high visibility and demand crisp evasive agility.',
    hint: 'Face Airborne Hunters in a biome.',
  },
  {
    id: 'hazard:parasite-swarms',
    category: 'hazard',
    title: 'Parasite Swarms',
    summary: 'Clinging swarms drain health continuously unless deterred by dorsal serrations or grooming claws.',
    hint: 'Face Parasite Swarms in a biome.',
  },
  {
    id: 'hazard:extreme-gravity',
    category: 'hazard',
    title: 'Extreme Gravity',
    summary: 'Crushing downward pull rewards stout load-bearing joints and turns broad wings into dead weight.',
    hint: 'Face Extreme Gravity in a biome.',
  },
  {
    id: 'hazard:resource-scarcity',
    category: 'hazard',
    title: 'Resource Scarcity',
    summary: 'Sparse nutrients ruthlessly filter oversized builds while favoring metabolic thrift and proboscis siphons.',
    hint: 'Face Resource Scarcity in a biome.',
  },

  // Dawkins & evolutionary concepts
  {
    id: 'concept:blind-mutation',
    category: 'concept',
    title: 'Blind Mutation',
    summary: 'Variation arises without peeking at the biome; only selection supplies apparent direction.',
    hint: 'Breed your first offspring to witness blind variation.',
  },
  {
    id: 'concept:genetic-drift',
    category: 'concept',
    title: 'Genetic Drift',
    summary: 'Neutral traits like pigment hue wander randomly across generations without fitness pressure.',
    hint: 'Observe a neutral pigment or marking shift.',
  },
  {
    id: 'concept:evolutionary-tradeoff',
    category: 'concept',
    title: 'Evolutionary Trade-off',
    summary: 'Every advantage carries a cost—armor drains energy, glow attracts hunters, and mass slows turning.',
    hint: 'Inspect a specimen with both pros and cons.',
  },
  {
    id: 'concept:cumulative-selection',
    category: 'concept',
    title: 'Cumulative Selection',
    summary: 'Retaining modest wins generation by generation climbs Mount Improbable far faster than single-step luck.',
    hint: 'Reach Gen 3+ with at least +8 fitness over your start.',
  },
  {
    id: 'concept:pleiotropy-allometry',
    category: 'concept',
    title: 'Pleiotropy & Allometry',
    summary: 'One developmental gene scales successive segments together, rippling across mass, shape, and balance.',
    hint: 'Trigger a notable allometric growth gradient shift.',
  },
  {
    id: 'concept:developmental-constraints',
    category: 'concept',
    title: 'Developmental Constraints',
    summary: 'Embryology defines what shapes are reachable—extreme growth gradients, asymmetry, or upkeep strain viable builds.',
    hint: 'Observe high metabolic load, asymmetry drag, or developmental strain.',
  },
  {
    id: 'concept:convergent-evolution',
    category: 'concept',
    title: 'Convergent Evolution',
    summary: 'Independent lineages facing identical selection pressures often arrive at strikingly similar adaptations.',
    hint: 'Guide two separate New Genesis runs to 75+ fitness in the same biome.',
  },
  {
    id: 'concept:macromutation',
    category: 'concept',
    title: 'Macromutation ("Hopeful Monster")',
    summary: 'A rare Natural 6 leaps across morphospace blindly—sometimes soaring higher, often landing worse.',
    hint: 'Select an offspring that rolled a Natural 6.',
  },
  {
    id: 'concept:copy-error',
    category: 'concept',
    title: 'Replication Error',
    summary: 'A Natural 1 mimics a DNA copying slip during cell division, illustrating why most random errors disrupt form.',
    hint: 'Select an offspring that rolled a Natural 1.',
  },
  {
    id: 'concept:selection-pressure',
    category: 'concept',
    title: 'Selection Pressure',
    summary: 'Changing climates, predators, or habitats reshape the adaptive landscape instantly.',
    hint: 'Witness a sharp biome fitness drop or extinction in the Living Biosphere.',
  },
  {
    id: 'concept:apex-adaptation',
    category: 'concept',
    title: 'Adaptive Peak',
    summary: 'Reaching 90+ fitness places a lineage near a local summit—until the environment shifts again.',
    hint: 'Evolve an Apex Candidate (90+ fitness).',
  },
] as const;

export const TOTAL_CODEX_ENTRIES = CODEX_ENTRIES.length;

const CODEX_BY_ID: Readonly<Record<CodexEntryId, CodexEntry>> = CODEX_ENTRIES.reduce(
  (acc, entry) => {
    acc[entry.id] = entry;
    return acc;
  },
  {} as Record<CodexEntryId, CodexEntry>,
);

export function isCodexEntryId(value: unknown): value is CodexEntryId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CODEX_BY_ID, value);
}

export function getCodexEntry(id: CodexEntryId): CodexEntry {
  return CODEX_BY_ID[id];
}

export function fieldNoteIdToCodexId(noteId: FieldNoteId): CodexEntryId {
  return `concept:${noteId}` as CodexEntryId;
}

/**
 * Extracts all trait, eye, biome-hazard, and developmental-constraint Codex IDs
 * directly observable on a specimen inside an active ecosystem.
 */
export function detectCodexUnlocksForSpecimen(
  genome: BiomorphGenome,
  ecosystem: EcosystemConfig,
  fitness?: FitnessEvaluation,
): CodexEntryId[] {
  const ids = new Set<CodexEntryId>();
  const evaluated = fitness ?? calculateFitness(genome, ecosystem);

  ids.add(`mouthpart:${genome.headApparatus}` as CodexEntryId);
  for (const limb of genome.limbPairs) {
    ids.add(`limb:${limb.tipType}` as CodexEntryId);
  }
  if (genome.serrations) {
    ids.add('trait:serrations');
  }
  ids.add(`eyes:${genome.eyeCount}` as CodexEntryId);

  ids.add(`hazard:${ecosystem.climate}` as CodexEntryId);
  ids.add(`hazard:${ecosystem.threat}` as CodexEntryId);

  if (
    Math.abs(genome.allometricGradient) > 0.22 ||
    genome.asymmetry > 0.35 ||
    evaluated.metabolicCost > 2.8
  ) {
    ids.add('concept:developmental-constraints');
  }

  return Array.from(ids);
}

export interface ConvergentRunCandidate {
  runId: string;
  biome: EcosystemConfig;
  fitness: number;
}

/**
 * Detects whether two distinct lineage runs both adapted strongly (fitness >= 75)
 * inside the exact same biome combination.
 */
export function detectConvergentEvolution(candidates: readonly ConvergentRunCandidate[]): boolean {
  const runsByBiome = new Map<string, Set<string>>();
  for (const item of candidates) {
    if (item.fitness < 75) continue;
    const biomeKey = `${item.biome.terrain}|${item.biome.climate}|${item.biome.threat}`;
    let runSet = runsByBiome.get(biomeKey);
    if (!runSet) {
      runSet = new Set<string>();
      runsByBiome.set(biomeKey, runSet);
    }
    runSet.add(item.runId);
    if (runSet.size >= 2) {
      return true;
    }
  }
  return false;
}
