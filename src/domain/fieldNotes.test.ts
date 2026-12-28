// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildTraitInspectionReport,
  calculateFitness,
  createGenesisGenome,
  createSeededRng,
  diffGenomes,
  FIELD_NOTES,
  getFieldNote,
  isFieldNoteId,
  selectBiomeShiftFieldNote,
  selectBreedingFieldNote,
  TOTAL_FIELD_NOTES,
  type EcosystemConfig,
  type FieldNoteId,
} from './index';

describe('Field Notes domain catalog & Trait Why report (Slice 3.1)', () => {
  const swamp: EcosystemConfig = {
    terrain: 'murky-swamp',
    climate: 'oxygen-surge',
    threat: 'apex-stalkers',
  };

  it('defines concise 1-2 sentence Field Notes with unique IDs and safe lookup guards', () => {
    expect(FIELD_NOTES.length).toBe(TOTAL_FIELD_NOTES);
    const ids = new Set<string>();
    for (const note of FIELD_NOTES) {
      expect(ids.has(note.id)).toBe(false);
      ids.add(note.id);
      expect(isFieldNoteId(note.id)).toBe(true);
      expect(getFieldNote(note.id)).toEqual(note);
      // Keep notes concise (1-2 sentences, never textbook walls)
      const sentenceCount = note.summary.split(/[.!?]+/).filter((s) => s.trim().length > 0).length;
      expect(sentenceCount).toBeGreaterThanOrEqual(1);
      expect(sentenceCount).toBeLessThanOrEqual(2);
    }
    expect(isFieldNoteId('non-existent')).toBe(false);
    expect(isFieldNoteId(42)).toBe(false);
  });

  it('prioritizes unseen evolutionary Field Notes cleanly without repeats', () => {
    const parent = createGenesisGenome(createSeededRng(10));
    const child = {
      ...parent,
      primaryHue: (parent.primaryHue + 90) % 360,
      allometricGradient: 0.28,
    };
    const fitness = calculateFitness(child, swamp);
    const diff = diffGenomes(parent, child);
    const seen = new Set<FieldNoteId>();

    // Apex candidate wins top priority
    const apexNote = selectBreedingFieldNote({
      generation: 5,
      startFitness: 60,
      chosenFitness: 94,
      prevParentFitness: 88,
      parent,
      child,
      chosenRoll: { die: 6, outcome: 'critical-leap' },
      diff,
      fitness,
      alreadySeenIds: seen,
    });
    expect(apexNote).toBe('apex-adaptation');
    seen.add(apexNote!);

    // Cumulative selection triggers next
    const cumNote = selectBreedingFieldNote({
      generation: 5,
      startFitness: 60,
      chosenFitness: 94,
      prevParentFitness: 88,
      parent,
      child,
      chosenRoll: { die: 6, outcome: 'critical-leap' },
      diff,
      fitness,
      alreadySeenIds: seen,
    });
    expect(cumNote).toBe('cumulative-selection');
    seen.add(cumNote!);

    // Macromutation triggers on Nat 6
    const macroNote = selectBreedingFieldNote({
      generation: 5,
      startFitness: 60,
      chosenFitness: 94,
      prevParentFitness: 88,
      parent,
      child,
      chosenRoll: { die: 6, outcome: 'critical-leap' },
      diff,
      fitness,
      alreadySeenIds: seen,
    });
    expect(macroNote).toBe('macromutation');
    seen.add(macroNote!);

    // Copy error triggers on Nat 1
    const copyNote = selectBreedingFieldNote({
      generation: 2,
      startFitness: 60,
      chosenFitness: 55,
      prevParentFitness: 60,
      parent,
      child,
      chosenRoll: { die: 1, outcome: 'critical-miss' },
      diff,
      fitness,
      alreadySeenIds: seen,
    });
    expect(copyNote).toBe('copy-error');
    seen.add(copyNote!);

    // Pleiotropy & allometry triggers when gradient shifts strongly or exceeds 0.22
    const pleioNote = selectBreedingFieldNote({
      generation: 2,
      startFitness: 60,
      chosenFitness: 62,
      prevParentFitness: 60,
      parent,
      child,
      chosenRoll: { die: 3, outcome: 'normal' },
      diff,
      fitness,
      alreadySeenIds: seen,
    });
    expect(pleioNote).toBe('pleiotropy-allometry');
    seen.add(pleioNote!);

    // Genetic drift triggers on neutral changes
    const driftNote = selectBreedingFieldNote({
      generation: 2,
      startFitness: 60,
      chosenFitness: 62,
      prevParentFitness: 60,
      parent,
      child,
      chosenRoll: { die: 3, outcome: 'normal' },
      diff,
      fitness,
      alreadySeenIds: seen,
    });
    expect(driftNote).toBe('genetic-drift');
    seen.add(driftNote!);

    // Biome shift triggers selection-pressure on sharp drop (>= 8)
    expect(selectBiomeShiftFieldNote(78, 74, new Set())).toBeNull();
    expect(selectBiomeShiftFieldNote(78, 65, new Set())).toBe('selection-pressure');
    expect(selectBiomeShiftFieldNote(78, 65, new Set(['selection-pressure']))).toBeNull();
  });

  it('builds a structured Trait Why inspection report with exact unsliced factor math', () => {
    const denseBiome: EcosystemConfig = {
      terrain: 'basalt-crags',
      climate: 'sub-zero-frost',
      threat: 'extreme-gravity',
    };
    const genome = {
      ...createGenesisGenome(createSeededRng(21)),
      segments: Array.from({ length: 5 }, () => ({ width: 32, height: 24, yOffset: 0 })),
      limbPairs: Array.from({ length: 4 }, () => ({
        length1: 22,
        length2: 20,
        angle1: 0.2,
        angle2: 0.4,
        thickness: 4,
        tipType: 'wing' as const,
      })),
      serrations: true,
      headApparatus: 'mandibles' as const,
      glowIntensity: 0.9,
      asymmetry: 0.65,
      allometricGradient: 0.32,
      eyeCount: 1 as const,
      antennaCount: 1,
    };
    const fitness = calculateFitness(genome, denseBiome);
    expect(fitness.allFactors.length).toBeGreaterThan(fitness.pros.length + fitness.cons.length);

    const report = buildTraitInspectionReport(genome, fitness);
    const totalShownDelta = report.groups
      .flatMap((g) => g.factors)
      .reduce((sum, f) => sum + f.delta, 0);

    expect(report.finalScore).toBe(fitness.score);
    expect(report.rawScore).toBe(fitness.rawScore);
    expect(report.baselineScore + totalShownDelta).toBe(report.rawScore);
    expect(report.anatomy.find((item) => item.id === 'sensory')?.value).toMatch(/^1 eye · 1 /);
    expect(report.anatomy.find((item) => item.id === 'sensory')?.value).toMatch(/antenna$/);
    expect(getFieldNote('copy-error').title).toBe('Replication Error');
  });
});
