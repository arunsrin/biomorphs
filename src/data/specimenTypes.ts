import type { BiomorphGenome, EcosystemConfig } from '../domain';

export interface SpecimenRecord {
  id: string;
  name: string;
  genome: BiomorphGenome;
  biome: EcosystemConfig;
  generation: number;
  fitness: number;
  parentSpecimenId: string | null;
  shareSlug: string | null;
  isPublic: boolean;
  hasSnapshot: boolean;
  snapshotUrl: string | null;
  shareUrl: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PublicSpecimen {
  name: string;
  creatorUsername: string;
  creatorDisplayName: string;
  genome: BiomorphGenome;
  biome: EcosystemConfig;
  generation: number;
  fitness: number;
  shareSlug: string;
  dna: string;
  hasSnapshot: boolean;
  snapshotUrl: string | null;
  createdAt: number;
}

export interface CreateSpecimenPayload {
  name: string;
  genome: BiomorphGenome;
  biome: EcosystemConfig;
  generation: number;
  fitness: number;
  isPublic?: boolean;
  parentSpecimenId?: string | null;
}

export interface UpdateSpecimenPayload {
  name?: string;
  isPublic?: boolean;
}
