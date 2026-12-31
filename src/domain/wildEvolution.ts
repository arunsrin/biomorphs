/**
 * Pure-TS autonomous natural selection simulation (Wild Evolution).
 * Organisms forage, evade roaming predators, pay metabolic costs, and reproduce
 * with BLIND mutation when survival energy crosses a threshold — zero human selection.
 */

import { formatEcosystemTitle } from './biomes';
import { calculateFitness } from './fitness';
import { cloneGenome, createGenesisGenome, mutateGenomeWithRoll } from './genetics';
import { createSeededRng } from './rng';
import type { BiomorphGenome, EcosystemConfig, MutationIntensity } from './types';

export interface WildBounds {
  width: number;
  height: number;
}

export interface WildOrganism {
  id: number;
  lineageId: number;
  lineageHue: number;
  genome: BiomorphGenome;
  generation: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  energy: number;
  maxEnergy: number;
  age: number;
  offspringCount: number;
  fitness: number;
  metabolicCost: number;
  visibilityRisk: number;
  agility: number;
  sizeRadius: number;
  reproCooldown: number;
}

export interface WildFood {
  id: number;
  x: number;
  y: number;
  energy: number;
  radius: number;
}

export interface WildHazard {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseSpeed: number;
  detectRadius: number;
}

export interface WildHistorySample {
  timeSec: number;
  population: number;
  avgFitness: number;
  maxFitness: number;
  avgGeneration: number;
  dominantLineageId: number | null;
  births: number;
  deaths: number;
}

export type WildEventKind = 'birth' | 'death' | 'extinction' | 'milestone' | 'biome-shift';

export interface WildEvent {
  id: number;
  timeSec: number;
  kind: WildEventKind;
  message: string;
}

export interface WildSimulationState {
  status: 'running' | 'extinct';
  timeSec: number;
  ecosystem: EcosystemConfig;
  intensity: MutationIntensity;
  bounds: WildBounds;
  rngState: number;
  nextEntityId: number;
  nextEventId: number;
  maxPopulation: number;
  maxFood: number;
  foodSpawnAccum: number;
  historyAccum: number;
  births: number;
  deaths: number;
  peakFitness: number;
  peakGeneration: number;
  bestEverGenome: BiomorphGenome;
  bestEverFitness: number;
  bestEverGeneration: number;
  organisms: WildOrganism[];
  food: WildFood[];
  hazards: WildHazard[];
  history: WildHistorySample[];
  events: WildEvent[];
}

export interface CreateWildSimulationOptions {
  ecosystem: EcosystemConfig;
  seedGenome?: BiomorphGenome;
  intensity?: MutationIntensity;
  seed?: number;
  bounds?: WildBounds;
  founderCount?: number;
}

export interface WildSummary {
  population: number;
  avgFitness: number;
  maxFitness: number;
  avgGeneration: number;
  activeLineages: number;
  dominantLineageId: number | null;
  dominantLineageCount: number;
  topOrganism: WildOrganism | null;
}

export const DEFAULT_WILD_BOUNDS: WildBounds = { width: 920, height: 520 };
export const MAX_WILD_POPULATION = 28;
export const MAX_WILD_FOOD = 36;
export const MAX_WILD_HISTORY = 120;
export const MAX_WILD_EVENTS = 24;
export const MAX_WILD_DT = 0.1;

const REPRODUCTION_ENERGY_THRESHOLD = 105;
const INITIAL_FOOD_COUNT = 24;
const HISTORY_INTERVAL_SEC = 1.5;

function advanceRngSeed(seed: number): number {
  return ((Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0) || 1;
}

function clampCoord(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return (min + max) * 0.5;
  return Math.max(min, Math.min(max, value));
}

function buildOrganism(
  id: number,
  lineageId: number,
  lineageHue: number,
  genome: BiomorphGenome,
  generation: number,
  x: number,
  y: number,
  vx: number,
  vy: number,
  energy: number,
  ecosystem: EcosystemConfig,
): WildOrganism {
  const evalResult = calculateFitness(genome, ecosystem);
  const avgSegWidth =
    genome.segments.reduce((sum, seg) => sum + seg.width, 0) / Math.max(1, genome.segments.length);
  const sizeRadius = Math.max(16, Math.min(26, 13 + avgSegWidth * 0.25));
  return {
    id,
    lineageId,
    lineageHue,
    genome: cloneGenome(genome),
    generation,
    x,
    y,
    vx,
    vy,
    angle: Math.atan2(vy, vx),
    energy,
    maxEnergy: 140,
    age: 0,
    offspringCount: 0,
    fitness: evalResult.score,
    metabolicCost: evalResult.metabolicCost,
    visibilityRisk: evalResult.visibilityRisk,
    agility: evalResult.agility,
    sizeRadius,
    reproCooldown: 2.0,
  };
}

function pushEvent(state: WildSimulationState, kind: WildEventKind, message: string): void {
  state.events.unshift({
    id: state.nextEventId++,
    timeSec: state.timeSec,
    kind,
    message,
  });
  if (state.events.length > MAX_WILD_EVENTS) {
    state.events.length = MAX_WILD_EVENTS;
  }
}

function recordHistory(state: WildSimulationState): void {
  const summary = getWildSummary(state);
  state.history.push({
    timeSec: state.timeSec,
    population: summary.population,
    avgFitness: summary.avgFitness,
    maxFitness: summary.maxFitness,
    avgGeneration: summary.avgGeneration,
    dominantLineageId: summary.dominantLineageId,
    births: state.births,
    deaths: state.deaths,
  });
  if (state.history.length > MAX_WILD_HISTORY) {
    state.history.shift();
  }
}

function hazardCountForThreat(threat: EcosystemConfig['threat']): number {
  switch (threat) {
    case 'apex-stalkers':
      return 3;
    case 'airborne-hunters':
      return 3;
    case 'parasite-swarms':
      return 4;
    case 'extreme-gravity':
      return 2;
    case 'resource-scarcity':
      return 2;
    default:
      return 2;
  }
}

function foodSpawnInterval(threat: EcosystemConfig['threat']): number {
  if (threat === 'resource-scarcity') return 1.25;
  return 0.72;
}

function spawnHazards(
  bounds: WildBounds,
  ecosystem: EcosystemConfig,
  nextIdStart: number,
  seed: number,
): { hazards: WildHazard[]; nextEntityId: number } {
  const rng = createSeededRng(seed);
  const count = hazardCountForThreat(ecosystem.threat);
  const hazards: WildHazard[] = [];
  let nextEntityId = nextIdStart;
  for (let i = 0; i < count; i += 1) {
    const angle = rng.range(0, Math.PI * 2);
    const speed =
      ecosystem.threat === 'airborne-hunters'
        ? rng.range(72, 92)
        : ecosystem.threat === 'apex-stalkers'
          ? rng.range(58, 76)
          : rng.range(42, 60);
    hazards.push({
      id: nextEntityId++,
      x: rng.range(bounds.width * 0.12, bounds.width * 0.88),
      y: rng.range(bounds.height * 0.12, bounds.height * 0.88),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: ecosystem.threat === 'parasite-swarms' ? 11 : 15,
      baseSpeed: speed,
      detectRadius: ecosystem.threat === 'apex-stalkers' ? 155 : 130,
    });
  }
  return { hazards, nextEntityId };
}

export function createWildSimulation(options: CreateWildSimulationOptions): WildSimulationState {
  const bounds = options.bounds ?? DEFAULT_WILD_BOUNDS;
  const intensity = options.intensity ?? 'moderate';
  const baseSeed = (options.seed ?? 42019) >>> 0;
  const rng = createSeededRng(baseSeed);
  const founderCount = Math.max(4, Math.min(14, options.founderCount ?? 10));

  let nextEntityId = 1;
  const organisms: WildOrganism[] = [];

  for (let i = 0; i < founderCount; i += 1) {
    const lineageId = i + 1;
    const lineageHue = Math.round((i * 360) / founderCount) % 360;
    const rawGenome =
      options.seedGenome && i === 0
        ? cloneGenome(options.seedGenome)
        : options.seedGenome
          ? // Blind mutations off the founder strain so diversity exists at t=0.
            mutateGenomeWithRoll(options.seedGenome, intensity, rng).genome
          : createGenesisGenome(rng);
    const angle = rng.range(0, Math.PI * 2);
    const speed = rng.range(28, 50);
    organisms.push(
      buildOrganism(
        nextEntityId++,
        lineageId,
        lineageHue,
        rawGenome,
        0,
        rng.range(48, Math.max(60, bounds.width - 48)),
        rng.range(48, Math.max(60, bounds.height - 48)),
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        rng.range(68, 86),
        options.ecosystem,
      ),
    );
  }

  const food: WildFood[] = [];
  for (let i = 0; i < INITIAL_FOOD_COUNT; i += 1) {
    food.push({
      id: nextEntityId++,
      x: rng.range(28, Math.max(40, bounds.width - 28)),
      y: rng.range(28, Math.max(40, bounds.height - 28)),
      energy: rng.range(20, 30),
      radius: rng.range(4.5, 6.5),
    });
  }

  const hazardRes = spawnHazards(bounds, options.ecosystem, nextEntityId, advanceRngSeed(baseSeed));
  nextEntityId = hazardRes.nextEntityId;

  const top = organisms.reduce((best, o) => (o.fitness > best.fitness ? o : best), organisms[0]!);

  const state: WildSimulationState = {
    status: 'running',
    timeSec: 0,
    ecosystem: { ...options.ecosystem },
    intensity,
    bounds: { ...bounds },
    rngState: advanceRngSeed(advanceRngSeed(baseSeed)),
    nextEntityId,
    nextEventId: 1,
    maxPopulation: MAX_WILD_POPULATION,
    maxFood: MAX_WILD_FOOD,
    foodSpawnAccum: 0,
    historyAccum: 0,
    births: 0,
    deaths: 0,
    peakFitness: top.fitness,
    peakGeneration: 0,
    bestEverGenome: cloneGenome(top.genome),
    bestEverFitness: top.fitness,
    bestEverGeneration: 0,
    organisms,
    food,
    hazards: hazardRes.hazards,
    history: [],
    events: [],
  };

  recordHistory(state);
  pushEvent(
    state,
    'milestone',
    `Released ${founderCount} founders into ${formatEcosystemTitle(options.ecosystem)}.`,
  );
  return state;
}

export function setWildMutationIntensity(
  state: WildSimulationState,
  intensity: MutationIntensity,
): WildSimulationState {
  return { ...state, intensity };
}

/**
 * Changes the active environment immediately: living genomes are untouched,
 * while every organism's fitness and physiological trade-offs recalculate.
 */
export function shiftWildBiome(
  state: WildSimulationState,
  nextEcosystem: EcosystemConfig,
): WildSimulationState {
  const organisms = state.organisms.map((org) => {
    const evalResult = calculateFitness(org.genome, nextEcosystem);
    return {
      ...org,
      fitness: evalResult.score,
      metabolicCost: evalResult.metabolicCost,
      visibilityRisk: evalResult.visibilityRisk,
      agility: evalResult.agility,
    };
  });
  const hazardRes = spawnHazards(
    state.bounds,
    nextEcosystem,
    state.nextEntityId,
    advanceRngSeed(state.rngState),
  );
  const next: WildSimulationState = {
    ...state,
    ecosystem: { ...nextEcosystem },
    organisms,
    hazards: hazardRes.hazards,
    nextEntityId: hazardRes.nextEntityId,
    rngState: advanceRngSeed(state.rngState),
    history: [...state.history],
    events: [...state.events],
  };
  pushEvent(
    next,
    'biome-shift',
    `Biome shifted to ${formatEcosystemTitle(nextEcosystem)}. Selection pressures updated.`,
  );
  recordHistory(next);
  return next;
}

export function getWildSummary(state: WildSimulationState): WildSummary {
  const population = state.organisms.length;
  if (population === 0) {
    return {
      population: 0,
      avgFitness: 0,
      maxFitness: 0,
      avgGeneration: 0,
      activeLineages: 0,
      dominantLineageId: null,
      dominantLineageCount: 0,
      topOrganism: null,
    };
  }

  let fitnessSum = 0;
  let genSum = 0;
  let top = state.organisms[0]!;
  const counts = new Map<number, number>();

  for (const org of state.organisms) {
    fitnessSum += org.fitness;
    genSum += org.generation;
    if (org.fitness > top.fitness || (org.fitness === top.fitness && org.generation > top.generation)) {
      top = org;
    }
    counts.set(org.lineageId, (counts.get(org.lineageId) ?? 0) + 1);
  }

  let dominantLineageId: number | null = null;
  let dominantLineageCount = 0;
  for (const [id, count] of counts) {
    if (count > dominantLineageCount) {
      dominantLineageId = id;
      dominantLineageCount = count;
    }
  }

  return {
    population,
    avgFitness: Math.round((fitnessSum / population) * 10) / 10,
    maxFitness: top.fitness,
    avgGeneration: Math.round((genSum / population) * 10) / 10,
    activeLineages: counts.size,
    dominantLineageId,
    dominantLineageCount,
    topOrganism: top,
  };
}

/**
 * Advances the simulation by `dt` seconds, mutating `state` in place and returning it
 * for zero-churn 60fps Canvas loops.
 */
export function stepWildSimulation(
  state: WildSimulationState,
  rawDt: number,
): WildSimulationState {
  if (state.status === 'extinct') return state;
  const dt = Number.isFinite(rawDt) ? Math.max(0, Math.min(MAX_WILD_DT, rawDt)) : 0;
  if (dt === 0) return state;

  const rng = createSeededRng(state.rngState);
  state.timeSec += dt;

  const { width, height } = state.bounds;
  const margin = 20;

  // 1. Spawn ambient food based on biome scarcity.
  state.foodSpawnAccum += dt;
  const spawnInterval = foodSpawnInterval(state.ecosystem.threat);
  while (state.foodSpawnAccum >= spawnInterval) {
    state.foodSpawnAccum -= spawnInterval;
    if (state.food.length < state.maxFood) {
      state.food.push({
        id: state.nextEntityId++,
        x: rng.range(margin, Math.max(margin + 10, width - margin)),
        y: rng.range(margin, Math.max(margin + 10, height - margin)),
        energy: rng.range(20, 32),
        radius: rng.range(4.5, 6.5),
      });
    }
  }

  // 2. Move roaming hazards toward the nearest visible organism inside detection radius.
  for (const hz of state.hazards) {
    let target: WildOrganism | null = null;
    let bestScore = Infinity;
    for (const org of state.organisms) {
      const dx = org.x - hz.x;
      const dy = org.y - hz.y;
      const dist = Math.hypot(dx, dy);
      const effectiveDetect = hz.detectRadius * (0.72 + org.visibilityRisk * 0.45);
      if (dist < effectiveDetect) {
        const weighted = dist / (0.8 + org.visibilityRisk * 0.35);
        if (weighted < bestScore) {
          bestScore = weighted;
          target = org;
        }
      }
    }

    if (target) {
      const dx = target.x - hz.x;
      const dy = target.y - hz.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      hz.vx += ((dx / dist) * hz.baseSpeed - hz.vx) * Math.min(1, dt * 3.0);
      hz.vy += ((dy / dist) * hz.baseSpeed - hz.vy) * Math.min(1, dt * 3.0);
    } else if (rng.chance(dt * 0.8)) {
      const wander = Math.atan2(hz.vy, hz.vx) + rng.range(-0.9, 0.9);
      hz.vx = Math.cos(wander) * hz.baseSpeed * 0.72;
      hz.vy = Math.sin(wander) * hz.baseSpeed * 0.72;
    }

    hz.x += hz.vx * dt;
    hz.y += hz.vy * dt;
    if (hz.x < margin || hz.x > width - margin) {
      hz.vx = -hz.vx;
      hz.x = clampCoord(hz.x, margin, width - margin);
    }
    if (hz.y < margin || hz.y > height - margin) {
      hz.vy = -hz.vy;
      hz.y = clampCoord(hz.y, margin, height - margin);
    }
  }

  // 3. Step organisms: evade hazards, seek food, metabolize energy, eat, and reproduce blindly.
  const newborns: WildOrganism[] = [];
  const survivors: WildOrganism[] = [];
  const consumedFoodIds = new Set<number>();
  let projectedPop = state.organisms.length;

  for (const org of state.organisms) {
    org.age += dt;
    org.reproCooldown = Math.max(0, org.reproCooldown - dt);

    const fitnessFactor = Math.max(0.25, org.fitness / 100);
    const maxSpeed = 48 + org.agility * 28 + fitnessFactor * 16;

    // Nearest hazard for evasion.
    let nearestHz: WildHazard | null = null;
    let nearestHzDist = Infinity;
    for (const hz of state.hazards) {
      const d = Math.hypot(hz.x - org.x, hz.y - org.y);
      if (d < nearestHzDist) {
        nearestHzDist = d;
        nearestHz = hz;
      }
    }

    let desiredVx = org.vx;
    let desiredVy = org.vy;

    if (nearestHz && nearestHzDist < 105) {
      // Evade away from hazard.
      const dx = org.x - nearestHz.x;
      const dy = org.y - nearestHz.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      desiredVx = (dx / d) * maxSpeed * 1.15;
      desiredVy = (dy / d) * maxSpeed * 1.15;
    } else {
      // Seek nearest unconsumed food.
      let nearestFood: WildFood | null = null;
      let nearestFoodDist = Infinity;
      for (const f of state.food) {
        if (consumedFoodIds.has(f.id)) continue;
        const d = Math.hypot(f.x - org.x, f.y - org.y);
        if (d < nearestFoodDist) {
          nearestFoodDist = d;
          nearestFood = f;
        }
      }
      if (nearestFood) {
        const dx = nearestFood.x - org.x;
        const dy = nearestFood.y - org.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        desiredVx = (dx / d) * maxSpeed;
        desiredVy = (dy / d) * maxSpeed;
      } else if (rng.chance(dt * 1.4)) {
        const wander = org.angle + rng.range(-1.1, 1.1);
        desiredVx = Math.cos(wander) * maxSpeed * 0.65;
        desiredVy = Math.sin(wander) * maxSpeed * 0.65;
      }
    }

    const steer = Math.min(1, dt * 4.5);
    org.vx += (desiredVx - org.vx) * steer;
    org.vy += (desiredVy - org.vy) * steer;
    org.x += org.vx * dt;
    org.y += org.vy * dt;

    if (org.x < margin || org.x > width - margin) {
      org.vx = -org.vx;
      org.x = clampCoord(org.x, margin, width - margin);
    }
    if (org.y < margin || org.y > height - margin) {
      org.vy = -org.vy;
      org.y = clampCoord(org.y, margin, height - margin);
    }
    if (Math.hypot(org.vx, org.vy) > 1) {
      org.angle = Math.atan2(org.vy, org.vx);
    }

    // Metabolic drain scales with physiology and inversely with biome fitness.
    const scarcityMult = state.ecosystem.threat === 'resource-scarcity' ? 1.2 : 1.0;
    const drainRate =
      (2.4 + org.metabolicCost * 0.95) * scarcityMult * (1.28 - fitnessFactor * 0.52);
    org.energy -= drainRate * dt;

    // Eat food within reach; well-adapted organisms extract more net energy.
    for (const f of state.food) {
      if (consumedFoodIds.has(f.id)) continue;
      if (Math.hypot(f.x - org.x, f.y - org.y) <= org.sizeRadius + f.radius + 4) {
        consumedFoodIds.add(f.id);
        const efficiency = 0.72 + fitnessFactor * 0.58;
        org.energy = Math.min(org.maxEnergy, org.energy + f.energy * efficiency);
        break;
      }
    }

    // Hazard collision damages energy; high fitness mitigates impact slightly.
    for (const hz of state.hazards) {
      if (Math.hypot(hz.x - org.x, hz.y - org.y) <= org.sizeRadius + hz.radius - 2) {
        const hitDamage = 26 * (1.22 - fitnessFactor * 0.45) * dt * 2.5;
        org.energy -= hitDamage;
      }
    }

    // Starvation or old age (capped cleanly so older lineages cycle out).
    if (org.energy <= 0 || org.age > 110) {
      state.deaths += 1;
      projectedPop -= 1;
      pushEvent(
        state,
        'death',
        `Gen ${org.generation} (Lineage ${org.lineageId}, ${org.fitness} fit) perished.`,
      );
      continue;
    }

    // Autonomous reproduction with BLIND mutation (never passes EcosystemConfig!).
    if (
      org.energy >= REPRODUCTION_ENERGY_THRESHOLD &&
      org.reproCooldown <= 0 &&
      projectedPop < state.maxPopulation
    ) {
      const childEnergy = org.energy * 0.48;
      org.energy *= 0.52;
      org.reproCooldown = 4.2;
      org.offspringCount += 1;

      const mutation = mutateGenomeWithRoll(org.genome, state.intensity, rng);
      const offsetAngle = rng.range(0, Math.PI * 2);
      const childGen = org.generation + 1;
      const child = buildOrganism(
        state.nextEntityId++,
        org.lineageId,
        org.lineageHue,
        mutation.genome,
        childGen,
        clampCoord(org.x + Math.cos(offsetAngle) * 18, margin, width - margin),
        clampCoord(org.y + Math.sin(offsetAngle) * 18, margin, height - margin),
        Math.cos(offsetAngle) * 40,
        Math.sin(offsetAngle) * 40,
        childEnergy,
        state.ecosystem,
      );
      newborns.push(child);
      state.births += 1;
      projectedPop += 1;

      if (child.fitness > state.bestEverFitness) {
        state.bestEverFitness = child.fitness;
        state.bestEverGeneration = child.generation;
        state.bestEverGenome = cloneGenome(child.genome);
        state.peakFitness = child.fitness;
        pushEvent(
          state,
          'milestone',
          `New wild record! Gen ${child.generation} reached ${child.fitness} fit (d6=${mutation.roll.die}).`,
        );
      }
      if (child.generation > state.peakGeneration) {
        state.peakGeneration = child.generation;
      }
    }

    survivors.push(org);
  }

  state.food = state.food.filter((f) => !consumedFoodIds.has(f.id));
  state.organisms = [...survivors, ...newborns];

  if (state.organisms.length === 0) {
    state.status = 'extinct';
    pushEvent(state, 'extinction', 'All lineages went extinct under active selection pressures.');
    recordHistory(state);
  } else {
    state.historyAccum += dt;
    if (state.historyAccum >= HISTORY_INTERVAL_SEC) {
      state.historyAccum -= HISTORY_INTERVAL_SEC;
      recordHistory(state);
    }
  }

  state.rngState = advanceRngSeed(Math.floor(rng.next() * 2147483647) + state.rngState);
  return state;
}
