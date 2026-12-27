import type { Rng } from './rng';
import type { EcosystemConfig } from './types';

export type TerrainId = EcosystemConfig['terrain'];
export type ClimateId = EcosystemConfig['climate'];
export type ThreatId = EcosystemConfig['threat'];

export interface BiomeAxisMeta<TId extends string> {
  id: TId;
  label: string;
  shortDescription: string;
  pressureSummary: string;
  accentHue: number;
}

export const TERRAINS: readonly BiomeAxisMeta<TerrainId>[] = [
  {
    id: 'murky-swamp',
    label: 'Murky Swamp',
    shortDescription: 'Silt beds, tangled roots, and buoyant ooze.',
    pressureSummary: 'Favors broad grip pads, slim streamlined bodies, and low drag.',
    accentHue: 145,
  },
  {
    id: 'basalt-crags',
    label: 'Basalt Crags',
    shortDescription: 'Sheer volcanic rock and jagged ledges.',
    pressureSummary: 'Favors clawed anchors, compact frames, and stout limbs.',
    accentHue: 25,
  },
  {
    id: 'cloud-canopy',
    label: 'Cloud Canopy',
    shortDescription: 'High-altitude updrafts and drifting spore mats.',
    pressureSummary: 'Favors lightweight bodies, wing tips, and feathered antennae.',
    accentHue: 200,
  },
  {
    id: 'glass-desert',
    label: 'Glass Desert',
    shortDescription: 'Sun-scoured silica flats with sparse shade.',
    pressureSummary: 'Favors low surface glow, compact metabolic cost, and swift legs.',
    accentHue: 45,
  },
  {
    id: 'abyssal-trench',
    label: 'Abyssal Trench',
    shortDescription: 'Crushing pressure and perpetual pelagic calm.',
    pressureSummary: 'Favors bioluminescent lures, tapered fins, and large eyes.',
    accentHue: 225,
  },
  {
    id: 'crystalline-caverns',
    label: 'Crystalline Caverns',
    shortDescription: 'Echoing mineral spires lit by prism refraction.',
    pressureSummary: 'Favors precision antennae, keen vision, and agile narrow forms.',
    accentHue: 280,
  },
];

export const CLIMATES: readonly BiomeAxisMeta<ClimateId>[] = [
  {
    id: 'acidic-smog',
    label: 'Acidic Smog',
    shortDescription: 'Corrosive vapor and low visibility.',
    pressureSummary: 'Favors armored serrations and hardy multi-segment frames.',
    accentHue: 85,
  },
  {
    id: 'geothermal-heat',
    label: 'Geothermal Heat',
    shortDescription: 'Rising thermal vents and punishing heat load.',
    pressureSummary: 'Favors lean mass, low armor, and wide limb spread for cooling.',
    accentHue: 12,
  },
  {
    id: 'sub-zero-frost',
    label: 'Sub-Zero Frost',
    shortDescription: 'Brittle cold requiring insulation and energy thrift.',
    pressureSummary: 'Favors bulkier torsos and fewer exposed appendages.',
    accentHue: 195,
  },
  {
    id: 'oxygen-surge',
    label: 'Oxygen Surge',
    shortDescription: 'Hyper-oxygenated air unlocking energetic growth.',
    pressureSummary: 'Rewards larger bodies, wings, and extra articulated limb pairs.',
    accentHue: 165,
  },
  {
    id: 'pitch-darkness',
    label: 'Pitch Darkness',
    shortDescription: 'Total absence of ambient light.',
    pressureSummary: 'Rewards large eyes, long antennae, and bioluminescent glow.',
    accentHue: 245,
  },
];

export const THREATS: readonly BiomeAxisMeta<ThreatId>[] = [
  {
    id: 'apex-stalkers',
    label: 'Apex Stalkers',
    shortDescription: 'Armored ambush predators patrolling the biome.',
    pressureSummary: 'Rewards defensive serrations, jaws/fangs, and stealthy hues.',
    accentHue: 0,
  },
  {
    id: 'airborne-hunters',
    label: 'Airborne Hunters',
    shortDescription: 'Fast sight-hunters diving from above.',
    pressureSummary: 'Penalizes bright silhouettes; rewards evasion wings and agility.',
    accentHue: 335,
  },
  {
    id: 'parasite-swarms',
    label: 'Parasite Swarms',
    shortDescription: 'Tiny latching mites hunting soft tissue.',
    pressureSummary: 'Rewards dorsal serrations, claws, and low-surface markings.',
    accentHue: 60,
  },
  {
    id: 'extreme-gravity',
    label: 'Extreme Gravity',
    shortDescription: 'Relentless downward pull straining every joint.',
    pressureSummary: 'Rewards thick stout limbs and compact mass; penalizes tall fragile wings.',
    accentHue: 265,
  },
  {
    id: 'resource-scarcity',
    label: 'Resource Scarcity',
    shortDescription: 'Thin food webs where wasted energy kills quickly.',
    pressureSummary: 'Rewards minimal metabolic overhead and proboscis efficiency.',
    accentHue: 35,
  },
];

export const TOTAL_BIOME_COMBINATIONS = TERRAINS.length * CLIMATES.length * THREATS.length;

export function getTerrainMeta(id: TerrainId): BiomeAxisMeta<TerrainId> {
  return TERRAINS.find((t) => t.id === id) ?? TERRAINS[0]!;
}

export function getClimateMeta(id: ClimateId): BiomeAxisMeta<ClimateId> {
  return CLIMATES.find((c) => c.id === id) ?? CLIMATES[0]!;
}

export function getThreatMeta(id: ThreatId): BiomeAxisMeta<ThreatId> {
  return THREATS.find((t) => t.id === id) ?? THREATS[0]!;
}

export function randomEcosystem(rng: Rng): EcosystemConfig {
  return {
    terrain: rng.pick(TERRAINS).id,
    climate: rng.pick(CLIMATES).id,
    threat: rng.pick(THREATS).id,
  };
}

export function formatEcosystemTitle(config: EcosystemConfig): string {
  return `${getTerrainMeta(config.terrain).label} · ${getClimateMeta(config.climate).label} · ${getThreatMeta(config.threat).label}`;
}
