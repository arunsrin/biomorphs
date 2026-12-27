import {
  clampGenome,
  CLIMATES,
  TERRAINS,
  THREATS,
  type BiomorphGenome,
  type EcosystemConfig,
} from '../domain';
import type { LineageNode, LineageSnapshot } from './lineageTypes';

const VALID_TERRAINS = new Set<string>(TERRAINS.map((t) => t.id));
const VALID_CLIMATES = new Set<string>(CLIMATES.map((c) => c.id));
const VALID_THREATS = new Set<string>(THREATS.map((th) => th.id));

export const MAX_STORED_LINEAGE_NODES = 250;

export function createNodeId(prefix = 'node'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function isValidEcosystem(raw: unknown): raw is EcosystemConfig {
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

export function sanitizeLineageNode(raw: unknown): LineageNode | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string' || obj.id.trim().length === 0 || obj.id.length > 100) return null;
  if (typeof obj.runId !== 'string' || obj.runId.trim().length === 0 || obj.runId.length > 100) {
    return null;
  }
  if (
    obj.parentNodeId !== null &&
    obj.parentNodeId !== undefined &&
    (typeof obj.parentNodeId !== 'string' || obj.parentNodeId.length > 100)
  ) {
    return null;
  }
  if (typeof obj.generation !== 'number' || !Number.isInteger(obj.generation) || obj.generation < 0) {
    return null;
  }
  if (typeof obj.fitness !== 'number' || !Number.isFinite(obj.fitness)) return null;
  if (typeof obj.createdAt !== 'number' || !Number.isFinite(obj.createdAt) || obj.createdAt < 0) {
    return null;
  }
  if (!isValidEcosystem(obj.biome)) return null;
  if (typeof obj.genome !== 'object' || obj.genome === null || Array.isArray(obj.genome)) {
    return null;
  }
  const genomeObj = obj.genome as Record<string, unknown>;
  if (!Array.isArray(genomeObj.segments) || !Array.isArray(genomeObj.limbPairs)) {
    return null;
  }
  const isPlainObj = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!genomeObj.segments.every(isPlainObj) || !genomeObj.limbPairs.every(isPlainObj)) {
    return null;
  }

  return {
    id: obj.id.trim(),
    runId: obj.runId.trim(),
    parentNodeId: typeof obj.parentNodeId === 'string' && obj.parentNodeId.trim() ? obj.parentNodeId.trim() : null,
    generation: obj.generation,
    genome: clampGenome(obj.genome as BiomorphGenome),
    biome: {
      terrain: obj.biome.terrain,
      climate: obj.biome.climate,
      threat: obj.biome.threat,
    },
    fitness: Math.max(0, Math.min(100, Math.round(obj.fitness))),
    createdAt: Math.round(obj.createdAt),
  };
}

export function sanitizeLineageSnapshot(raw: unknown): LineageSnapshot | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.nodes)) return null;

  const nodes: LineageNode[] = [];
  const seen = new Set<string>();
  for (const item of obj.nodes) {
    const clean = sanitizeLineageNode(item);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      nodes.push(clean);
    }
  }
  if (nodes.length === 0) return null;

  const activeNode =
    typeof obj.activeNodeId === 'string' ? nodes.find((n) => n.id === obj.activeNodeId) : undefined;
  const fallbackNode = nodes[nodes.length - 1]!;
  const chosen = activeNode ?? fallbackNode;
  const ownerUserId =
    typeof obj.ownerUserId === 'string' && obj.ownerUserId.trim() ? obj.ownerUserId.trim() : null;

  return {
    activeRunId: chosen.runId,
    activeNodeId: chosen.id,
    nodes,
    ownerUserId,
  };
}

/**
 * Walks parent pointers from `activeNodeId` back to Gen 0 and returns the ordered ancestor path.
 * Cycle-safe in case of corrupted parent links.
 */
export function getAncestorPath(nodes: readonly LineageNode[], activeNodeId: string): LineageNode[] {
  const byId = new Map<string, LineageNode>();
  for (const node of nodes) {
    byId.set(node.id, node);
  }

  const path: LineageNode[] = [];
  const visited = new Set<string>();
  let cursor = byId.get(activeNodeId);

  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    path.push(cursor);
    cursor = cursor.parentNodeId ? byId.get(cursor.parentNodeId) : undefined;
  }

  return path.reverse();
}

/**
 * Maps each node ID to the number of direct child nodes branching off it.
 */
export function getBranchChildCounts(nodes: readonly LineageNode[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    if (node.parentNodeId) {
      counts.set(node.parentNodeId, (counts.get(node.parentNodeId) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Returns nodes for a specific run ordered chronologically (generation ASC, createdAt ASC).
 */
export function getRunNodes(nodes: readonly LineageNode[], runId: string): LineageNode[] {
  return nodes
    .filter((n) => n.runId === runId)
    .sort((a, b) => a.generation - b.generation || a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/**
 * Deterministic union merge of local guest nodes and remote cloud nodes.
 * Nodes are immutable snapshots, so deduplicating by `id` preserves the earliest `createdAt`.
 */
export function mergeLineageNodes(
  localNodes: readonly LineageNode[],
  remoteNodes: readonly LineageNode[],
): LineageNode[] {
  const byId = new Map<string, LineageNode>();

  for (const node of [...remoteNodes, ...localNodes]) {
    const existing = byId.get(node.id);
    if (!existing || node.createdAt < existing.createdAt) {
      byId.set(node.id, node);
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => a.createdAt - b.createdAt || a.generation - b.generation || a.id.localeCompare(b.id),
  );
}

/**
 * Caps stored nodes while always keeping all nodes from the active run if possible.
 */
export function pruneLineageNodes(
  nodes: readonly LineageNode[],
  activeRunId: string,
  maxNodes = MAX_STORED_LINEAGE_NODES,
): LineageNode[] {
  if (nodes.length <= maxNodes) return [...nodes];

  const active = nodes
    .filter((n) => n.runId === activeRunId)
    .sort((a, b) => a.createdAt - b.createdAt || a.generation - b.generation || a.id.localeCompare(b.id));
  const others = nodes
    .filter((n) => n.runId !== activeRunId)
    .sort((a, b) => b.createdAt - a.createdAt);

  const remainingSlots = Math.max(0, maxNodes - active.length);
  const keptOthers = others.slice(0, remainingSlots);
  const keptActive = active.length > maxNodes ? active.slice(active.length - maxNodes) : active;

  return [...keptOthers, ...keptActive].sort(
    (a, b) => a.createdAt - b.createdAt || a.generation - b.generation || a.id.localeCompare(b.id),
  );
}
