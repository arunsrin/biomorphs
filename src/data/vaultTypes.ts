import type { BiomorphGenome, EcosystemConfig } from '../domain';

export interface VaultEntry {
  id: string;
  name: string;
  genome: BiomorphGenome;
  biome: EcosystemConfig;
  generation: number;
  fitness: number;
  parentSpecimenId: string | null;
  shareUrl: string | null;
  /** True while created offline or as a guest and not yet persisted to an account. */
  localOnly: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface VaultSnapshot {
  ownerUserId: string | null;
  entries: VaultEntry[];
}
