import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createGenesisGenome, createSeededRng, type EcosystemConfig } from '../domain';
import {
  clearGuestLineage,
  LINEAGE_STORAGE_KEY,
  loadGuestLineage,
  saveGuestLineage,
} from './lineageStorage';
import type { LineageNode } from './lineageTypes';
import {
  getAncestorPath,
  getBranchChildCounts,
  mergeLineageNodes,
  pruneLineageNodes,
  sanitizeLineageNode,
  sanitizeLineageSnapshot,
} from './lineageUtils';

const BIOME: EcosystemConfig = {
  terrain: 'murky-swamp',
  climate: 'oxygen-surge',
  threat: 'apex-stalkers',
};

function makeNode(
  id: string,
  parentNodeId: string | null,
  generation: number,
  fitness: number,
  createdAt: number,
  runId = 'run_1',
): LineageNode {
  return {
    id,
    runId,
    parentNodeId,
    generation,
    genome: createGenesisGenome(createSeededRng(generation + 1)),
    biome: BIOME,
    fitness,
    createdAt,
  };
}

describe('lineageUtils & lineageStorage', () => {
  beforeEach(() => {
    localStorage.clear();
    clearGuestLineage();
    vi.restoreAllMocks();
  });

  it('walks ancestor paths cleanly across branches and survives cycles', () => {
    const n0 = makeNode('n0', null, 0, 50, 100);
    const n1a = makeNode('n1a', 'n0', 1, 60, 200);
    const n1b = makeNode('n1b', 'n0', 1, 72, 300);
    const n2b = makeNode('n2b', 'n1b', 2, 81, 400);

    const nodes = [n0, n1a, n1b, n2b];
    expect(getAncestorPath(nodes, 'n2b').map((n) => n.id)).toEqual(['n0', 'n1b', 'n2b']);
    expect(getAncestorPath(nodes, 'n1a').map((n) => n.id)).toEqual(['n0', 'n1a']);
    expect(getBranchChildCounts(nodes).get('n0')).toBe(2);

    // Cycle safety
    const c1 = makeNode('c1', 'c2', 1, 50, 1);
    const c2 = makeNode('c2', 'c1', 2, 55, 2);
    expect(getAncestorPath([c1, c2], 'c2')).toHaveLength(2);
  });

  it('merges local and remote nodes deterministically without losing earliest timestamps', () => {
    const remote = [makeNode('n0', null, 0, 50, 100), makeNode('n1', 'n0', 1, 62, 200)];
    const local = [
      makeNode('n1', 'n0', 1, 62, 250), // duplicate with later timestamp
      makeNode('n2', 'n1', 2, 74, 300),
    ];

    const merged = mergeLineageNodes(local, remote);
    expect(merged.map((n) => n.id)).toEqual(['n0', 'n1', 'n2']);
    expect(merged.find((n) => n.id === 'n1')?.createdAt).toBe(200);
  });

  it('prunes older inactive runs while keeping the active run intact and sorts active nodes before slicing', () => {
    const oldRun = [
      makeNode('old0', null, 0, 40, 10, 'run_old'),
      makeNode('old1', 'old0', 1, 45, 20, 'run_old'),
    ];
    const activeRun = [
      makeNode('act0', null, 0, 50, 100, 'run_act'),
      makeNode('act1', 'act0', 1, 65, 200, 'run_act'),
    ];

    const pruned = pruneLineageNodes([...oldRun, ...activeRun], 'run_act', 3);
    expect(pruned).toHaveLength(3);
    expect(pruned.some((n) => n.id === 'act0')).toBe(true);
    expect(pruned.some((n) => n.id === 'act1')).toBe(true);
    expect(pruned.some((n) => n.id === 'old1')).toBe(true);
    expect(pruned.some((n) => n.id === 'old0')).toBe(false);

    // Unsorted active nodes exceeding maxNodes keep the newest ones chronologically
    const unsortedActive = [
      makeNode('a2', 'a1', 2, 70, 300, 'run_act'),
      makeNode('a0', null, 0, 50, 100, 'run_act'),
      makeNode('a1', 'a0', 1, 60, 200, 'run_act'),
    ];
    const sliced = pruneLineageNodes(unsortedActive, 'run_act', 2);
    expect(sliced.map((n) => n.id)).toEqual(['a1', 'a2']);
  });

  it('rejects non-object segment or limbPair entries during sanitization', () => {
    const valid = makeNode('n0', null, 0, 50, 100);
    expect(sanitizeLineageNode({ ...valid, genome: { ...valid.genome, segments: [null] } })).toBeNull();
    expect(sanitizeLineageNode({ ...valid, genome: { ...valid.genome, limbPairs: ['bad'] } })).toBeNull();
    expect(sanitizeLineageNode(valid)?.id).toBe('n0');
  });

  it('sanitizes corrupted snapshots, preserves ownerUserId, and clears fallback when storage key disappears', () => {
    expect(sanitizeLineageSnapshot({ nodes: [{ bad: true }] })).toBeNull();
    expect(loadGuestLineage()).toBeNull();

    const n0 = makeNode('n0', null, 0, 54, 1000);
    saveGuestLineage({ activeRunId: 'run_1', activeNodeId: 'n0', nodes: [n0], ownerUserId: 'u_alpha' });
    expect(localStorage.getItem(LINEAGE_STORAGE_KEY)).toBeTruthy();

    const loaded = loadGuestLineage();
    expect(loaded?.activeNodeId).toBe('n0');
    expect(loaded?.nodes[0]?.fitness).toBe(54);
    expect(loaded?.ownerUserId).toBe('u_alpha');

    // Corrupted JSON falls back cleanly
    localStorage.setItem(LINEAGE_STORAGE_KEY, '{not-json');
    expect(loadGuestLineage()?.activeNodeId).toBe('n0');

    // External storage removal clears memoryFallback too
    localStorage.removeItem(LINEAGE_STORAGE_KEY);
    expect(loadGuestLineage()).toBeNull();

    saveGuestLineage({ activeRunId: 'run_1', activeNodeId: 'n0', nodes: [n0] });
    clearGuestLineage();
    expect(localStorage.getItem(LINEAGE_STORAGE_KEY)).toBeNull();
    expect(loadGuestLineage()).toBeNull();
  });
});
