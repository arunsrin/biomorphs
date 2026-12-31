import {
  createFreeDefaultEntitlementRepository,
  DEFAULT_COSMETIC_CONFIG,
  resolveCosmeticConfig,
  type CosmeticStyleConfig,
  type EntitlementRepository,
} from '../domain';

const STORAGE_KEY = 'biomorphs.cosmetics.v1';

let memoryConfig: CosmeticStyleConfig | null = null;

export function loadCosmeticConfig(
  entitlements: EntitlementRepository = createFreeDefaultEntitlementRepository(),
): CosmeticStyleConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CosmeticStyleConfig>;
        return resolveCosmeticConfig(parsed, entitlements);
      }
    }
  } catch {
    // Ignore storage/parse errors
  }
  return resolveCosmeticConfig(memoryConfig ?? DEFAULT_COSMETIC_CONFIG, entitlements);
}

export function saveCosmeticConfig(
  config: CosmeticStyleConfig,
  entitlements: EntitlementRepository = createFreeDefaultEntitlementRepository(),
): CosmeticStyleConfig {
  const resolved = resolveCosmeticConfig(config, entitlements);
  memoryConfig = resolved;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(resolved));
    }
  } catch {
    // Ignore quota/storage errors
  }
  return resolved;
}

export function clearCosmeticConfig(): void {
  memoryConfig = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}
