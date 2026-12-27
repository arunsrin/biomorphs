/**
 * Pure TypeScript contracts for the Living Biosphere 2D simulation engine.
 * Must NEVER import React, DOM APIs, or Cloudflare Workers bindings.
 */

import type { FitnessEvaluation } from '../fitness';
import type { BiomorphGenome, EcosystemConfig } from '../types';

export interface Vec2 {
  x: number;
  y: number;
}

export interface BiosphereBounds {
  width: number;
  height: number;
}

export type PreyArchetype = 'nectar-mite' | 'spore-drifter' | 'chitin-beetle' | 'lumen-shrimp';

export type PredatorKind = 'stalker' | 'harrier' | 'parasite' | 'crusher' | 'scavenger';

export type FloraKind = 'reed' | 'coral' | 'crystal' | 'vent' | 'fungus' | 'basalt-spire';

export type ParticleKind = 'spore' | 'ember' | 'frost' | 'bubble' | 'spark' | 'dust';

export type BiosphereStatus = 'running' | 'apex' | 'extinct';

export type ExtinctionCause =
  | 'starvation'
  | 'predation'
  | 'parasites'
  | 'rival-combat'
  | 'environmental-stress';

export type BiosphereEventKind =
  | 'ate-prey'
  | 'predator-hit'
  | 'predator-slain'
  | 'rival-clash'
  | 'rival-defeated'
  | 'apex-crowned'
  | 'starving'
  | 'extinct';

export type BiosphereEventSeverity = 'info' | 'good' | 'warn' | 'critical';

export interface BiosphereEvent {
  id: number;
  tick: number;
  time: number;
  kind: BiosphereEventKind;
  message: string;
  x: number;
  y: number;
  severity: BiosphereEventSeverity;
}

export interface PreyEntity {
  id: number;
  archetype: PreyArchetype;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  energyValue: number;
  speed: number;
  fleeRadius: number;
  hue: number;
  phase: number;
}

export interface PredatorEntity {
  id: number;
  kind: PredatorKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  speed: number;
  damage: number;
  detectionRadius: number;
  state: 'patrol' | 'chase' | 'recover';
  stateTimer: number;
  hp: number;
  maxHp: number;
  hue: number;
  phase: number;
}

export interface RivalEntity {
  id: number;
  genome: BiomorphGenome;
  fitness: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  energy: number;
  maxEnergy: number;
  health: number;
  maxHealth: number;
  speed: number;
  bitePower: number;
  armor: number;
  heading: number;
  cooldown: number;
  hue: number;
  phase: number;
}

export interface FloraProp {
  id: number;
  kind: FloraKind;
  x: number;
  y: number;
  size: number;
  swayPhase: number;
  hue: number;
}

export interface AmbientParticle {
  id: number;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  hue: number;
}

export interface PlayerStats {
  energy: number;
  maxEnergy: number;
  health: number;
  maxHealth: number;
  fitness: number;
  metabolicCost: number;
  visibilityRisk: number;
  agility: number;
  speed: number;
  radius: number;
  bitePower: number;
  armor: number;
  foragingEfficiency: number;
  sensorRange: number;
  alive: boolean;
  causeOfDeath: ExtinctionCause | null;
}

export interface PlayerOrganism {
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  target: Vec2 | null;
  phase: number;
  hurtFlash: number;
  feedFlash: number;
  combatCooldown: number;
  genome: BiomorphGenome;
  fitness: FitnessEvaluation;
  stats: PlayerStats;
}

export interface CarryingCapacity {
  maxPrey: number;
  maxPredators: number;
  maxRivals: number;
}

export interface BiosphereCounters {
  preyEaten: number;
  rivalsDefeated: number;
  /** Counts both repelled predators and slain predators. */
  predatorsRepelled: number;
  predatorHits: number;
  starvationSeconds: number;
  apexTimerSeconds: number;
  apexCrowned: boolean;
}

export interface ExtinctionDebrief {
  cause: ExtinctionCause;
  headline: string;
  summary: string;
  survivedSeconds: number;
  peakFitness: number;
  preyEaten: number;
  rivalsDefeated: number;
  predatorsRepelled: number;
  finalEnergy: number;
  finalHealth: number;
  dominantPros: string[];
  dominantCons: string[];
  adaptiveTip: string;
}

export interface BiosphereState {
  seed: number;
  rngState: number;
  tick: number;
  time: number;
  bounds: BiosphereBounds;
  ecosystem: EcosystemConfig;
  status: BiosphereStatus;
  player: PlayerOrganism;
  prey: PreyEntity[];
  predators: PredatorEntity[];
  rivals: RivalEntity[];
  flora: FloraProp[];
  particles: AmbientParticle[];
  events: BiosphereEvent[];
  counters: BiosphereCounters;
  carryingCapacity: CarryingCapacity;
  debrief: ExtinctionDebrief | null;
  nextEntityId: number;
  preySpawnTimer: number;
  predatorSpawnTimer: number;
  rivalSpawnTimer: number;
  starvingEventCooldown: number;
}

export interface CreateBiosphereOptions {
  genome: BiomorphGenome;
  ecosystem: EcosystemConfig;
  seed?: number;
  bounds?: Partial<BiosphereBounds>;
}
