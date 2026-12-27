export type {
  AntennaTipType,
  BiomorphGenome,
  BodySegment,
  EcosystemConfig,
  HeadApparatusType,
  LimbPair,
  LimbTipType,
  MarkingsStyle,
  MutationIntensity,
} from './types';

export { createSeededRng, type Rng } from './rng';

export {
  CLIMATES,
  formatEcosystemTitle,
  getClimateMeta,
  getTerrainMeta,
  getThreatMeta,
  randomEcosystem,
  TERRAINS,
  THREATS,
  TOTAL_BIOME_COMBINATIONS,
  type BiomeAxisMeta,
  type ClimateId,
  type TerrainId,
  type ThreatId,
} from './biomes';

export {
  ANTENNA_TIP_TYPES,
  clampGenome,
  cloneGenome,
  createGenesisGenome,
  diffGenomes,
  EYE_COUNTS,
  GENOME_BOUNDS,
  GENOME_SCHEMA_VERSION,
  HEAD_APPARATUS_TYPES,
  LIMB_TIP_TYPES,
  MARKINGS_STYLES,
  mutateGenome,
  type GenomeChange,
} from './genetics';

export {
  calculateFitness,
  type FitnessEvaluation,
  type FitnessFactor,
} from './fitness';

export { decodeDna, encodeDna, type DnaDecodeResult } from './dnaCodec';
