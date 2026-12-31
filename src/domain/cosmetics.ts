/**
 * Pure-TS cosmetic render layer definitions and ethical EntitlementRepository seam.
 * INVARIANT: CosmeticStyleConfig is strictly visual and NEVER enters BiomorphGenome,
 * mutation, fitness scoring, or biosphere survival math.
 */

export type CosmeticStyleId = 'none' | 'iridescent' | 'crystalline' | 'aurora-trail';

export type StudioBackdropId = 'studio' | 'obsidian-grid' | 'parchment-atlas' | 'nebula-glass';

export type CosmeticTier = 'free' | 'supporter';

export const SUPPORTER_COSMETICS_ENTITLEMENT = 'supporter_cosmetics_pack';

export interface CosmeticStyleMeta {
  readonly id: CosmeticStyleId;
  readonly label: string;
  readonly description: string;
  readonly tier: CosmeticTier;
  readonly entitlementKey: string | null;
}

export interface StudioBackdropMeta {
  readonly id: StudioBackdropId;
  readonly label: string;
  readonly description: string;
  readonly tier: CosmeticTier;
  readonly entitlementKey: string | null;
}

export interface CosmeticStyleConfig {
  style: CosmeticStyleId;
  backdrop: StudioBackdropId;
}

export const DEFAULT_COSMETIC_CONFIG: Readonly<CosmeticStyleConfig> = {
  style: 'none',
  backdrop: 'studio',
};

export const COSMETIC_STYLES: readonly CosmeticStyleMeta[] = [
  {
    id: 'none',
    label: 'Natural',
    description: 'Authentic procedural chitin, markings, and bioluminescence.',
    tier: 'free',
    entitlementKey: null,
  },
  {
    id: 'iridescent',
    label: 'Iridescent',
    description: 'Animated pearlescent sheen sweeping across body segments.',
    tier: 'supporter',
    entitlementKey: SUPPORTER_COSMETICS_ENTITLEMENT,
  },
  {
    id: 'crystalline',
    label: 'Crystalline',
    description: 'Prismatic geometric crystal facets and diamond glints along the carapace.',
    tier: 'supporter',
    entitlementKey: SUPPORTER_COSMETICS_ENTITLEMENT,
  },
  {
    id: 'aurora-trail',
    label: 'Aurora Trail',
    description: 'Soft bioluminescent ribbon wake drifting behind the specimen.',
    tier: 'supporter',
    entitlementKey: SUPPORTER_COSMETICS_ENTITLEMENT,
  },
];

export const STUDIO_BACKDROPS: readonly StudioBackdropMeta[] = [
  {
    id: 'studio',
    label: 'Deep Studio',
    description: 'Classic dark watchmaker backdrop tuned to specimen glow hue.',
    tier: 'free',
    entitlementKey: null,
  },
  {
    id: 'obsidian-grid',
    label: 'Obsidian Grid',
    description: 'Dark scientific blueprint plate with subtle coordinate rulings.',
    tier: 'supporter',
    entitlementKey: SUPPORTER_COSMETICS_ENTITLEMENT,
  },
  {
    id: 'parchment-atlas',
    label: 'Parchment Atlas',
    description: 'Warm archival naturalist plate with corner framing ticks.',
    tier: 'supporter',
    entitlementKey: SUPPORTER_COSMETICS_ENTITLEMENT,
  },
  {
    id: 'nebula-glass',
    label: 'Nebula Glass',
    description: 'Deep twilight vignette with soft chromatic bokeh pools.',
    tier: 'supporter',
    entitlementKey: SUPPORTER_COSMETICS_ENTITLEMENT,
  },
];

export interface EntitlementRepository {
  getUnlockedKeys(): ReadonlySet<string>;
  hasEntitlement(key: string): boolean;
}

/**
 * Default zero-cost EntitlementRepository: grants free items only.
 * Core gameplay and learning remain 100% free and ad-free.
 */
export function createFreeDefaultEntitlementRepository(): EntitlementRepository {
  const empty = new Set<string>();
  return {
    getUnlockedKeys: () => empty,
    hasEntitlement: () => false,
  };
}

/**
 * In-memory EntitlementRepository for tests and future one-time supporter unlocks.
 */
export function createInMemoryEntitlementRepository(
  unlockedKeys: Iterable<string>,
): EntitlementRepository {
  const set = new Set<string>(unlockedKeys);
  return {
    getUnlockedKeys: () => set,
    hasEntitlement: (key: string) => set.has(key),
  };
}

export function getCosmeticStyleMeta(id: CosmeticStyleId): CosmeticStyleMeta {
  return COSMETIC_STYLES.find((s) => s.id === id) ?? COSMETIC_STYLES[0]!;
}

export function getStudioBackdropMeta(id: StudioBackdropId): StudioBackdropMeta {
  return STUDIO_BACKDROPS.find((b) => b.id === id) ?? STUDIO_BACKDROPS[0]!;
}

export function isCosmeticStyleId(value: unknown): value is CosmeticStyleId {
  return typeof value === 'string' && COSMETIC_STYLES.some((s) => s.id === value);
}

export function isStudioBackdropId(value: unknown): value is StudioBackdropId {
  return typeof value === 'string' && STUDIO_BACKDROPS.some((b) => b.id === value);
}

export function isCosmeticItemUnlocked(
  item: { tier: CosmeticTier; entitlementKey: string | null },
  entitlements: EntitlementRepository,
): boolean {
  if (item.tier === 'free' || item.entitlementKey === null) return true;
  return entitlements.hasEntitlement(item.entitlementKey);
}

/**
 * Clamps any requested CosmeticStyleConfig against active entitlements so locked
 * cosmetics never persist onto live views without unlocking.
 */
export function resolveCosmeticConfig(
  requested: Partial<CosmeticStyleConfig> | null | undefined,
  entitlements: EntitlementRepository,
): CosmeticStyleConfig {
  const styleId = isCosmeticStyleId(requested?.style)
    ? requested.style
    : DEFAULT_COSMETIC_CONFIG.style;
  const backdropId = isStudioBackdropId(requested?.backdrop)
    ? requested.backdrop
    : DEFAULT_COSMETIC_CONFIG.backdrop;

  const styleMeta = getCosmeticStyleMeta(styleId);
  const backdropMeta = getStudioBackdropMeta(backdropId);

  return {
    style: isCosmeticItemUnlocked(styleMeta, entitlements)
      ? styleMeta.id
      : DEFAULT_COSMETIC_CONFIG.style,
    backdrop: isCosmeticItemUnlocked(backdropMeta, entitlements)
      ? backdropMeta.id
      : DEFAULT_COSMETIC_CONFIG.backdrop,
  };
}
