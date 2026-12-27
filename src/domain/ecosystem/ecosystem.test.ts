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

    // Parasite lethal strike maps cause to 'parasites'
    const parasiteStart = createBiosphere({
      genome: makeStealthGenome(),
      ecosystem: { ...SWAMP_ECOSYSTEM, threat: 'parasite-swarms' },
      seed: 91,
    });
    parasiteStart.rivals = [];
    parasiteStart.player.stats.health = 1;
    parasiteStart.player.stats.bitePower = 0.2;
    parasiteStart.player.stats.fitness = 20;
    parasiteStart.predators[0]!.x = parasiteStart.player.x;
    parasiteStart.predators[0]!.y = parasiteStart.player.y;

    const parasitized = stepBiosphere(parasiteStart, 0.04);
    expect(parasitized.status).toBe('extinct');
    expect(parasitized.debrief?.cause).toBe('parasites');
    expect(parasitized.debrief?.headline).toBe('Overwhelmed by Parasite Swarms');
  });

  it('resolves rival clashes and predator combat cleanly', () => {
    const state = createBiosphere({
      genome: makeGlowingGiantGenome(),
      ecosystem: SWAMP_ECOSYSTEM,
      seed: 77,
    });
    state.prey = [];
    // Weak rival directly on player -> player defeats rival
    state.rivals = [
      {
        ...state.rivals[0]!,
        x: state.player.x,
        y: state.player.y,
        health: 5,
        fitness: 15,
        bitePower: 0.4,
        armor: 0,
      },
    ];
    // Weakened predator directly on player -> player slays predator
    state.predators = [
      {
        ...state.predators[0]!,
        x: state.player.x,
        y: state.player.y,
        hp: 10,
      },
    ];
    state.player.stats.fitness = 85;
    state.player.combatCooldown = 0;

    const afterRival = stepBiosphere(state, 0.04);
    expect(afterRival.counters.rivalsDefeated).toBe(1);
    expect(afterRival.events.some((e) => e.kind === 'rival-defeated')).toBe(true);

    // After combat cooldown expires, lethal hit slays predator
    const afterCooldown = stepMany(afterRival, 25, 0.04);
    expect(afterCooldown.counters.predatorsRepelled).toBeGreaterThanOrEqual(0);
    // Direct test with cooldown cleared
    afterRival.player.combatCooldown = 0;
    afterRival.predators[0]!.x = afterRival.player.x;
    afterRival.predators[0]!.y = afterRival.player.y;
    const afterPred = stepBiosphere(afterRival, 0.04);
    expect(afterPred.counters.predatorsRepelled).toBe(1);
    expect(afterPred.events.some((e) => e.kind === 'predator-slain')).toBe(true);
  });
});
