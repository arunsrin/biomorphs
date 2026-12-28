import {
  calculateFitness,
  clampGenome,
  CLIMATES,
  TERRAINS,
  THREATS,
  type EcosystemConfig,
} from '../domain';
import type { SpecimenRecord } from './specimenTypes';
import type { VaultEntry } from './vaultTypes';

const VALID_TERRAINS = new Set<string>(TERRAINS.map((t) => t.id));
const VALID_CLIMATES = new Set<string>(CLIMATES.map((c) => c.id));
const VALID_THREATS = new Set<string>(THREATS.map((t) => t.id));

export function normalizeVaultName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 1 || cleaned.length > 60) return null;
  // Reject ASCII control characters
  for (let i = 0; i < cleaned.length; i += 1) {
    const code = cleaned.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return cleaned;
}

function isValidEcosystem(raw: unknown): raw is EcosystemConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.terrain === 'string' &&
    VALID_TERRAINS.has(obj.terrain) &&
    typeof obj.climate === 'string' &&
    VALID_CLIMATES.has(obj.climate) &&
    typeof obj.threat === 'string' &&
    VALID_THREATS.has(obj.threat)
  );
}

export function sanitizeVaultEntry(raw: unknown): VaultEntry | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id.trim()) return null;
  const name = normalizeVaultName(obj.name);
  if (!name) return null;
  if (!isValidEcosystem(obj.biome)) return null;
  if (typeof obj.genome !== 'object' || obj.genome === null) return null;

  let genome;
  try {
    genome = clampGenome(obj.genome as VaultEntry['genome']);
  } catch {
    return null;
  }

  const generation =
    typeof obj.generation === 'number' && Number.isFinite(obj.generation)
      ? Math.max(0, Math.min(100_000, Math.round(obj.generation)))
      : 0;
  const fitness = calculateFitness(genome, obj.biome).score;
  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) && obj.createdAt > 0
      ? obj.createdAt
      : Date.now();
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
      ? obj.updatedAt
      : createdAt;

  return {
    id: obj.id.trim(),
    name,
    genome,
    biome: obj.biome,
    generation,
    fitness,
    parentSpecimenId:
      typeof obj.parentSpecimenId === 'string' && obj.parentSpecimenId.trim()
        ? obj.parentSpecimenId.trim()
        : null,
    shareUrl:
      typeof obj.shareUrl === 'string' && obj.shareUrl.trim() ? obj.shareUrl.trim() : null,
    localOnly: obj.localOnly === true,
    createdAt,
    updatedAt,
  };
}

export function specimenRecordToVaultEntry(record: SpecimenRecord): VaultEntry {
  return {
    id: record.id,
    name: record.name,
    genome: record.genome,
    biome: record.biome,
    generation: record.generation,
    fitness: record.fitness,
    parentSpecimenId: record.parentSpecimenId,
    shareUrl: record.shareUrl,
    localOnly: false,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function mergeVaultEntries(
  serverEntries: readonly VaultEntry[],
  localPending: readonly VaultEntry[],
): VaultEntry[] {
  const byId = new Map<string, VaultEntry>();
  for (const entry of serverEntries) {
    byId.set(entry.id, entry);
  }
  for (const entry of localPending) {
    if (!byId.has(entry.id)) {
      byId.set(entry.id, entry);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id),
  );
}
