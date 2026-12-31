import { describe, expect, it } from 'vitest';
import { calculateFitness } from './fitness';
import { createGenesisGenome } from './genetics';
import { createSeededRng } from './rng';
import {
  COSMETIC_STYLES,
  createFreeDefaultEntitlementRepository,
  createInMemoryEntitlementRepository,
  DEFAULT_COSMETIC_CONFIG,
  getCosmeticStyleMeta,
  getStudioBackdropMeta,
  isCosmeticItemUnlocked,
  resolveCosmeticConfig,
  STUDIO_BACKDROPS,
  SUPPORTER_COSMETICS_ENTITLEMENT,
} from './cosmetics';

describe('cosmetics & EntitlementRepository', () => {
  it('defaults free repository to unlock only free styles and backdrops', () => {
    const repo = createFreeDefaultEntitlementRepository();
    expect(repo.getUnlockedKeys().size).toBe(0);
    expect(isCosmeticItemUnlocked(getCosmeticStyleMeta('none'), repo)).toBe(true);
    expect(isCosmeticItemUnlocked(getStudioBackdropMeta('studio'), repo)).toBe(true);
    expect(isCosmeticItemUnlocked(getCosmeticStyleMeta('iridescent'), repo)).toBe(false);
    expect(isCosmeticItemUnlocked(getStudioBackdropMeta('parchment-atlas'), repo)).toBe(false);

    expect(
      resolveCosmeticConfig({ style: 'crystalline', backdrop: 'obsidian-grid' }, repo),
    ).toEqual(DEFAULT_COSMETIC_CONFIG);
  });

  it('unlocks supporter cosmetics when EntitlementRepository grants supporter key', () => {
    const repo = createInMemoryEntitlementRepository([SUPPORTER_COSMETICS_ENTITLEMENT]);
    expect(
      resolveCosmeticConfig({ style: 'aurora-trail', backdrop: 'nebula-glass' }, repo),
    ).toEqual({
      style: 'aurora-trail',
      backdrop: 'nebula-glass',
    });

    // Invalid IDs still fall back safely
    expect(
      resolveCosmeticConfig(
        { style: 'unknown' as never, backdrop: 'invalid' as never },
        repo,
      ),
    ).toEqual(DEFAULT_COSMETIC_CONFIG);
  });

  it('keeps fitness scoring completely unaffected by cosmetic style choices', () => {
    const genome = createGenesisGenome(createSeededRng(42));
    const biome = {
      terrain: 'murky-swamp' as const,
      climate: 'oxygen-surge' as const,
      threat: 'apex-stalkers' as const,
    };
    const baseline = calculateFitness(genome, biome);
    expect('cosmeticStyle' in genome).toBe(false);
    expect('studioBackdrop' in genome).toBe(false);
    expect(COSMETIC_STYLES.length).toBeGreaterThanOrEqual(4);
    expect(STUDIO_BACKDROPS.length).toBeGreaterThanOrEqual(4);
    expect(calculateFitness(genome, biome)).toEqual(baseline);
  });
});
