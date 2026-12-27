/**
 * Pure-TS deterministic Living Biosphere 2D simulation engine.
 * Zero React, DOM, or Cloudflare Workers dependencies.
 */

import { calculateFitness } from '../fitness';
import { cloneGenome, createGenesisGenome, mutateGenome } from '../genetics';
import type { Rng } from '../rng';
import type { BiomorphGenome, EcosystemConfig, HeadApparatusType } from '../types';
import {
  APEX_FITNESS_THRESHOLD,
  APEX_MIN_ENERGY,
  APEX_SURVIVAL_SECONDS,
  DEFAULT_BIOSPHERE_BOUNDS,
  EXTINCTION_COPY,
  FLORA_KIND_BY_TERRAIN,
  MAX_BIOSPHERE_EVENTS,
  MAX_SIMULATION_DT,
  PARTICLE_KIND_BY_CLIMATE,
  PREDATOR_KIND_BY_THREAT,
  PREDATOR_KIND_STATS,
  PREY_ARCHETYPE_STATS,
  PREY_POOL_BY_TERRAIN,
} from './constants';
import type {
  AmbientParticle,
  BiosphereBounds,
  BiosphereEvent,
  BiosphereEventKind,
  BiosphereEventSeverity,
  BiosphereState,
  CarryingCapacity,
  CreateBiosphereOptions,
  ExtinctionCause,
  ExtinctionDebrief,
  FloraProp,
  PlayerStats,
  PredatorEntity,
  PredatorKind,
  PreyArchetype,
  PreyEntity,
  RivalEntity,
  Vec2,
} from './types';

interface RngBox {
  state: number;
}

function nextRand(box: RngBox): number {
  box.state = (box.state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(box.state ^ (box.state >>> 15), 1 | box.state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randRange(box: RngBox, min: number, max: number): number {
  return min + (max - min) * nextRand(box);
}

function randPick<T>(box: RngBox, items: readonly T[]): T {
  return items[Math.floor(nextRand(box) * items.length)]!;
}

function makeRngAdapter(box: RngBox): Rng {
  const next = () => nextRand(box);
  const range = (min: number, max: number) => min + (max - min) * next();
  const int = (min: number, max: number) => {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    return Math.floor(next() * (hi - lo + 1)) + lo;
  };
  const chance = (p: number) => next() < p;
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!;
  const gaussian = (mean = 0, stdDev = 1): number => {
    const u1 = Math.max(next(), 1e-12);
    const u2 = next();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * stdDev;
  };
  return { next, range, int, chance, pick, gaussian };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function hasWeaponApparatus(apparatus: HeadApparatusType): boolean {
  return apparatus === 'mandibles' || apparatus === 'fangs' || apparatus === 'serrated-jaws';
}

function computeBodyRadius(genome: BiomorphGenome): number {
  const avgWidth =
    genome.segments.reduce((sum, s) => sum + s.width, 0) / Math.max(1, genome.segments.length);
  return clamp(avgWidth * 0.72 + genome.segments.length * 1.4, 15, 34);
}

function computeBitePower(genome: BiomorphGenome): number {
  const claws = genome.limbPairs.filter((l) => l.tipType === 'claw').length;
  let power = 0.65 + claws * 0.16;
  if (genome.headApparatus === 'mandibles') power += 0.38;
  if (genome.headApparatus === 'fangs') power += 0.5;
  if (genome.headApparatus === 'serrated-jaws') power += 0.62;
  if (genome.serrations) power += 0.18;
  return Math.round(power * 100) / 100;
}

function computeArmor(genome: BiomorphGenome): number {
  const avgThickness =
    genome.limbPairs.reduce((sum, l) => sum + l.thickness, 0) / Math.max(1, genome.limbPairs.length);
  const serrationBonus = genome.serrations ? 0.55 : 0;
  const carapaceBonus = Math.min(0.45, Math.max(0, genome.segments.length - 2) * 0.12);
  const limbBonus = Math.min(0.25, Math.max(0, avgThickness - 4) * 0.04);
  return Math.round((serrationBonus + carapaceBonus + limbBonus) * 100) / 100;
}

function computeForagingEfficiency(genome: BiomorphGenome): number {
  let eff = 0.92;
  if (genome.headApparatus === 'proboscis') eff += 0.28;
  else if (hasWeaponApparatus(genome.headApparatus)) eff += 0.1;
  eff += Math.min(0.18, genome.antennaLength / 260);
  return Math.round(eff * 100) / 100;
}

function computeCarryingCapacity(ecosystem: EcosystemConfig): CarryingCapacity {
  let maxPrey = 18;
  let maxPredators = 3;
  let maxRivals = 3;

  if (ecosystem.climate === 'oxygen-surge') {
    maxPrey += 5;
    maxRivals += 1;
  } else if (ecosystem.climate === 'sub-zero-frost' || ecosystem.climate === 'acidic-smog') {
    maxPrey -= 3;
  }

  if (ecosystem.threat === 'resource-scarcity') {
    maxPrey = Math.max(8, maxPrey - 8);
    maxPredators = 2;
  } else if (ecosystem.threat === 'parasite-swarms') {
    maxPredators = 5;
  } else if (ecosystem.threat === 'apex-stalkers') {
    maxPredators = 3;
  } else if (ecosystem.threat === 'extreme-gravity') {
    maxPredators = 2;
  }

  return {
    maxPrey: Math.max(6, maxPrey),
    maxPredators: Math.max(1, maxPredators),
    maxRivals: Math.max(1, maxRivals),
  };
}

function computeClimateStressDrain(ecosystem: EcosystemConfig, genome: BiomorphGenome): number {
  let drain = 0;
  if (ecosystem.climate === 'acidic-smog' && !genome.serrations) drain += 0.9;
  if (ecosystem.climate === 'sub-zero-frost' && genome.segments.length < 3) drain += 0.65;
  if (ecosystem.climate === 'geothermal-heat' && genome.serrations) drain += 0.55;
  if (ecosystem.threat === 'extreme-gravity') {
    const wings = genome.limbPairs.filter((l) => l.tipType === 'wing').length;
    drain += 0.45 + wings * 0.3;
  }
  return drain;
}

function computePreyEnergyYield(
  genome: BiomorphGenome,
  foragingEfficiency: number,
  prey: PreyEntity,
): number {
  let mult = foragingEfficiency;
  if (prey.archetype === 'nectar-mite' && genome.headApparatus === 'proboscis') {
    mult *= 1.45;
  } else if (prey.archetype === 'chitin-beetle' && hasWeaponApparatus(genome.headApparatus)) {
    mult *= 1.4;
  } else if (
    prey.archetype === 'spore-drifter' &&
    genome.limbPairs.some((l) => l.tipType === 'wing')
  ) {
    mult *= 1.3;
  } else if (
    prey.archetype === 'lumen-shrimp' &&
    (genome.eyeCount >= 4 || genome.antennaLength >= 32)
  ) {
    mult *= 1.3;
  }
  return Math.round(prey.energyValue * mult);
}

/**
 * Predator detection radius scaled directly by the organism's visibilityRisk trade-off.
 */
export function computeEffectiveDetectionRadius(
  predator: Pick<PredatorEntity, 'detectionRadius'>,
  visibilityRisk: number,
): number {
  return predator.detectionRadius * (0.7 + clamp(visibilityRisk, 0, 1.5) * 0.65);
}

function allocId(state: { nextEntityId: number }): number {
  return state.nextEntityId++;
}

function pushEvent(
  state: BiosphereState,
  kind: BiosphereEventKind,
  message: string,
  x: number,
  y: number,
  severity: BiosphereEventSeverity,
): void {
  const evt: BiosphereEvent = {
    id: allocId(state),
    tick: state.tick,
    time: state.time,
    kind,
    message,
    x,
    y,
    severity,
  };
  state.events.push(evt);
  if (state.events.length > MAX_BIOSPHERE_EVENTS) {
    state.events.splice(0, state.events.length - MAX_BIOSPHERE_EVENTS);
  }
}

function spawnPrey(
  box: RngBox,
  idAlloc: { nextEntityId: number },
  bounds: BiosphereBounds,
  ecosystem: EcosystemConfig,
  avoid?: Vec2,
): PreyEntity {
  const pool = PREY_POOL_BY_TERRAIN[ecosystem.terrain];
  const archetype: PreyArchetype = randPick(box, pool);
  const spec = PREY_ARCHETYPE_STATS[archetype];
  let x = randRange(box, 40, Math.max(60, bounds.width - 40));
  const y = randRange(box, 40, Math.max(60, bounds.height - 40));
  if (avoid && dist(x, y, avoid.x, avoid.y) < 110) {
    x = clamp(x + (x < bounds.width / 2 ? 150 : -150), spec.radius, bounds.width - spec.radius);
  }
  const angle = randRange(box, 0, Math.PI * 2);
  return {
    id: allocId(idAlloc),
    archetype,
    x,
    y,
    vx: Math.cos(angle) * spec.speed * 0.45,
    vy: Math.sin(angle) * spec.speed * 0.45,
    radius: spec.radius,
    energyValue: spec.energyValue,
    speed: spec.speed,
    fleeRadius: spec.fleeRadius,
    hue: spec.hue,
    phase: randRange(box, 0, Math.PI * 2),
  };
}

function spawnPredator(
  box: RngBox,
  idAlloc: { nextEntityId: number },
  bounds: BiosphereBounds,
  ecosystem: EcosystemConfig,
  avoid: Vec2,
): PredatorEntity {
  const kind: PredatorKind = PREDATOR_KIND_BY_THREAT[ecosystem.threat];
  const spec = PREDATOR_KIND_STATS[kind];
  let x = randRange(box, spec.radius + 20, Math.max(spec.radius + 40, bounds.width - spec.radius - 20));
  let y = randRange(box, spec.radius + 20, Math.max(spec.radius + 40, bounds.height - spec.radius - 20));
  for (let i = 0; i < 6 && dist(x, y, avoid.x, avoid.y) < 220; i += 1) {
    x = randRange(box, spec.radius + 20, Math.max(spec.radius + 40, bounds.width - spec.radius - 20));
    y = randRange(box, spec.radius + 20, Math.max(spec.radius + 40, bounds.height - spec.radius - 20));
  }
  const angle = randRange(box, 0, Math.PI * 2);
  return {
    id: allocId(idAlloc),
    kind,
    x,
    y,
    vx: Math.cos(angle) * spec.speed * 0.5,
    vy: Math.sin(angle) * spec.speed * 0.5,
    radius: spec.radius,
    speed: spec.speed,
    damage: spec.damage,
    detectionRadius: spec.baseDetection,
    state: 'patrol',
    stateTimer: randRange(box, 1.5, 4),
    hp: spec.hp,
    maxHp: spec.hp,
    hue: spec.hue,
    phase: randRange(box, 0, Math.PI * 2),
  };
}

function spawnRival(
  box: RngBox,
  idAlloc: { nextEntityId: number },
  bounds: BiosphereBounds,
  ecosystem: EcosystemConfig,
  avoid: Vec2,
): RivalEntity {
  const rng = makeRngAdapter(box);
  const base = createGenesisGenome(rng);
  const genome = mutateGenome(base, nextRand(box) < 0.5 ? 'moderate' : 'radical', rng);
  const evalResult = calculateFitness(genome, ecosystem);
  const radius = computeBodyRadius(genome);
  let x = randRange(box, radius + 30, Math.max(radius + 50, bounds.width - radius - 30));
  let y = randRange(box, radius + 30, Math.max(radius + 50, bounds.height - radius - 30));
  for (let i = 0; i < 6 && dist(x, y, avoid.x, avoid.y) < 190; i += 1) {
    x = randRange(box, radius + 30, Math.max(radius + 50, bounds.width - radius - 30));
    y = randRange(box, radius + 30, Math.max(radius + 50, bounds.height - radius - 30));
  }
  const speed = clamp(72 + evalResult.agility * 42, 68, 148);
  return {
    id: allocId(idAlloc),
    genome,
    fitness: evalResult.score,
    x,
    y,
    vx: 0,
    vy: 0,
    radius,
    energy: 85,
    maxEnergy: 100,
    health: 80 + Math.round(evalResult.score * 0.25),
    maxHealth: 80 + Math.round(evalResult.score * 0.25),
    speed,
    bitePower: computeBitePower(genome),
    armor: computeArmor(genome),
    heading: randRange(box, 0, Math.PI * 2),
    cooldown: 0,
    hue: genome.primaryHue,
    phase: randRange(box, 0, Math.PI * 2),
  };
}

function spawnFlora(
  box: RngBox,
  idAlloc: { nextEntityId: number },
  bounds: BiosphereBounds,
  ecosystem: EcosystemConfig,
  count: number,
): FloraProp[] {
  const kind = FLORA_KIND_BY_TERRAIN[ecosystem.terrain];
  const baseHue =
    ecosystem.terrain === 'murky-swamp'
      ? 140
      : ecosystem.terrain === 'basalt-crags'
        ? 22
        : ecosystem.terrain === 'cloud-canopy'
          ? 195
          : ecosystem.terrain === 'glass-desert'
            ? 42
            : ecosystem.terrain === 'abyssal-trench'
              ? 215
              : 282;

  const props: FloraProp[] = [];
  for (let i = 0; i < count; i += 1) {
    props.push({
      id: allocId(idAlloc),
      kind,
      x: randRange(box, 36, Math.max(60, bounds.width - 36)),
      y: randRange(box, 36, Math.max(60, bounds.height - 36)),
      size: randRange(box, 18, 42),
      swayPhase: randRange(box, 0, Math.PI * 2),
      hue: (baseHue + randRange(box, -20, 20) + 360) % 360,
    });
  }
  return props;
}

function spawnParticles(
  box: RngBox,
  idAlloc: { nextEntityId: number },
  bounds: BiosphereBounds,
  ecosystem: EcosystemConfig,
  count: number,
): AmbientParticle[] {
  const kind = PARTICLE_KIND_BY_CLIMATE[ecosystem.climate];
  const baseHue =
    ecosystem.climate === 'acidic-smog'
      ? 88
      : ecosystem.climate === 'geothermal-heat'
        ? 16
        : ecosystem.climate === 'sub-zero-frost'
          ? 196
          : ecosystem.climate === 'oxygen-surge'
            ? 162
            : 248;

  const list: AmbientParticle[] = [];
  for (let i = 0; i < count; i += 1) {
    const maxLife = randRange(box, 4, 11);
    list.push({
      id: allocId(idAlloc),
      kind,
      x: randRange(box, 0, bounds.width),
      y: randRange(box, 0, bounds.height),
      vx: randRange(box, -16, 16),
      vy: kind === 'ember' || kind === 'bubble' ? randRange(box, -28, -8) : randRange(box, -10, 14),
      size: randRange(box, 1.5, 4.2),
      alpha: randRange(box, 0.25, 0.72),
      life: randRange(box, 0, maxLife),
      maxLife,
      hue: (baseHue + randRange(box, -18, 18) + 360) % 360,
    });
  }
  return list;
}

function steerToward(
  entity: { x: number; y: number; vx: number; vy: number },
  speed: number,
  tx: number,
  ty: number,
  dt: number,
  turnRate = 5.2,
  speedScale = 1,
): void {
  const dx = tx - entity.x;
  const dy = ty - entity.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.001) return;
  const desiredVx = (dx / d) * speed * speedScale;
  const desiredVy = (dy / d) * speed * speedScale;
  const blend = clamp(turnRate * dt, 0, 1);
  entity.vx += (desiredVx - entity.vx) * blend;
  entity.vy += (desiredVy - entity.vy) * blend;
}

function keepInsideBounds(
  entity: { x: number; y: number; vx: number; vy: number; radius: number },
  bounds: BiosphereBounds,
): void {
  const minX = entity.radius;
  const maxX = Math.max(entity.radius, bounds.width - entity.radius);
  const minY = entity.radius;
  const maxY = Math.max(entity.radius, bounds.height - entity.radius);

  if (entity.x < minX) {
    entity.x = minX;
    entity.vx = Math.abs(entity.vx) * 0.6;
  } else if (entity.x > maxX) {
    entity.x = maxX;
    entity.vx = -Math.abs(entity.vx) * 0.6;
  }

  if (entity.y < minY) {
    entity.y = minY;
    entity.vy = Math.abs(entity.vy) * 0.6;
  } else if (entity.y > maxY) {
    entity.y = maxY;
    entity.vy = -Math.abs(entity.vy) * 0.6;
  }
}

function buildExtinctionDebrief(
  state: BiosphereState,
  cause: ExtinctionCause,
): ExtinctionDebrief {
  const copy = EXTINCTION_COPY[cause];
  const dominantPros = state.player.fitness.pros.slice(0, 3).map((p) => p.label);
  const dominantCons = state.player.fitness.cons.slice(0, 3).map((c) => c.label);

  return {
    cause,
    headline: copy.headline,
    summary: `Survived ${state.time.toFixed(1)}s · Ate ${state.counters.preyEaten} prey · Repelled ${state.counters.predatorsRepelled} predators · Defeated ${state.counters.rivalsDefeated} rivals.`,
    survivedSeconds: Math.round(state.time * 10) / 10,
    peakFitness: state.player.stats.fitness,
    preyEaten: state.counters.preyEaten,
    rivalsDefeated: state.counters.rivalsDefeated,
    predatorsRepelled: state.counters.predatorsRepelled,
    finalEnergy: Math.round(state.player.stats.energy),
    finalHealth: 0,
    dominantPros,
    dominantCons,
    adaptiveTip: copy.adaptiveTip,
  };
}

/**
 * Initializes a fresh, fully deterministic Living Biosphere simulation state.
 */
export function createBiosphere(options: CreateBiosphereOptions): BiosphereState {
  const seed = (options.seed ?? 20261227) >>> 0;
  const box: RngBox = { state: seed };
  const rawWidth = options.bounds?.width;
  const rawHeight = options.bounds?.height;
  const bounds: BiosphereBounds = {
    width:
      typeof rawWidth === 'number' && Number.isFinite(rawWidth)
        ? Math.max(320, rawWidth)
        : DEFAULT_BIOSPHERE_BOUNDS.width,
    height:
      typeof rawHeight === 'number' && Number.isFinite(rawHeight)
        ? Math.max(240, rawHeight)
        : DEFAULT_BIOSPHERE_BOUNDS.height,
  };
  const ecosystem: EcosystemConfig = { ...options.ecosystem };
  const genome = cloneGenome(options.genome);
  const fitness = calculateFitness(genome, ecosystem);

  const playerStats: PlayerStats = {
    energy: 100,
    maxEnergy: 100,
    health: 100,
    maxHealth: 100,
    fitness: fitness.score,
    metabolicCost: fitness.metabolicCost,
    visibilityRisk: fitness.visibilityRisk,
    agility: fitness.agility,
    speed: clamp(92 + fitness.agility * 52, 86, 196),
    radius: computeBodyRadius(genome),
    bitePower: computeBitePower(genome),
    armor: computeArmor(genome),
    foragingEfficiency: computeForagingEfficiency(genome),
    sensorRange: clamp(
      120 + genome.eyeCount * 14 + genome.antennaLength * 1.4,
      140,
      320,
    ),
    alive: true,
    causeOfDeath: null,
  };

  const center: Vec2 = { x: bounds.width / 2, y: bounds.height / 2 };
  const idAlloc = { nextEntityId: 1 };
  const carryingCapacity = computeCarryingCapacity(ecosystem);

  const prey: PreyEntity[] = [];
  for (let i = 0; i < Math.max(4, Math.floor(carryingCapacity.maxPrey * 0.78)); i += 1) {
    prey.push(spawnPrey(box, idAlloc, bounds, ecosystem, center));
  }

  const predators: PredatorEntity[] = [];
  for (let i = 0; i < Math.max(1, carryingCapacity.maxPredators - 1); i += 1) {
    predators.push(spawnPredator(box, idAlloc, bounds, ecosystem, center));
  }

  const rivals: RivalEntity[] = [];
  for (let i = 0; i < Math.max(1, carryingCapacity.maxRivals - 1); i += 1) {
    rivals.push(spawnRival(box, idAlloc, bounds, ecosystem, center));
  }

  const flora = spawnFlora(box, idAlloc, bounds, ecosystem, 14);
  const particles = spawnParticles(box, idAlloc, bounds, ecosystem, 28);

  return {
    seed,
    rngState: box.state,
    tick: 0,
    time: 0,
    bounds,
    ecosystem,
    status: 'running',
    player: {
      x: center.x,
      y: center.y,
      vx: 0,
      vy: 0,
      heading: 0,
      target: null,
      phase: 0,
      hurtFlash: 0,
      feedFlash: 0,
      combatCooldown: 0,
      genome,
      fitness,
      stats: playerStats,
    },
    prey,
    predators,
    rivals,
    flora,
    particles,
    events: [],
    counters: {
      preyEaten: 0,
      rivalsDefeated: 0,
      predatorsRepelled: 0,
      predatorHits: 0,
      starvationSeconds: 0,
      apexTimerSeconds: 0,
      apexCrowned: false,
    },
    carryingCapacity,
    debrief: null,
    nextEntityId: idAlloc.nextEntityId,
    preySpawnTimer: 1.6,
    predatorSpawnTimer: 4.5,
    rivalSpawnTimer: 6.5,
    starvingEventCooldown: 0,
  };
}

/**
 * Sets or clears a manual click/tap steering target clamped to the arena bounds.
 */
export function setBiosphereTarget(state: BiosphereState, target: Vec2 | null): BiosphereState {
  if (!target) {
    return {
      ...state,
      player: { ...state.player, target: null },
    };
  }
  const r = state.player.stats.radius;
  return {
    ...state,
    player: {
      ...state.player,
      target: {
        x: clamp(target.x, r, Math.max(r, state.bounds.width - r)),
        y: clamp(target.y, r, Math.max(r, state.bounds.height - r)),
      },
    },
  };
}

function cloneState(prev: BiosphereState): BiosphereState {
  return {
    ...prev,
    bounds: { ...prev.bounds },
    ecosystem: { ...prev.ecosystem },
    player: {
      ...prev.player,
      target: prev.player.target ? { ...prev.player.target } : null,
      stats: { ...prev.player.stats },
    },
    prey: prev.prey.map((p) => ({ ...p })),
    predators: prev.predators.map((p) => ({ ...p })),
    rivals: prev.rivals.map((r) => ({ ...r })),
    flora: prev.flora,
    particles: prev.particles.map((pt) => ({ ...pt })),
    events: prev.events.slice(),
    counters: { ...prev.counters },
    carryingCapacity: { ...prev.carryingCapacity },
    debrief: prev.debrief ? { ...prev.debrief } : null,
  };
}

/**
 * Advances the simulation by one deterministic step (`rawDt` clamped to `[0, 0.05s]`).
 * Returns a fresh state object without mutating the input state.
 */
export function stepBiosphere(prevState: BiosphereState, rawDt: number): BiosphereState {
  const dt = Number.isFinite(rawDt) ? clamp(rawDt, 0, MAX_SIMULATION_DT) : 0;
  if (dt === 0) return prevState;

  const state = cloneState(prevState);
  const box: RngBox = { state: state.rngState };

  state.tick += 1;
  state.time += dt;

  // Ambient particles continue drifting even after extinction for atmospheric calm.
  for (const pt of state.particles) {
    pt.life += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.x < -8) pt.x = state.bounds.width + 8;
    if (pt.x > state.bounds.width + 8) pt.x = -8;
    if (pt.y < -8) pt.y = state.bounds.height + 8;
    if (pt.y > state.bounds.height + 8) pt.y = -8;
    if (pt.life >= pt.maxLife) {
      pt.life = 0;
    }
  }

  if (!state.player.stats.alive) {
    state.rngState = box.state;
    return state;
  }

  const player = state.player;
  const stats = player.stats;
  player.phase += dt * 4.2;
  player.hurtFlash = Math.max(0, player.hurtFlash - dt * 2.8);
  player.feedFlash = Math.max(0, player.feedFlash - dt * 2.5);
  player.combatCooldown = Math.max(0, player.combatCooldown - dt);
  state.starvingEventCooldown = Math.max(0, state.starvingEventCooldown - dt);

  // 1. Player steering: manual target takes priority; otherwise autonomous foraging/evasion AI.
  if (player.target) {
    const dToTarget = dist(player.x, player.y, player.target.x, player.target.y);
    if (dToTarget <= stats.radius * 0.85) {
      player.target = null;
    } else {
      steerToward(player, stats.speed, player.target.x, player.target.y, dt, 6.5);
    }
  } else {
    // Check nearest threatening predator first.
    let nearestThreat: PredatorEntity | null = null;
    let nearestThreatDist = Infinity;
    for (const pred of state.predators) {
      const d = dist(player.x, player.y, pred.x, pred.y);
      if (d < stats.sensorRange && d < nearestThreatDist) {
        nearestThreat = pred;
        nearestThreatDist = d;
      }
    }

    if (nearestThreat && stats.bitePower < 1.35) {
      const awayX = player.x + (player.x - nearestThreat.x);
      const awayY = player.y + (player.y - nearestThreat.y);
      steerToward(player, stats.speed, awayX, awayY, dt, 5.5);
    } else {
      // Otherwise seek nearest prey within range, or patrol softly.
      let nearestPrey: PreyEntity | null = null;
      let nearestPreyDist = Infinity;
      for (const p of state.prey) {
        const d = dist(player.x, player.y, p.x, p.y);
        if (d < nearestPreyDist) {
          nearestPrey = p;
          nearestPreyDist = d;
        }
      }
      if (nearestPrey) {
        steerToward(player, stats.speed, nearestPrey.x, nearestPrey.y, dt, 4.2, 0.92);
      }
    }
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;
  if (Math.hypot(player.vx, player.vy) > 6) {
    player.heading = Math.atan2(player.vy, player.vx);
  }
  const playerBox = { x: player.x, y: player.y, vx: player.vx, vy: player.vy, radius: stats.radius };
  keepInsideBounds(playerBox, state.bounds);
  player.x = playerBox.x;
  player.y = playerBox.y;
  player.vx = playerBox.vx;
  player.vy = playerBox.vy;

  // 2. Metabolic drain, biome stress & starvation.
  const stressDrain = computeClimateStressDrain(state.ecosystem, player.genome);
  const energyDrain = (1.3 + stats.metabolicCost * 1.15 + stressDrain * 0.45) * dt;
  stats.energy = clamp(stats.energy - energyDrain, 0, stats.maxEnergy);

  let deathCause: ExtinctionCause | null = null;
  if (stats.energy <= 0) {
    state.counters.starvationSeconds += dt;
    const starvationDamage = (6.5 + stats.metabolicCost * 1.4) * dt;
    stats.health = clamp(stats.health - starvationDamage, 0, stats.maxHealth);
    if (state.starvingEventCooldown <= 0) {
      pushEvent(state, 'starving', 'Energy depleted — foraging urgently!', player.x, player.y, 'warn');
      state.starvingEventCooldown = 3.5;
    }
    if (stats.health <= 0) {
      deathCause = 'starvation';
    }
  } else if (stressDrain > 0.7 && stats.health > 0) {
    stats.health = clamp(stats.health - stressDrain * 0.35 * dt, 0, stats.maxHealth);
    if (stats.health <= 0) {
      deathCause = 'environmental-stress';
    }
  } else if (stats.energy > 65 && stats.health < stats.maxHealth) {
    stats.health = clamp(stats.health + 1.8 * dt, 0, stats.maxHealth);
  }

  // 3. Prey movement, fleeing & consumption.
  const eatenPreyIds = new Set<number>();
  for (const p of state.prey) {
    p.phase += dt * 5;
    const dPlayer = dist(p.x, p.y, player.x, player.y);

    if (!deathCause && dPlayer <= stats.radius + p.radius + 2) {
      const gained = computePreyEnergyYield(player.genome, stats.foragingEfficiency, p);
      stats.energy = clamp(stats.energy + gained, 0, stats.maxEnergy);
      player.feedFlash = 1;
      state.counters.preyEaten += 1;
      eatenPreyIds.add(p.id);
      pushEvent(
        state,
        'ate-prey',
        `Caught ${p.archetype.replace('-', ' ')} (+${gained} energy)`,
        p.x,
        p.y,
        'good',
      );
      continue;
    }

    // Flee closer threats; low-visibility players spook prey less easily.
    const fleeDist = p.fleeRadius * (0.72 + clamp(stats.visibilityRisk, 0, 1.4) * 0.35);
    if (dPlayer < fleeDist) {
      steerToward(p, p.speed, p.x + (p.x - player.x), p.y + (p.y - player.y), dt, 6.2, 1.25);
    } else if (nextRand(box) < dt * 1.4) {
      const angle = randRange(box, 0, Math.PI * 2);
      p.vx = Math.cos(angle) * p.speed * 0.55;
      p.vy = Math.sin(angle) * p.speed * 0.55;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    keepInsideBounds(p, state.bounds);
  }
  if (eatenPreyIds.size > 0) {
    state.prey = state.prey.filter((p) => !eatenPreyIds.has(p.id));
  }

  // 4. Rivals forage, starve & clash.
  const defeatedRivalIds = new Set<number>();
  const rivalEatenPreyIds = new Set<number>();
  for (const r of state.rivals) {
    r.phase += dt * 3.8;
    r.cooldown = Math.max(0, r.cooldown - dt);
    r.energy = clamp(r.energy - (0.8 + (100 - r.fitness) * 0.015) * dt, 0, r.maxEnergy);
    if (r.energy <= 0) {
      r.health = clamp(r.health - 4.5 * dt, 0, r.maxHealth);
      if (r.health <= 0) {
        defeatedRivalIds.add(r.id);
        continue;
      }
    }

    // Rival hunts nearest prey not already claimed this tick.
    let targetPrey: PreyEntity | null = null;
    let bestD = Infinity;
    for (const p of state.prey) {
      if (rivalEatenPreyIds.has(p.id)) continue;
      const d = dist(r.x, r.y, p.x, p.y);
      if (d < bestD) {
        targetPrey = p;
        bestD = d;
      }
    }
    if (targetPrey) {
      steerToward(r, r.speed, targetPrey.x, targetPrey.y, dt, 3.6, 0.9);
      if (bestD <= r.radius + targetPrey.radius + 1) {
        r.energy = clamp(r.energy + targetPrey.energyValue * 0.9, 0, r.maxEnergy);
        rivalEatenPreyIds.add(targetPrey.id);
      }
    } else if (nextRand(box) < dt * 1.1) {
      const angle = randRange(box, 0, Math.PI * 2);
      r.vx = Math.cos(angle) * r.speed * 0.6;
      r.vy = Math.sin(angle) * r.speed * 0.6;
    }

    r.x += r.vx * dt;
    r.y += r.vy * dt;
    if (Math.hypot(r.vx, r.vy) > 5) {
      r.heading = Math.atan2(r.vy, r.vx);
    }
    keepInsideBounds(r, state.bounds);

    // Rival vs Player clash.
    const dClash = dist(r.x, r.y, player.x, player.y);
    if (dClash <= r.radius + stats.radius && player.combatCooldown <= 0 && r.cooldown <= 0 && !deathCause) {
      const playerPower =
        stats.fitness * 0.45 + stats.bitePower * 22 + stats.armor * 14 + (stats.energy / stats.maxEnergy) * 14;
      const rivalPower =
        r.fitness * 0.45 + r.bitePower * 22 + r.armor * 14 + (r.energy / r.maxEnergy) * 14;
      player.combatCooldown = 0.75;
      r.cooldown = 0.75;

      if (playerPower >= rivalPower) {
        const dmg = 26 + stats.bitePower * 18;
        r.health -= dmg;
        const recoil = Math.max(2, 9 - stats.armor * 6);
        stats.health = clamp(stats.health - recoil, 0, stats.maxHealth);
        player.feedFlash = 0.7;
        if (stats.health <= 0) {
          deathCause = 'rival-combat';
        }
        if (r.health <= 0) {
          defeatedRivalIds.add(r.id);
          if (!deathCause) {
            stats.energy = clamp(stats.energy + 28, 0, stats.maxEnergy);
          }
          state.counters.rivalsDefeated += 1;
          pushEvent(state, 'rival-defeated', 'Outcompeted a rival lineage (+28 energy)', r.x, r.y, 'good');
        } else {
          pushEvent(state, 'rival-clash', 'Won territorial clash with rival', r.x, r.y, 'info');
        }
      } else {
        const dmg = Math.max(6, 18 * (1 - Math.min(0.55, stats.armor * 0.45)));
        stats.health = clamp(stats.health - dmg, 0, stats.maxHealth);
        player.hurtFlash = 1;
        pushEvent(state, 'rival-clash', `Rival pushed back (-${Math.round(dmg)} HP)`, r.x, r.y, 'warn');
        if (stats.health <= 0) {
          deathCause = 'rival-combat';
        }
      }
    }
  }
  if (rivalEatenPreyIds.size > 0) {
    state.prey = state.prey.filter((p) => !rivalEatenPreyIds.has(p.id));
  }
  if (defeatedRivalIds.size > 0) {
    state.rivals = state.rivals.filter((r) => !defeatedRivalIds.has(r.id));
  }

  // 5. Threat predators patrol, detect by visibilityRisk, chase, and clash.
  const slainPredIds = new Set<number>();
  const clawCount = player.genome.limbPairs.filter((l) => l.tipType === 'claw').length;
  for (const pred of state.predators) {
    pred.phase += dt * 4.5;
    pred.stateTimer = Math.max(0, pred.stateTimer - dt);

    const dPlayer = dist(pred.x, pred.y, player.x, player.y);
    const detection = computeEffectiveDetectionRadius(pred, stats.visibilityRisk);

    if (pred.state === 'recover') {
      if (pred.stateTimer <= 0) pred.state = 'patrol';
    } else if (dPlayer <= detection) {
      pred.state = 'chase';
      pred.stateTimer = 2.0;
    } else if (pred.state === 'chase' && pred.stateTimer <= 0 && dPlayer > detection * 1.25) {
      pred.state = 'patrol';
    }

    if (pred.state === 'chase') {
      steerToward(pred, pred.speed, player.x, player.y, dt, 4.8, 1.05);
    } else if (pred.state === 'recover') {
      steerToward(pred, pred.speed, pred.x + (pred.x - player.x), pred.y + (pred.y - player.y), dt, 3.2, 0.7);
    } else if (pred.stateTimer <= 0) {
      const angle = randRange(box, 0, Math.PI * 2);
      pred.vx = Math.cos(angle) * pred.speed * 0.55;
      pred.vy = Math.sin(angle) * pred.speed * 0.55;
      pred.stateTimer = randRange(box, 2, 4.5);
    }

    pred.x += pred.vx * dt;
    pred.y += pred.vy * dt;
    keepInsideBounds(pred, state.bounds);

    if (dPlayer <= pred.radius + stats.radius && player.combatCooldown <= 0 && !deathCause) {
      player.combatCooldown = 0.85;
      pred.state = 'recover';
      pred.stateTimer = 1.6;

      const armorMitigation = Math.min(0.55, stats.armor * 0.45);
      const label = PREDATOR_KIND_STATS[pred.kind].label;

      // Parasite swarms specifically test grooming claws and dorsal serrations.
      const isParasite = pred.kind === 'parasite';
      const playerWinsExchange = isParasite
        ? (player.genome.serrations ? 28 : 0) +
            clawCount * 18 +
            stats.fitness * 0.25 +
            (stats.energy / stats.maxEnergy) * 8 >=
          42
        : stats.fitness * 0.45 +
            stats.bitePower * 22 +
            stats.armor * 18 +
            (stats.energy / stats.maxEnergy) * 12 >=
            pred.damage * 2.1 + pred.maxHp * 0.3 ||
          (stats.bitePower >= 1.15 && stats.fitness >= 68);

      if (playerWinsExchange) {
        const counterDamage = isParasite
          ? 18 + clawCount * 12 + (player.genome.serrations ? 14 : 0)
          : 28 + stats.bitePower * 22;
        pred.hp -= counterDamage;
        const graze = Math.max(2, Math.round(pred.damage * 0.35 * (1 - armorMitigation)));
        stats.health = clamp(stats.health - graze, 0, stats.maxHealth);
        player.feedFlash = 0.85;
        if (stats.health <= 0) {
          deathCause = isParasite ? 'parasites' : 'predation';
        }

        if (pred.hp <= 0) {
          slainPredIds.add(pred.id);
          if (!deathCause) {
            stats.energy = clamp(stats.energy + 36, 0, stats.maxEnergy);
          }
          state.counters.predatorsRepelled += 1;
          pushEvent(state, 'predator-slain', `Slayed ${label}! (+36 energy)`, pred.x, pred.y, 'good');
        } else {
          state.counters.predatorsRepelled += 1;
          pushEvent(state, 'predator-hit', `Repelled ${label} (-${graze} HP)`, pred.x, pred.y, 'info');
        }
      } else {
        const dmg = Math.max(4, Math.round(pred.damage * (1 - armorMitigation)));
        stats.health = clamp(stats.health - dmg, 0, stats.maxHealth);
        player.hurtFlash = 1;
        state.counters.predatorHits += 1;
        pushEvent(state, 'predator-hit', `${label} struck (-${dmg} HP)`, pred.x, pred.y, 'critical');
        if (stats.health <= 0) {
          deathCause = isParasite ? 'parasites' : 'predation';
        }
      }
    }
  }
  if (slainPredIds.size > 0) {
    state.predators = state.predators.filter((p) => !slainPredIds.has(p.id));
  }

  // 6. Respawn timers obeying carrying capacity.
  state.preySpawnTimer -= dt;
  if (state.preySpawnTimer <= 0) {
    if (state.prey.length < state.carryingCapacity.maxPrey) {
      state.prey.push(spawnPrey(box, state, state.bounds, state.ecosystem, player));
    }
    state.preySpawnTimer = state.ecosystem.threat === 'resource-scarcity' ? 2.8 : 1.5;
  }

  state.predatorSpawnTimer -= dt;
  if (state.predatorSpawnTimer <= 0) {
    if (state.predators.length < state.carryingCapacity.maxPredators) {
      state.predators.push(spawnPredator(box, state, state.bounds, state.ecosystem, player));
    }
    state.predatorSpawnTimer = 5.5;
  }

  state.rivalSpawnTimer -= dt;
  if (state.rivalSpawnTimer <= 0) {
    if (state.rivals.length < state.carryingCapacity.maxRivals) {
      state.rivals.push(spawnRival(box, state, state.bounds, state.ecosystem, player));
    }
    state.rivalSpawnTimer = 7.5;
  }

  // 7. Extinction or Apex Dominance milestone check.
  if (deathCause || stats.health <= 0) {
    const finalCause: ExtinctionCause = deathCause ?? 'starvation';
    stats.alive = false;
    stats.health = 0;
    stats.causeOfDeath = finalCause;
    state.status = 'extinct';
    state.debrief = buildExtinctionDebrief(state, finalCause);
    pushEvent(state, 'extinct', `Lineage extinct: ${state.debrief.headline}`, player.x, player.y, 'critical');
  } else if (
    !state.counters.apexCrowned &&
    stats.fitness >= APEX_FITNESS_THRESHOLD &&
    stats.energy >= APEX_MIN_ENERGY
  ) {
    state.counters.apexTimerSeconds += dt;
    if (state.counters.apexTimerSeconds >= APEX_SURVIVAL_SECONDS) {
      state.counters.apexCrowned = true;
      state.status = 'apex';
      pushEvent(
        state,
        'apex-crowned',
        'Apex Dominance achieved! This lineage rules the biome.',
        player.x,
        player.y,
        'good',
      );
    }
  }

  state.rngState = box.state;
  return state;
}
