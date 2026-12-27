import { describe, expect, it } from 'vitest';
import {
  APEX_FITNESS_THRESHOLD,
  APEX_SURVIVAL_SECONDS,
  calculateFitness,
  clampGenome,
  computeEffectiveDetectionRadius,
  createBiosphere,
  createGenesisGenome,
  createSeededRng,
  GENOME_SCHEMA_VERSION,
  PREDATOR_KIND_BY_THREAT,
  setBiosphereTarget,
  stepBiosphere,
  THREATS,
  type BiomorphGenome,
  type BiosphereState,
  type EcosystemConfig,
} from '../index';

const SWAMP_ECOSYSTEM: EcosystemConfig = {
  terrain: 'murky-swamp',
  climate: 'oxygen-surge',
  threat: 'apex-stalkers',
};

function makeStealthGenome(): BiomorphGenome {
  return clampGenome({
    schemaVersion: GENOME_SCHEMA_VERSION,
    segments: [
      { width: 18, height: 18, yOffset: 0 },
      { width: 20, height: 20, yOffset: 0 },
    ],
    limbPairs: [
      { length1: 20, length2: 18, angle1: 0.2, angle2: 0.4, thickness: 4, tipType: 'pad' },
    ],
    antennaCount: 2,
    antennaLength: 20,
    antennaCurve: 0,
    antennaTip: 'bulb',
    eyeCount: 2,
    eyeSize: 4,
    eyeSpacing: 0.5,
    headApparatus: 'proboscis',
    serrations: false,
    primaryHue: 145,
    secondaryHue: 165,
    glowHue: 140,
    markingsCount: 1,
    markingsStyle: 'stripes',
    glowIntensity: 0,
    asymmetry: 0,
    allometricGradient: 0,
  });
}

function makeGlowingGiantGenome(): BiomorphGenome {
  return clampGenome({
    schemaVersion: GENOME_SCHEMA_VERSION,
    segments: [
      { width: 46, height: 42, yOffset: 0 },
      { width: 52, height: 48, yOffset: 0 },
      { width: 48, height: 44, yOffset: 0 },
      { width: 44, height: 40, yOffset: 0 },
    ],
    limbPairs: [
      { length1: 42, length2: 36, angle1: 0.4, angle2: 0.5, thickness: 9, tipType: 'glow-orb' },
      { length1: 42, length2: 36, angle1: 0.1, angle2: 0.5, thickness: 9, tipType: 'wing' },
      { length1: 40, length2: 34, angle1: -0.2, angle2: 0.6, thickness: 9, tipType: 'glow-orb' },
      { length1: 38, length2: 32, angle1: -0.4, angle2: 0.6, thickness: 8, tipType: 'wing' },
    ],
    antennaCount: 4,
    antennaLength: 40,
    antennaCurve: 0.4,
    antennaTip: 'feather',
    eyeCount: 6,
    eyeSize: 8,
    eyeSpacing: 0.7,
    headApparatus: 'serrated-jaws',
    serrations: true,
    primaryHue: 300,
    secondaryHue: 220,
    glowHue: 185,
    markingsCount: 6,
    markingsStyle: 'chevrons',
    glowIntensity: 1,
    asymmetry: 0,
    allometricGradient: 0.1,
  });
}

function stepMany(initial: BiosphereState, ticks: number, dt = 1 / 30): BiosphereState {
  let state = initial;
  for (let i = 0; i < ticks; i += 1) {
    state = stepBiosphere(state, dt);
  }
  return state;
}

describe('Living Biosphere simulation engine', () => {
  it('runs deterministically for identical seeds and diverges across seeds', () => {
    const genome = createGenesisGenome(createSeededRng(42));
    const runA = stepMany(
      createBiosphere({ genome, ecosystem: SWAMP_ECOSYSTEM, seed: 12345 }),
      180,
      1 / 30,
    );
    const runB = stepMany(
      createBiosphere({ genome, ecosystem: SWAMP_ECOSYSTEM, seed: 12345 }),
      180,
      1 / 30,
    );
    const runC = stepMany(
      createBiosphere({ genome, ecosystem: SWAMP_ECOSYSTEM, seed: 99999 }),
      180,
      1 / 30,
    );

    expect(runA).toEqual(runB);
    expect(runA.rngState).not.toBe(runC.rngState);
    expect(runA.player.x).not.toBe(runC.player.x);
  });

  it('does not mutate previous state snapshots when stepping or setting target', () => {
    const genome = createGenesisGenome(createSeededRng(7));
    const initial = createBiosphere({ genome, ecosystem: SWAMP_ECOSYSTEM, seed: 7 });
    const snapshot = JSON.stringify(initial);

    const targeted = setBiosphereTarget(initial, { x: 900, y: 500 });
    const next = stepBiosphere(targeted, 0.03);

    expect(JSON.stringify(initial)).toBe(snapshot);
    expect(next.tick).toBe(1);
    expect(targeted.tick).toBe(0);
    expect(next.player.target).toEqual({ x: 900, y: 500 });
  });

  it('clamps extreme/negative/NaN dt safely and preserves finite bounds over 600 ticks', () => {
    const genome = createGenesisGenome(createSeededRng(19));
    let state = createBiosphere({
      genome,
      ecosystem: SWAMP_ECOSYSTEM,
      seed: 19,
      bounds: { width: 800, height: 500 },
    });

    // Bad dt inputs are ignored or clamped cleanly
    expect(stepBiosphere(state, -1)).toBe(state);
    expect(stepBiosphere(state, Number.NaN)).toBe(state);
    const huge = stepBiosphere(state, 999);
    expect(huge.time).toBeCloseTo(0.05, 5);

    state = stepMany(state, 600, 1 / 30);
    expect(Number.isFinite(state.player.x)).toBe(true);
    expect(Number.isFinite(state.player.y)).toBe(true);
    expect(state.player.x).toBeGreaterThanOrEqual(state.player.stats.radius);
    expect(state.player.x).toBeLessThanOrEqual(state.bounds.width - state.player.stats.radius);
    expect(state.player.y).toBeGreaterThanOrEqual(state.player.stats.radius);
    expect(state.player.y).toBeLessThanOrEqual(state.bounds.height - state.player.stats.radius);

    expect(state.prey.length).toBeLessThanOrEqual(state.carryingCapacity.maxPrey);
    expect(state.predators.length).toBeLessThanOrEqual(state.carryingCapacity.maxPredators);
    expect(state.rivals.length).toBeLessThanOrEqual(state.carryingCapacity.maxRivals);
    expect(state.events.length).toBeLessThanOrEqual(24);
  });

  it('maps each threat axis to its matching predator kind and scales carrying capacity', () => {
    const genome = createGenesisGenome(createSeededRng(100));
    for (const threat of THREATS) {
      const state = createBiosphere({
        genome,
        ecosystem: { ...SWAMP_ECOSYSTEM, threat: threat.id },
        seed: 100,
      });
      expect(state.predators.length).toBeGreaterThan(0);
      expect(state.predators.every((p) => p.kind === PREDATOR_KIND_BY_THREAT[threat.id])).toBe(true);
    }

    const lush = createBiosphere({
      genome,
      ecosystem: { terrain: 'murky-swamp', climate: 'oxygen-surge', threat: 'apex-stalkers' },
      seed: 1,
    });
    const scarce = createBiosphere({
      genome,
      ecosystem: { terrain: 'murky-swamp', climate: 'acidic-smog', threat: 'resource-scarcity' },
      seed: 1,
    });
    expect(scarce.carryingCapacity.maxPrey).toBeLessThan(lush.carryingCapacity.maxPrey);
  });

  it('enforces visibilityRisk and metabolicCost trade-offs', () => {
    const stealth = createBiosphere({
      genome: makeStealthGenome(),
      ecosystem: { terrain: 'glass-desert', climate: 'geothermal-heat', threat: 'airborne-hunters' },
      seed: 55,
    });
    const giant = createBiosphere({
      genome: makeGlowingGiantGenome(),
      ecosystem: { terrain: 'glass-desert', climate: 'geothermal-heat', threat: 'airborne-hunters' },
      seed: 55,
    });

    const predator = { detectionRadius: 200 };
    expect(computeEffectiveDetectionRadius(predator, giant.player.stats.visibilityRisk)).toBeGreaterThan(
      computeEffectiveDetectionRadius(predator, stealth.player.stats.visibilityRisk),
    );

    // Strip prey to measure pure metabolic drain over 3 seconds
    stealth.prey = [];
    giant.prey = [];
    stealth.predators = [];
    giant.predators = [];
    const stealthAfter = stepMany(stealth, 90, 1 / 30);
    const giantAfter = stepMany(giant, 90, 1 / 30);
    expect(giantAfter.player.stats.energy).toBeLessThan(stealthAfter.player.stats.energy);
  });

  it('steers toward manual target and clears target upon arrival', () => {
    const genome = createGenesisGenome(createSeededRng(3));
    let state = createBiosphere({ genome, ecosystem: SWAMP_ECOSYSTEM, seed: 3 });
    state.predators = [];
    state.prey = [];
    state.rivals = [];
    state = setBiosphereTarget(state, { x: state.player.x + 120, y: state.player.y });
    const startX = state.player.x;

    state = stepMany(state, 15, 1 / 30);
    expect(state.player.x).toBeGreaterThan(startX + 10);

    state = stepMany(state, 120, 1 / 30);
    expect(state.player.target).toBeNull();
  });

  it('records prey consumption with proboscis nectar bonus and crowns Apex Dominance', () => {
    const eco: EcosystemConfig = {
      terrain: 'murky-swamp',
      climate: 'oxygen-surge',
      threat: 'apex-stalkers',
    };
    const stealth = makeStealthGenome();
    const state = createBiosphere({ genome: stealth, ecosystem: eco, seed: 12 });
    state.player.stats.energy = 60;
    state.predators = [];
    state.rivals = [];
    state.prey = [
      {
        id: 999,
        archetype: 'nectar-mite',
        x: state.player.x,
        y: state.player.y,
        vx: 0,
        vy: 0,
        radius: 7,
        energyValue: 20,
        speed: 40,
        fleeRadius: 60,
        hue: 48,
        phase: 0,
      },
    ];

    const fed = stepBiosphere(state, 1 / 30);
    expect(fed.counters.preyEaten).toBe(1);
    expect(fed.player.stats.energy).toBeGreaterThan(80); // proboscis nectar synergy
    expect(fed.events.some((e) => e.kind === 'ate-prey')).toBe(true);

    // Force apex-eligible fitness (>= 90) and verify crowning after survival threshold
    const apexState = createBiosphere({ genome: stealth, ecosystem: eco, seed: 12 });
    apexState.player.stats.fitness = Math.max(APEX_FITNESS_THRESHOLD, calculateFitness(stealth, eco).score);
    apexState.predators = [];
    apexState.rivals = [];
    apexState.prey = Array.from({ length: 12 }, (_, idx) => ({
      id: 2000 + idx,
      archetype: 'nectar-mite' as const,
      x: apexState.player.x + (idx % 4) * 18,
      y: apexState.player.y + Math.floor(idx / 4) * 18,
      vx: 0,
      vy: 0,
      radius: 7,
      energyValue: 28,
      speed: 20,
      fleeRadius: 40,
      hue: 48,
      phase: 0,
    }));

    const afterApex = stepMany(apexState, Math.ceil((APEX_SURVIVAL_SECONDS + 1) / 0.05), 0.05);
    expect(afterApex.counters.apexCrowned).toBe(true);
    expect(afterApex.status).toBe('apex');
    expect(afterApex.events.some((e) => e.kind === 'apex-crowned')).toBe(true);
  });

  it('produces rich ExtinctionDebrief on starvation and predation deaths', () => {
    const genome = makeGlowingGiantGenome();
    const starveStart = createBiosphere({ genome, ecosystem: SWAMP_ECOSYSTEM, seed: 88 });
    starveStart.prey = [];
    starveStart.predators = [];
    starveStart.rivals = [];
    starveStart.player.stats.energy = 0;
    starveStart.player.stats.health = 2;

    const starved = stepMany(starveStart, 20, 0.05);
    expect(starved.status).toBe('extinct');
    expect(starved.player.stats.alive).toBe(false);
    expect(starved.debrief).not.toBeNull();
    expect(starved.debrief?.cause).toBe('starvation');
    expect(starved.debrief?.headline).toBe('Metabolic Exhaustion');
    expect(starved.debrief?.adaptiveTip.length).toBeGreaterThan(20);
    expect(starved.events.some((e) => e.kind === 'extinct')).toBe(true);

    // Real unadapted genome (no serrations, no grooming claws) loses to Parasite Swarm
    const parasiteStart = createBiosphere({
      genome: makeStealthGenome(),
      ecosystem: { ...SWAMP_ECOSYSTEM, threat: 'parasite-swarms' },
      seed: 91,
    });
    parasiteStart.rivals = [];
    parasiteStart.prey = [];
    parasiteStart.player.stats.health = 1;
    parasiteStart.predators[0]!.x = parasiteStart.player.x;
    parasiteStart.predators[0]!.y = parasiteStart.player.y;

    const parasitized = stepBiosphere(parasiteStart, 0.04);
    expect(parasitized.status).toBe('extinct');
    expect(parasitized.debrief?.cause).toBe('parasites');
    expect(parasitized.debrief?.headline).toBe('Overwhelmed by Parasite Swarms');

    // Adapted specimen with serrations + claws repels Parasite Swarm
    const adaptedParasite = createBiosphere({
      genome: makeGlowingGiantGenome(),
      ecosystem: { ...SWAMP_ECOSYSTEM, threat: 'parasite-swarms' },
      seed: 92,
    });
    adaptedParasite.rivals = [];
    adaptedParasite.prey = [];
    adaptedParasite.predators[0]!.x = adaptedParasite.player.x;
    adaptedParasite.predators[0]!.y = adaptedParasite.player.y;
    const repelledSwarm = stepBiosphere(adaptedParasite, 0.04);
    expect(repelledSwarm.status).toBe('running');
    expect(repelledSwarm.counters.predatorsRepelled).toBe(1);
  });

  it('attributes fatal recoil/graze damage correctly and blocks eating after starvation', () => {
    // Winning rival clash with fatal recoil -> 'rival-combat', not 'starvation'
    const rivalRecoil = createBiosphere({
      genome: makeGlowingGiantGenome(),
      ecosystem: SWAMP_ECOSYSTEM,
      seed: 201,
    });
    rivalRecoil.prey = [];
    rivalRecoil.predators = [];
    rivalRecoil.player.stats.health = 1;
    rivalRecoil.player.stats.fitness = 95;
    rivalRecoil.rivals = [
      {
        ...rivalRecoil.rivals[0]!,
        x: rivalRecoil.player.x,
        y: rivalRecoil.player.y,
        health: 5,
        fitness: 10,
        bitePower: 0.4,
        armor: 0,
      },
    ];
    const afterRecoil = stepBiosphere(rivalRecoil, 0.04);
    expect(afterRecoil.status).toBe('extinct');
    expect(afterRecoil.debrief?.cause).toBe('rival-combat');

    // Winning predator exchange with fatal graze -> 'predation', not 'starvation'
    const predGraze = createBiosphere({
      genome: makeGlowingGiantGenome(),
      ecosystem: SWAMP_ECOSYSTEM,
      seed: 202,
    });
    predGraze.prey = [];
    predGraze.rivals = [];
    predGraze.player.stats.health = 1;
    predGraze.player.stats.fitness = 95;
    predGraze.predators = [
      {
        ...predGraze.predators[0]!,
        x: predGraze.player.x,
        y: predGraze.player.y,
        hp: 10,
      },
    ];
    const afterGraze = stepBiosphere(predGraze, 0.04);
    expect(afterGraze.status).toBe('extinct');
    expect(afterGraze.debrief?.cause).toBe('predation');

    // Same-tick starvation + overlapping prey must NOT eat prey after dying
    const starveOverlap = createBiosphere({
      genome: makeStealthGenome(),
      ecosystem: SWAMP_ECOSYSTEM,
      seed: 203,
    });
    starveOverlap.predators = [];
    starveOverlap.rivals = [];
    starveOverlap.player.stats.energy = 0;
    starveOverlap.player.stats.health = 0.01;
    starveOverlap.prey = [
      {
        id: 777,
        archetype: 'nectar-mite',
        x: starveOverlap.player.x,
        y: starveOverlap.player.y,
        vx: 0,
        vy: 0,
        radius: 7,
        energyValue: 20,
        speed: 0,
        fleeRadius: 0,
        hue: 48,
        phase: 0,
      },
    ];
    const afterStarveOverlap = stepBiosphere(starveOverlap, 0.05);
    expect(afterStarveOverlap.status).toBe('extinct');
    expect(afterStarveOverlap.debrief?.cause).toBe('starvation');
    expect(afterStarveOverlap.counters.preyEaten).toBe(0);
    expect(afterStarveOverlap.debrief?.finalEnergy).toBe(0);
  });

  it('guards NaN/Infinity bounds and dt, transitions predator states, despawns starved rivals, and freezes world on extinction', () => {
    const genome = makeStealthGenome();
    const safeBounds = createBiosphere({
      genome,
      ecosystem: SWAMP_ECOSYSTEM,
      seed: 301,
      bounds: { width: Number.NaN, height: Number.POSITIVE_INFINITY },
    });
    expect(safeBounds.bounds.width).toBe(1200);
    expect(safeBounds.bounds.height).toBe(700);
    expect(stepBiosphere(safeBounds, Number.POSITIVE_INFINITY)).toBe(safeBounds);

    // Caller mutating passed genome does not corrupt simulation state
    const mutableGenome = makeStealthGenome();
    const clonedCheck = createBiosphere({ genome: mutableGenome, ecosystem: SWAMP_ECOSYSTEM, seed: 302 });
    mutableGenome.segments[0]!.width = 999;
    expect(clonedCheck.player.genome.segments[0]!.width).not.toBe(999);

    // Starved rival loses HP and despawns to free carrying-capacity slot
    const rivalStarve = createBiosphere({ genome, ecosystem: SWAMP_ECOSYSTEM, seed: 303 });
    rivalStarve.prey = [];
    rivalStarve.predators = [];
    rivalStarve.rivals = [
      { ...rivalStarve.rivals[0]!, energy: 0, health: 0.1 },
    ];
    const afterRivalStarve = stepBiosphere(rivalStarve, 0.05);
    expect(afterRivalStarve.rivals).toHaveLength(0);

    // Predator patrol -> chase -> recover -> patrol transitions
    const predState = createBiosphere({ genome, ecosystem: SWAMP_ECOSYSTEM, seed: 304 });
    predState.prey = [];
    predState.rivals = [];
    predState.predators = [
      {
        ...predState.predators[0]!,
        x: predState.player.x + 120,
        y: predState.player.y,
        state: 'patrol',
        stateTimer: 1,
      },
    ];
    const chasing = stepBiosphere(predState, 0.04);
    expect(chasing.predators[0]?.state).toBe('chase');

    // Post-extinction freeze: entities/counters frozen while particles keep drifting
    const dead = createBiosphere({ genome, ecosystem: SWAMP_ECOSYSTEM, seed: 305 });
    dead.prey = [];
    dead.predators = [];
    dead.rivals = [];
    dead.player.stats.energy = 0;
    dead.player.stats.health = 0.01;
    const extinct = stepBiosphere(dead, 0.05);
    expect(extinct.status).toBe('extinct');
    const particleXBefore = extinct.particles[0]!.x;
    const postExtinct = stepBiosphere(extinct, 0.05);
    expect(postExtinct.player.x).toBe(extinct.player.x);
    expect(postExtinct.counters).toEqual(extinct.counters);
    expect(postExtinct.particles[0]!.x).not.toBe(particleXBefore);
  });

  it('pauses Apex timer below minimum energy and fires apex-crowned only once', () => {
    const eco: EcosystemConfig = {
      terrain: 'murky-swamp',
      climate: 'oxygen-surge',
      threat: 'apex-stalkers',
    };
    const lowEnergyApex = createBiosphere({ genome: makeStealthGenome(), ecosystem: eco, seed: 401 });
    lowEnergyApex.predators = [];
    lowEnergyApex.rivals = [];
    lowEnergyApex.prey = [];
    lowEnergyApex.player.stats.fitness = APEX_FITNESS_THRESHOLD;
    lowEnergyApex.player.stats.energy = 20;

    const paused = stepMany(lowEnergyApex, 40, 0.05);
    expect(paused.counters.apexTimerSeconds).toBe(0);
    expect(paused.counters.apexCrowned).toBe(false);

    const readyApex = createBiosphere({ genome: makeStealthGenome(), ecosystem: eco, seed: 402 });
    readyApex.predators = [];
    readyApex.rivals = [];
    readyApex.prey = Array.from({ length: 16 }, (_, idx) => ({
      id: 4000 + idx,
      archetype: 'nectar-mite' as const,
      x: readyApex.player.x + (idx % 4) * 14,
      y: readyApex.player.y + Math.floor(idx / 4) * 14,
      vx: 0,
      vy: 0,
      radius: 7,
      energyValue: 30,
      speed: 0,
      fleeRadius: 0,
      hue: 48,
      phase: 0,
    }));
    readyApex.player.stats.fitness = APEX_FITNESS_THRESHOLD;
    const crowned = stepMany(readyApex, Math.ceil((APEX_SURVIVAL_SECONDS + 4) / 0.05), 0.05);
    expect(crowned.events.filter((e) => e.kind === 'apex-crowned')).toHaveLength(1);
  });

  it('resolves rival clashes and predator combat cleanly', () => {
    const rivalState = createBiosphere({
      genome: makeGlowingGiantGenome(),
      ecosystem: SWAMP_ECOSYSTEM,
      seed: 77,
    });
    rivalState.prey = [];
    rivalState.predators = [];
    rivalState.rivals = [
      {
        ...rivalState.rivals[0]!,
        x: rivalState.player.x,
        y: rivalState.player.y,
        health: 5,
        fitness: 15,
        bitePower: 0.4,
        armor: 0,
      },
    ];
    rivalState.player.stats.fitness = 85;
    rivalState.player.combatCooldown = 0;

    const afterRival = stepBiosphere(rivalState, 0.04);
    expect(afterRival.counters.rivalsDefeated).toBe(1);
    expect(afterRival.events.some((e) => e.kind === 'rival-defeated')).toBe(true);

    // Separate predator slay scenario without mutating prior snapshot
    const predState = createBiosphere({
      genome: makeGlowingGiantGenome(),
      ecosystem: SWAMP_ECOSYSTEM,
      seed: 78,
    });
    predState.prey = [];
    predState.rivals = [];
    predState.predators = [
      {
        ...predState.predators[0]!,
        x: predState.player.x,
        y: predState.player.y,
        hp: 10,
      },
    ];
    predState.player.stats.fitness = 85;
    predState.player.combatCooldown = 0;

    const afterPred = stepBiosphere(predState, 0.04);
    expect(afterPred.counters.predatorsRepelled).toBe(1);
    expect(afterPred.events.some((e) => e.kind === 'predator-slain')).toBe(true);
  });
});
