import { calculateFitness } from './fitness';
import {
  ANTENNA_TIP_TYPES,
  clampGenome,
  cloneGenome,
  EYE_COUNTS,
  GENOME_BOUNDS,
  HEAD_APPARATUS_TYPES,
  LIMB_TIP_TYPES,
  MARKINGS_STYLES,
} from './genetics';
import type { BiomorphGenome, EcosystemConfig } from './types';

export interface MorphospaceNeighbor {
  id: string;
  /** Short human-readable trait axis name (e.g. "Body segments"). */
  label: string;
  /** Concise delta description (e.g. "3 → 4", "Off → On"). */
  deltaLabel: string;
  traitKey: string;
  genome: BiomorphGenome;
  fitness: number;
  fitnessDelta: number;
}

export interface PhylogenyInputNode {
  id: string;
  runId: string;
  parentNodeId: string | null;
  generation: number;
  fitness: number;
  createdAt: number;
}

export interface TreeLayoutNode {
  id: string;
  runId: string;
  parentNodeId: string | null;
  generation: number;
  fitness: number;
  /** Zero-indexed horizontal column (time / generation depth from root). */
  col: number;
  /** Zero-indexed vertical lane (branch row). */
  lane: number;
  isActive: boolean;
  isAncestorOfActive: boolean;
  isBranchPoint: boolean;
}

export interface TreeLayoutEdge {
  fromId: string;
  toId: string;
  fromCol: number;
  fromLane: number;
  toCol: number;
  toLane: number;
  isActivePath: boolean;
}

export interface PhylogenyLayout {
  nodes: TreeLayoutNode[];
  edges: TreeLayoutEdge[];
  maxCol: number;
  maxLane: number;
  branchCount: number;
  rootCount: number;
}

function wrapHue(hue: number): number {
  const mod = hue % 360;
  return mod < 0 ? mod + 360 : mod;
}

function nextCycleValue<T>(list: readonly T[], current: T): T {
  const idx = list.indexOf(current);
  return list[(idx + 1) % list.length]!;
}

/**
 * Generates 8 deterministic 1-mutation neighbor genomes around `center` for
 * exploring Biomorph Land (single-step morphospace). Every neighbor alters
 * exactly one meaningful morphological, sensory, or pigment trait.
 */
export function generateMorphospaceNeighbors(
  center: BiomorphGenome,
  ecosystem: EcosystemConfig,
  variantIndex: number = 0,
): MorphospaceNeighbor[] {
  const baseFitness = calculateFitness(center, ecosystem).score;
  const parity = Math.abs(Math.trunc(variantIndex)) % 2;
  const candidates: Array<{
    id: string;
    label: string;
    deltaLabel: string;
    traitKey: string;
    mutate: (g: BiomorphGenome) => void;
  }> = [];

  // 1. Body segment count (grow or shrink within GENOME_BOUNDS)
  if (
    center.segments.length < GENOME_BOUNDS.segments.max &&
    (parity === 0 || center.segments.length <= GENOME_BOUNDS.segments.min)
  ) {
    candidates.push({
      id: 'segments-up',
      label: 'Segments',
      deltaLabel: `${center.segments.length} → ${center.segments.length + 1}`,
      traitKey: 'segments',
      mutate: (g) => {
        const last = g.segments[g.segments.length - 1]!;
        g.segments.push({
          width: Math.max(12, Math.round(last.width * 0.9)),
          height: Math.max(10, Math.round(last.height * 0.92)),
          yOffset: Math.round(last.yOffset + last.height * 0.7),
        });
      },
    });
  } else {
    candidates.push({
      id: 'segments-down',
      label: 'Segments',
      deltaLabel: `${center.segments.length} → ${Math.max(GENOME_BOUNDS.segments.min, center.segments.length - 1)}`,
      traitKey: 'segments',
      mutate: (g) => {
        if (g.segments.length > GENOME_BOUNDS.segments.min) g.segments.pop();
      },
    });
  }

  // 2. Limb pair count (add or remove within GENOME_BOUNDS)
  if (
    center.limbPairs.length < GENOME_BOUNDS.limbPairs.max &&
    (parity === 0 || center.limbPairs.length <= GENOME_BOUNDS.limbPairs.min)
  ) {
    candidates.push({
      id: 'limbs-up',
      label: 'Limb pairs',
      deltaLabel: `${center.limbPairs.length} → ${center.limbPairs.length + 1}`,
      traitKey: 'limbPairs',
      mutate: (g) => {
        const ref = g.limbPairs[g.limbPairs.length - 1] ?? {
          length1: 30,
          length2: 26,
          angle1: 42,
          angle2: -28,
          thickness: 4,
          tipType: 'taper' as const,
        };
        g.limbPairs.push({ ...ref });
      },
    });
  } else {
    candidates.push({
      id: 'limbs-down',
      label: 'Limb pairs',
      deltaLabel: `${center.limbPairs.length} → ${Math.max(GENOME_BOUNDS.limbPairs.min, center.limbPairs.length - 1)}`,
      traitKey: 'limbPairs',
      mutate: (g) => {
        if (g.limbPairs.length > GENOME_BOUNDS.limbPairs.min) g.limbPairs.pop();
      },
    });
  }

  // 3. Limb tip adaptation
  const baseTip = center.limbPairs[0]?.tipType ?? 'taper';
  const nextTip = nextCycleValue(LIMB_TIP_TYPES, baseTip);
  candidates.push({
    id: 'limb-tip',
    label: 'Limb tips',
    deltaLabel: `${baseTip} → ${nextTip}`,
    traitKey: 'tipType',
    mutate: (g) => {
      for (const pair of g.limbPairs) {
        pair.tipType = nextTip;
      }
    },
  });

  // 4. Head apparatus
  const nextApp = nextCycleValue(HEAD_APPARATUS_TYPES, center.headApparatus);
  candidates.push({
    id: 'head-apparatus',
    label: 'Apparatus',
    deltaLabel: `${center.headApparatus} → ${nextApp}`,
    traitKey: 'headApparatus',
    mutate: (g) => {
      g.headApparatus = nextApp;
    },
  });

  // 5. Eye count
  const nextEyes = nextCycleValue(EYE_COUNTS, center.eyeCount);
  candidates.push({
    id: 'eye-count',
    label: 'Eyes',
    deltaLabel: `${center.eyeCount} → ${nextEyes}`,
    traitKey: 'eyeCount',
    mutate: (g) => {
      g.eyeCount = nextEyes;
    },
  });

  // 6. Serrations / armor toggle
  const nextSerr = !center.serrations;
  candidates.push({
    id: 'serrations',
    label: 'Armor spines',
    deltaLabel: nextSerr ? 'Off → On' : 'On → Off',
    traitKey: 'serrations',
    mutate: (g) => {
      g.serrations = nextSerr;
    },
  });

  // 7. Bioluminescence / glow shift
  const nextGlow = center.glowIntensity >= 0.65 ? Math.max(0.05, Number((center.glowIntensity - 0.35).toFixed(2))) : Math.min(1, Number((center.glowIntensity + 0.35).toFixed(2)));
  candidates.push({
    id: 'glow',
    label: 'Bioluminescence',
    deltaLabel: `${Math.round(center.glowIntensity * 100)}% → ${Math.round(nextGlow * 100)}%`,
    traitKey: 'glowIntensity',
    mutate: (g) => {
      g.glowIntensity = nextGlow;
    },
  });

  // 8. Alternating pigment / antenna / markings / allometry step
  const eighthMode = Math.abs(Math.trunc(variantIndex)) % 4;
  if (eighthMode === 0) {
    const nextHue = wrapHue(Math.round(center.primaryHue + 45));
    candidates.push({
      id: 'primary-hue',
      label: 'Pigment hue',
      deltaLabel: `${Math.round(center.primaryHue)}° → ${nextHue}°`,
      traitKey: 'primaryHue',
      mutate: (g) => {
        g.primaryHue = nextHue;
      },
    });
  } else if (eighthMode === 1) {
    const nextTipType = nextCycleValue(ANTENNA_TIP_TYPES, center.antennaTip);
    candidates.push({
      id: 'antenna-tip',
      label: 'Antennae',
      deltaLabel: `${center.antennaTip} → ${nextTipType}`,
      traitKey: 'antennaTip',
      mutate: (g) => {
        g.antennaTip = nextTipType;
      },
    });
  } else if (eighthMode === 2) {
    const nextStyle = nextCycleValue(MARKINGS_STYLES, center.markingsStyle);
    candidates.push({
      id: 'markings-style',
      label: 'Markings',
      deltaLabel: `${center.markingsStyle} → ${nextStyle}`,
      traitKey: 'markingsStyle',
      mutate: (g) => {
        g.markingsStyle = nextStyle;
      },
    });
  } else {
    const deltaGrad = center.allometricGradient >= 0.08 ? -0.08 : 0.08;
    const nextGrad = Number(Math.max(-0.2, Math.min(0.25, center.allometricGradient + deltaGrad)).toFixed(2));
    candidates.push({
      id: 'allometry',
      label: 'Allometry',
      deltaLabel: `${center.allometricGradient.toFixed(2)} → ${nextGrad.toFixed(2)}`,
      traitKey: 'allometricGradient',
      mutate: (g) => {
        g.allometricGradient = nextGrad;
      },
    });
  }

  return candidates.map((cand) => {
    const mutated = cloneGenome(center);
    cand.mutate(mutated);
    const clean = clampGenome(mutated);
    const fitness = calculateFitness(clean, ecosystem).score;
    return {
      id: cand.id,
      label: cand.label,
      deltaLabel: cand.deltaLabel,
      traitKey: cand.traitKey,
      genome: clean,
      fitness,
      fitnessDelta: fitness - baseFitness,
    };
  });
}

/**
 * Computes a deterministic branching phylogenetic tree layout from lineage nodes.
 * Preserves parent-child edges, handles multiple runs/roots cleanly, and marks
 * active node, ancestor spine, and branch points.
 */
export function buildPhylogenyLayout(
  inputNodes: readonly PhylogenyInputNode[],
  activeNodeId: string | null = null,
): PhylogenyLayout {
  if (inputNodes.length === 0) {
    return {
      nodes: [],
      edges: [],
      maxCol: 0,
      maxLane: 0,
      branchCount: 0,
      rootCount: 0,
    };
  }

  const byId = new Map<string, PhylogenyInputNode>();
  for (const node of inputNodes) {
    byId.set(node.id, node);
  }

  const childrenByParent = new Map<string, PhylogenyInputNode[]>();
  const roots: PhylogenyInputNode[] = [];

  for (const node of inputNodes) {
    if (node.parentNodeId && byId.has(node.parentNodeId) && node.parentNodeId !== node.id) {
      const list = childrenByParent.get(node.parentNodeId) ?? [];
      list.push(node);
      childrenByParent.set(node.parentNodeId, list);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (a: PhylogenyInputNode, b: PhylogenyInputNode) =>
    a.createdAt - b.createdAt || a.generation - b.generation || a.id.localeCompare(b.id);

  roots.sort(sortNodes);
  for (const list of childrenByParent.values()) {
    list.sort(sortNodes);
  }

  // Ancestor set of activeNodeId (cycle-guarded)
  const ancestorIds = new Set<string>();
  if (activeNodeId && byId.has(activeNodeId)) {
    let cursor: PhylogenyInputNode | undefined = byId.get(activeNodeId);
    const guard = new Set<string>();
    while (cursor && !guard.has(cursor.id)) {
      guard.add(cursor.id);
      ancestorIds.add(cursor.id);
      cursor = cursor.parentNodeId ? byId.get(cursor.parentNodeId) : undefined;
    }
  }

  const colById = new Map<string, number>();
  const laneById = new Map<string, number>();
  const visited = new Set<string>();
  let nextLane = 0;

  const layoutSubtree = (node: PhylogenyInputNode, col: number, preferredLane: number): number => {
    if (visited.has(node.id)) return preferredLane;
    visited.add(node.id);
    colById.set(node.id, col);

    const children = (childrenByParent.get(node.id) ?? []).filter((c) => !visited.has(c.id));
    if (children.length === 0) {
      laneById.set(node.id, preferredLane);
      return preferredLane;
    }

    // First child continues straight on the parent's lane; additional branches allocate new lanes.
    let highestLane = layoutSubtree(children[0]!, col + 1, preferredLane);
    for (let i = 1; i < children.length; i += 1) {
      nextLane = Math.max(nextLane, highestLane + 1);
      highestLane = layoutSubtree(children[i]!, col + 1, nextLane);
      nextLane = highestLane;
    }
    laneById.set(node.id, preferredLane);
    return highestLane;
  };

  for (let i = 0; i < roots.length; i += 1) {
    const startLane = i === 0 ? 0 : nextLane + 1;
    const endLane = layoutSubtree(roots[i]!, 0, startLane);
    nextLane = Math.max(nextLane, endLane);
  }

  // Handle any disconnected cycle components safely
  for (const node of inputNodes) {
    if (!visited.has(node.id)) {
      const startLane = visited.size === 0 ? 0 : nextLane + 1;
      const endLane = layoutSubtree(node, 0, startLane);
      nextLane = Math.max(nextLane, endLane);
    }
  }

  let maxCol = 0;
  let maxLane = 0;
  let branchCount = 0;

  const nodes: TreeLayoutNode[] = inputNodes.map((node) => {
    const col = colById.get(node.id) ?? 0;
    const lane = laneById.get(node.id) ?? 0;
    if (col > maxCol) maxCol = col;
    if (lane > maxLane) maxLane = lane;
    const isBranchPoint = (childrenByParent.get(node.id)?.length ?? 0) > 1;
    if (isBranchPoint) branchCount += 1;
    return {
      id: node.id,
      runId: node.runId,
      parentNodeId: node.parentNodeId,
      generation: node.generation,
      fitness: node.fitness,
      col,
      lane,
      isActive: node.id === activeNodeId,
      isAncestorOfActive: ancestorIds.has(node.id),
      isBranchPoint,
    };
  });

  const nodePosById = new Map(nodes.map((n) => [n.id, n]));
  const edges: TreeLayoutEdge[] = [];
  for (const node of nodes) {
    if (!node.parentNodeId) continue;
    const parent = nodePosById.get(node.parentNodeId);
    if (!parent || parent.id === node.id) continue;
    edges.push({
      fromId: parent.id,
      toId: node.id,
      fromCol: parent.col,
      fromLane: parent.lane,
      toCol: node.col,
      toLane: node.lane,
      isActivePath: ancestorIds.has(parent.id) && ancestorIds.has(node.id),
    });
  }

  return {
    nodes,
    edges,
    maxCol,
    maxLane,
    branchCount,
    rootCount: roots.length,
  };
}
