/**
 * Tuning constants and biome mappings for the Living Biosphere 2D engine.
 * Zero React, DOM, or Cloudflare Workers dependencies.
 */

import type { ClimateId, TerrainId, ThreatId } from '../biomes';
import type {
  BiosphereBounds,
  ExtinctionCause,
  FloraKind,
  ParticleKind,
  PredatorKind,
  PreyArchetype,
} from './types';

export const DEFAULT_BIOSPHERE_BOUNDS: BiosphereBounds = {
  width: 1200,
  height: 700,
};

export const MAX_SIMULATION_DT = 0.05;
export const MAX_BIOSPHERE_EVENTS = 24;
export const APEX_FITNESS_THRESHOLD = 90;
export const APEX_SURVIVAL_SECONDS = 12;
export const APEX_MIN_ENERGY = 45;

export const PREY_ARCHETYPE_STATS: Record<
  PreyArchetype,
  {
    radius: number;
    energyValue: number;
    speed: number;
    fleeRadius: number;
    hue: number;
  }
> = {
  'nectar-mite': {
    radius: 7,
    energyValue: 20,
    speed: 58,
    fleeRadius: 90,
    hue: 48,
  },
  'spore-drifter': {
    radius: 8,
    energyValue: 18,
    speed: 74,
    fleeRadius: 115,
    hue: 158,
  },
  'chitin-beetle': {
    radius: 10,
    energyValue: 30,
    speed: 44,
    fleeRadius: 70,
    hue: 26,
  },
  'lumen-shrimp': {
    radius: 8,
    energyValue: 24,
    speed: 88,
    fleeRadius: 130,
    hue: 196,
  },
};

export const PREDATOR_KIND_BY_THREAT: Record<ThreatId, PredatorKind> = {
  'apex-stalkers': 'stalker',
  'airborne-hunters': 'harrier',
  'parasite-swarms': 'parasite',
  'extreme-gravity': 'crusher',
  'resource-scarcity': 'scavenger',
};

export const PREDATOR_KIND_STATS: Record<
  PredatorKind,
  {
    label: string;
    radius: number;
    speed: number;
    damage: number;
    baseDetection: number;
    hp: number;
    hue: number;
  }
> = {
  stalker: {
    label: 'Apex Stalker',
    radius: 24,
    speed: 118,
    damage: 24,
    baseDetection: 195,
    hp: 90,
    hue: 356,
  },
  harrier: {
    label: 'Airborne Hunter',
    radius: 18,
    speed: 158,
    damage: 18,
    baseDetection: 255,
    hp: 65,
    hue: 332,
  },
  parasite: {
    label: 'Parasite Swarm',
    radius: 11,
    speed: 132,
    damage: 9,
    baseDetection: 170,
    hp: 30,
    hue: 56,
  },
  crusher: {
    label: 'Gravity Crusher',
    radius: 28,
    speed: 82,
    damage: 28,
    baseDetection: 165,
    hp: 115,
    hue: 268,
  },
  scavenger: {
    label: 'Scavenger Raider',
    radius: 17,
    speed: 126,
    damage: 14,
    baseDetection: 185,
    hp: 58,
    hue: 34,
  },
};

export const FLORA_KIND_BY_TERRAIN: Record<TerrainId, FloraKind> = {
  'murky-swamp': 'reed',
  'basalt-crags': 'basalt-spire',
  'cloud-canopy': 'fungus',
  'glass-desert': 'crystal',
  'abyssal-trench': 'coral',
  'crystalline-caverns': 'crystal',
};

export const PARTICLE_KIND_BY_CLIMATE: Record<ClimateId, ParticleKind> = {
  'acidic-smog': 'spore',
  'geothermal-heat': 'ember',
  'sub-zero-frost': 'frost',
  'oxygen-surge': 'bubble',
  'pitch-darkness': 'spark',
};

export const PREY_POOL_BY_TERRAIN: Record<TerrainId, readonly PreyArchetype[]> = {
  'murky-swamp': ['nectar-mite', 'chitin-beetle', 'spore-drifter'],
  'basalt-crags': ['chitin-beetle', 'nectar-mite'],
  'cloud-canopy': ['spore-drifter', 'nectar-mite', 'lumen-shrimp'],
  'glass-desert': ['chitin-beetle', 'nectar-mite'],
  'abyssal-trench': ['lumen-shrimp', 'spore-drifter'],
  'crystalline-caverns': ['lumen-shrimp', 'chitin-beetle', 'spore-drifter'],
};

export const EXTINCTION_COPY: Record<
  ExtinctionCause,
  { headline: string; adaptiveTip: string }
> = {
  starvation: {
    headline: 'Metabolic Exhaustion',
    adaptiveTip:
      'Lower metabolic overhead by trimming extra segments/armor, or evolve a proboscis for higher foraging efficiency.',
  },
  predation: {
    headline: 'Outmatched by Predators',
    adaptiveTip:
      'Reduce bioluminescent visibility to slip past hunters, or stack dorsal serrations, jaws, and wing agility.',
  },
  parasites: {
    headline: 'Overwhelmed by Parasite Swarms',
    adaptiveTip:
      'Dorsal serrations and grooming claws blunt latching swarms before they drain your stamina.',
  },
  'rival-combat': {
    headline: 'Displaced by Rival Lineage',
    adaptiveTip:
      'Stronger jaws/fangs, higher biome fitness, or faster escape speed help win territorial clashes.',
  },
  'environmental-stress': {
    headline: 'Claimed by the Elements',
    adaptiveTip:
      'Tune body size and armor to the active climate and gravity before entering harsh biomes.',
  },
};
