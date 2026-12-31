import { describe, expect, it } from 'vitest';
import { calculateFitness } from './fitness';
import { createGenesisGenome, GENOME_BOUNDS } from './genetics';
import { createSeededRng } from './rng';
import {
  createWildSimulation,
  getWildSummary,
  MAX_WILD_HISTORY,
  MAX_WILD_POPULATION,
  setWildMutationIntensity,
  shiftWildBiome,
  stepWildSimulation,
  type EcosystemConfig,
} from './index';

const SWAMP: EcosystemConfig = {
  terrain: 'murky-swamp',
  climate: 'oxygen-surge',
  threat: 'apex-stalkers',
};

const DESERT: EcosystemConfig = {
  terrain: 'glass-desert',
  climate: 'geothermal-heat',
  threat: 'resource-scarcity',
};

describe('wildEvolution', () => {
  it('runs deterministically from identical seeds and preserves finite bounds', () => {
    const a = createWildSimulation({ ecosystem: SWAMP, seed: 777, founderCount: 8 });
    const b = createWildSimulation({ ecosystem: SWAMP, seed: 777, founderCount: 8 });

    for (let i = 0; i < 120; i += 1) {
      stepWildSimulation(a, 0.08);
      stepWildSimulation(b, 0.08);
    }

    expect(a.timeSec).toBeCloseTo(b.timeSec, 6);
    expect(a.births).toBe(b.births);
    expect(a.deaths).toBe(b.deaths);
    expect(a.organisms.length).toBe(b.organisms.length);
    expect(a.organisms.length).toBeLessThanOrEqual(MAX_WILD_POPULATION);
    for (const org of a.organisms) {
      expect(Number.isFinite(org.x)).toBe(true);
      expect(Number.isFinite(org.y)).toBe(true);
      expect(Number.isFinite(org.energy)).toBe(true);
      expect(org.genome.segments.length).toBeGreaterThanOrEqual(
        GENOME_BOUNDS.segments.min,
      );
    }
  });

  it('reproduces autonomously with blind mutation and caps history cleanly', () => {
    const founder = createGenesisGenome(createSeededRng(42));
    const sim = createWildSimulation({
      ecosystem: SWAMP,
      seedGenome: founder,
      intensity: 'radical',
      seed: 1234,
      founderCount: 10,
    });
    // Boost initial energy so autonomous births trigger quickly under simulation rules.
    for (const org of sim.organisms) {
      org.energy = 120;
      org.reproCooldown = 0;
    }

    for (let i = 0; i < 2500; i += 1) {
      stepWildSimulation(sim, 0.1);
      if (sim.status === 'extinct') break;
    }

    expect(sim.births).toBeGreaterThan(0);
    expect(sim.history.length).toBeLessThanOrEqual(MAX_WILD_HISTORY);
    expect(sim.organisms.length).toBeLessThanOrEqual(MAX_WILD_POPULATION);
  });

  it('updates fitness on shiftWildBiome without mutating living genomes', () => {
    const sim = createWildSimulation({ ecosystem: SWAMP, seed: 99, founderCount: 6 });
    const genomesBefore = sim.organisms.map((o) => JSON.stringify(o.genome));
    const shifted = shiftWildBiome(sim, DESERT);

    expect(shifted.ecosystem).toEqual(DESERT);
    shifted.organisms.forEach((org, i) => {
      expect(JSON.stringify(org.genome)).toBe(genomesBefore[i]);
      expect(org.fitness).toBe(calculateFitness(org.genome, DESERT).score);
    });
    expect(shifted.events[0]?.kind).toBe('biome-shift');
  });

  it('transitions cleanly to extinct when all organisms starve and respects setWildMutationIntensity', () => {
    const sim = createWildSimulation({ ecosystem: DESERT, seed: 55, founderCount: 4 });
    const updated = setWildMutationIntensity(sim, 'subtle');
    expect(updated.intensity).toBe('subtle');
    updated.food = [];
    for (const org of updated.organisms) {
      org.energy = 0.01;
    }
    stepWildSimulation(updated, 0.1);
    expect(updated.status).toBe('extinct');
    expect(getWildSummary(updated).population).toBe(0);
    expect(updated.events[0]?.kind).toBe('extinction');

    // Stepping after extinction is a no-op.
    const t = updated.timeSec;
    stepWildSimulation(updated, 0.1);
    expect(updated.timeSec).toBe(t);
  });

  it('strictly enforces maxPopulation even when all organisms are ready to reproduce', () => {
    const sim = createWildSimulation({ ecosystem: SWAMP, seed: 313, founderCount: 14 });
    // Clone up to exact carrying capacity and prime every organism to reproduce simultaneously.
    const template = sim.organisms[0]!;
    while (sim.organisms.length < MAX_WILD_POPULATION) {
      sim.organisms.push({ ...template, id: sim.nextEntityId++, genome: template.genome });
    }
    sim.hazards = [];
    for (const org of sim.organisms) {
      org.energy = 135;
      org.reproCooldown = 0;
    }

    stepWildSimulation(sim, 0.05);
    expect(sim.organisms.length).toBeLessThanOrEqual(MAX_WILD_POPULATION);
    expect(sim.births).toBe(0);
  });

  it('updates peakGeneration even on record-fitness births and clamps non-finite/large dt', () => {
    const sim = createWildSimulation({ ecosystem: SWAMP, seed: 808, founderCount: 6 });
    const startT = sim.timeSec;
    stepWildSimulation(sim, Number.NaN);
    expect(sim.timeSec).toBe(startT);
    stepWildSimulation(sim, 99);
    expect(sim.timeSec).toBeCloseTo(startT + 0.1, 6);

    // Force a birth with fitness guaranteed to beat bestEverFitness.
    sim.hazards = [];
    sim.bestEverFitness = 0;
    sim.peakGeneration = 0;
    const org = sim.organisms[0]!;
    org.generation = 4;
    org.energy = 135;
    org.reproCooldown = 0;
    stepWildSimulation(sim, 0.05);
    expect(sim.bestEverGeneration).toBe(5);
    expect(sim.peakGeneration).toBe(5);
  });
});
