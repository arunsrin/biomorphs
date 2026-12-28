// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  CODEX_CATEGORIES,
  CODEX_ENTRIES,
  createGenesisGenome,
  createSeededRng,
  detectCodexUnlocksForSpecimen,
  detectConvergentEvolution,
  FIELD_NOTES,
  fieldNoteIdToCodexId,
  getCodexEntry,
  isCodexEntryId,
  TOTAL_CODEX_ENTRIES,
  type EcosystemConfig,
} from './index';

describe('Species Codex domain catalog & detectors (Slice 3.2)', () => {
  const swamp: EcosystemConfig = {
    terrain: 'murky-swamp',
    climate: 'oxygen-surge',
    threat: 'apex-stalkers',
  };

  it('defines unique entries across all 5 categories and maps every Field Note', () => {
    expect(CODEX_ENTRIES.length).toBe(TOTAL_CODEX_ENTRIES);
    const ids = new Set<string>();
    const countsByCat = new Map<string, number>();

    for (const entry of CODEX_ENTRIES) {
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);
      expect(isCodexEntryId(entry.id)).toBe(true);
      expect(getCodexEntry(entry.id)).toEqual(entry);
      countsByCat.set(entry.category, (countsByCat.get(entry.category) ?? 0) + 1);
    }

    for (const cat of CODEX_CATEGORIES) {
      expect(countsByCat.get(cat.id) ?? 0).toBeGreaterThan(0);
    }

    for (const note of FIELD_NOTES) {
      const codexId = fieldNoteIdToCodexId(note.id);
      expect(isCodexEntryId(codexId)).toBe(true);
    }

    expect(isCodexEntryId('concept:convergent-evolution')).toBe(true);
    expect(isCodexEntryId('concept:developmental-constraints')).toBe(true);
    expect(isCodexEntryId('unknown:entry')).toBe(false);
  });

  it('detects mouthparts, appendages, serrations, eye clusters, hazards, and developmental constraints', () => {
    const base = createGenesisGenome(createSeededRng(10));
    const specimen = {
      ...base,
      headApparatus: 'serrated-jaws' as const,
      limbPairs: [
        { length1: 20, length2: 20, angle1: 0, angle2: 0, thickness: 4, tipType: 'wing' as const },
        { length1: 20, length2: 20, angle1: 0, angle2: 0, thickness: 4, tipType: 'glow-orb' as const },
      ],
      serrations: true,
      eyeCount: 6 as const,
      allometricGradient: 0.3,
    };

    const unlocks = new Set(detectCodexUnlocksForSpecimen(specimen, swamp));
    expect(unlocks.has('mouthpart:serrated-jaws')).toBe(true);
    expect(unlocks.has('limb:wing')).toBe(true);
    expect(unlocks.has('limb:glow-orb')).toBe(true);
    expect(unlocks.has('trait:serrations')).toBe(true);
    expect(unlocks.has('eyes:6')).toBe(true);
    expect(unlocks.has('hazard:oxygen-surge')).toBe(true);
    expect(unlocks.has('hazard:apex-stalkers')).toBe(true);
    expect(unlocks.has('concept:developmental-constraints')).toBe(true);
  });

  it('detects convergent evolution only when two distinct runs reach 75+ fitness in the same biome', () => {
    const otherBiome: EcosystemConfig = {
      terrain: 'cloud-canopy',
      climate: 'oxygen-surge',
      threat: 'airborne-hunters',
    };

    // Same run repeated -> false
    expect(
      detectConvergentEvolution([
        { runId: 'run-1', biome: swamp, fitness: 80 },
        { runId: 'run-1', biome: swamp, fitness: 92 },
      ]),
    ).toBe(false);

    // Different biomes -> false
    expect(
      detectConvergentEvolution([
        { runId: 'run-1', biome: swamp, fitness: 82 },
        { runId: 'run-2', biome: otherBiome, fitness: 85 },
      ]),
    ).toBe(false);

    // One run below threshold -> false
    expect(
      detectConvergentEvolution([
        { runId: 'run-1', biome: swamp, fitness: 82 },
        { runId: 'run-2', biome: swamp, fitness: 70 },
      ]),
    ).toBe(false);

    // Two distinct runs >= 75 in same biome -> true
    expect(
      detectConvergentEvolution([
        { runId: 'run-1', biome: swamp, fitness: 75 },
        { runId: 'run-2', biome: swamp, fitness: 88 },
      ]),
    ).toBe(true);
  });
});
