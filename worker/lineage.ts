import type { LineageNode } from '../src/data/lineageTypes';
import { sanitizeLineageNode } from '../src/data/lineageUtils';

export const MAX_SYNC_BATCH_SIZE = 200;
export const MAX_RETURNED_NODES = 500;
export const MAX_GENOME_JSON_BYTES = 16_384;

export interface LineageNodeRow {
  id: string;
  user_id: string;
  run_id: string;
  parent_node_id: string | null;
  generation: number;
  genome_json: string;
  biome_json: string;
  fitness: number;
  created_at: number;
}

export function rowToLineageNode(row: LineageNodeRow): LineageNode | null {
  try {
    const genome: unknown = JSON.parse(row.genome_json);
    const biome: unknown = JSON.parse(row.biome_json);
    return sanitizeLineageNode({
      id: row.id,
      runId: row.run_id,
      parentNodeId: row.parent_node_id,
      generation: row.generation,
      genome,
      biome,
      fitness: row.fitness,
      createdAt: row.created_at,
    });
  } catch {
    return null;
  }
}

export function parseIncomingLineageNodes(
  rawNodes: unknown,
): { ok: true; nodes: LineageNode[] } | { ok: false; error: string } {
  if (!Array.isArray(rawNodes)) {
    return { ok: false, error: 'nodes must be an array.' };
  }
  if (rawNodes.length > MAX_SYNC_BATCH_SIZE) {
    return { ok: false, error: `Maximum ${MAX_SYNC_BATCH_SIZE} nodes per sync batch.` };
  }

  const seen = new Set<string>();
  const nodes: LineageNode[] = [];
  for (const item of rawNodes) {
    if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
      const rawGenome = (item as Record<string, unknown>).genome;
      if (rawGenome !== undefined) {
        const rawSize = JSON.stringify(rawGenome).length;
        if (rawSize > MAX_GENOME_JSON_BYTES) {
          return { ok: false, error: 'Genome payload exceeds size limit.' };
        }
      }
    }
    const clean = sanitizeLineageNode(item);
    if (!clean) {
      return { ok: false, error: 'One or more lineage nodes are invalid.' };
    }
    if (!seen.has(clean.id)) {
      seen.add(clean.id);
      nodes.push(clean);
    }
  }

  // Insert ancestors before descendants to satisfy foreign-key ordering cleanly.
  nodes.sort(
    (a, b) => a.generation - b.generation || a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  );
  return { ok: true, nodes };
}

export async function listUserLineageNodes(
  db: D1Database,
  userId: string,
  runId?: string,
): Promise<LineageNode[]> {
  const result = runId
    ? await db
        .prepare(
          `SELECT id, user_id, run_id, parent_node_id, generation, genome_json, biome_json, fitness, created_at
           FROM lineage_nodes
           WHERE user_id = ? AND run_id = ?
           ORDER BY created_at DESC, generation DESC
           LIMIT ?`,
        )
        .bind(userId, runId, MAX_RETURNED_NODES)
        .all<LineageNodeRow>()
    : await db
        .prepare(
          `SELECT id, user_id, run_id, parent_node_id, generation, genome_json, biome_json, fitness, created_at
           FROM lineage_nodes
           WHERE user_id = ?
           ORDER BY created_at DESC, generation DESC
           LIMIT ?`,
        )
        .bind(userId, MAX_RETURNED_NODES)
        .all<LineageNodeRow>();

  const rows = result.results ?? [];
  const parsed: LineageNode[] = [];
  for (const row of rows) {
    const node = rowToLineageNode(row);
    if (node) parsed.push(node);
  }
  return parsed.sort(
    (a, b) => a.createdAt - b.createdAt || a.generation - b.generation || a.id.localeCompare(b.id),
  );
}
