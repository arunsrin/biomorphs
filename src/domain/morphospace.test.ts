// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildPhylogenyLayout,
  createGenesisGenome,
  createSeededRng,
  generateMorphospaceNeighbors,
  type EcosystemConfig,
} from './index';

const BIOME: EcosystemConfig = {
  terrain: 'murky-swamp',
  climate: 'oxygen-surge',
  threat: 'apex-stalkers',
};

describe('morphospace & phylogeny domain helpers (Slice 3.4)', () => {
  it('generates 8 deterministic 1-mutation neighbors scored against the active biome', () => {
    const center = createGenesisGenome(createSeededRng(42));
    const a = generateMorphospaceNeighbors(center, BIOME, 0);
    const b = generateMorphospaceNeighbors(center, BIOME, 0);
    const c = generateMorphospaceNeighbors(center, BIOME, 1);

    expect(a).toHaveLength(8);
    expect(a).toEqual(b);
    expect(c[7]?.id).not.toBe(a[7]?.id);

    for (const neighbor of a) {
      expect(neighbor.fitness).toBeGreaterThanOrEqual(10);
      expect(neighbor.fitness).toBeLessThanOrEqual(100);
      expect(Number.isFinite(neighbor.fitnessDelta)).toBe(true);
      // Every neighbor must differ from the center genome
      expect(neighbor.genome).not.toEqual(center);
    }
  });

  it('builds branching phylogenetic tree layouts with active spine and branch points', () => {
    const layout = buildPhylogenyLayout(
      [
        { id: 'n0', runId: 'r1', parentNodeId: null, generation: 0, fitness: 50, createdAt: 1 },
        { id: 'n1', runId: 'r1', parentNodeId: 'n0', generation: 1, fitness: 58, createdAt: 2 },
        { id: 'n2a', runId: 'r1', parentNodeId: 'n1', generation: 2, fitness: 66, createdAt: 3 },
        { id: 'n2b', runId: 'r1', parentNodeId: 'n1', generation: 2, fitness: 62, createdAt: 4 },
        { id: 'n3', runId: 'r1', parentNodeId: 'n2b', generation: 3, fitness: 74, createdAt: 5 },
      ],
      'n3',
    );

    expect(layout.rootCount).toBe(1);
    expect(layout.branchCount).toBe(1);
    expect(layout.maxCol).toBe(3);
    expect(layout.maxLane).toBe(1);

    const byId = new Map(layout.nodes.map((n) => [n.id, n]));
    expect(byId.get('n1')?.isBranchPoint).toBe(true);
    expect(byId.get('n2a')?.lane).toBe(0);
    expect(byId.get('n2b')?.lane).toBe(1);
    expect(byId.get('n3')?.isActive).toBe(true);
    expect(byId.get('n2a')?.isAncestorOfActive).toBe(false);
    expect(byId.get('n2b')?.isAncestorOfActive).toBe(true);

    const activeEdges = layout.edges.filter((e) => e.isActivePath);
    expect(activeEdges.map((e) => `${e.fromId}->${e.toId}`)).toEqual([
      'n0->n1',
      'n1->n2b',
      'n2b->n3',
    ]);
  });

  it('handles empty input and orphaned/cyclic parent pointers gracefully', () => {
    expect(buildPhylogenyLayout([])).toEqual({
      nodes: [],
      edges: [],
      maxCol: 0,
      maxLane: 0,
      branchCount: 0,
      rootCount: 0,
    });

    const cyclic = buildPhylogenyLayout([
      { id: 'a', runId: 'r', parentNodeId: 'b', generation: 0, fitness: 50, createdAt: 1 },
      { id: 'b', runId: 'r', parentNodeId: 'a', generation: 1, fitness: 55, createdAt: 2 },
    ]);
    expect(cyclic.nodes).toHaveLength(2);
    // Cycle-only graph starts at lane 0 instead of wasting lane 0
    expect(Math.min(...cyclic.nodes.map((n) => n.lane))).toBe(0);
  });

  it('never emits clamped no-op clones at min or max GENOME_BOUNDS', () => {
    const base = createGenesisGenome(createSeededRng(17));
    const maxGenome = {
      ...base,
      segments: Array.from({ length: 6 }, (_, i) => ({
        width: 24,
        height: 18,
        yOffset: i * 12,
      })),
      limbPairs: Array.from({ length: 5 }, () => ({
        length1: 28,
        length2: 24,
        angle1: 40,
        angle2: -24,
        thickness: 4,
        tipType: 'taper' as const,
      })),
    };
    const minGenome = {
      ...base,
      segments: maxGenome.segments.slice(0, 2),
      limbPairs: maxGenome.limbPairs.slice(0, 1),
    };

    for (const center of [maxGenome, minGenome]) {
      for (const variantIndex of [0, 1]) {
        const neighbors = generateMorphospaceNeighbors(center, BIOME, variantIndex);
        expect(neighbors).toHaveLength(8);
        for (const neighbor of neighbors) {
          expect(neighbor.genome).not.toEqual(center);
          expect(neighbor.deltaLabel).not.toBe('6 → 7');
          expect(neighbor.deltaLabel).not.toBe('5 → 6');
          expect(neighbor.genome.segments.length).toBeGreaterThanOrEqual(2);
          expect(neighbor.genome.segments.length).toBeLessThanOrEqual(6);
          expect(neighbor.genome.limbPairs.length).toBeGreaterThanOrEqual(1);
          expect(neighbor.genome.limbPairs.length).toBeLessThanOrEqual(5);
        }
      }
    }
  });
});
