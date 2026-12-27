import type { BiomorphGenome, EcosystemConfig } from '../domain';

export interface LineageNode {
  id: string;
  runId: string;
  parentNodeId: string | null;
  generation: number;
  genome: BiomorphGenome;
  biome: EcosystemConfig;
  fitness: number;
  createdAt: number;
}

export interface LineageSnapshot {
  activeRunId: string;
  activeNodeId: string;
  nodes: LineageNode[];
  /** Account ID that owns cached nodes, or null/undefined for guest sessions. */
  ownerUserId?: string | null;
}

export interface LineageListResponse {
  nodes: LineageNode[];
}

export interface LineageSyncResponse {
  mergedCount: number;
  nodes: LineageNode[];
}
