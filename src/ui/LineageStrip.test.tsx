import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LineageNode } from '../data/lineageTypes';
import { createGenesisGenome, createSeededRng } from '../domain';
import { LineageStrip } from './LineageStrip';

function makeNode(id: string, parentNodeId: string | null, generation: number, fitness: number): LineageNode {
  return {
    id,
    runId: 'run_1',
    parentNodeId,
    generation,
    genome: createGenesisGenome(createSeededRng(generation + 10)),
    biome: { terrain: 'murky-swamp', climate: 'oxygen-surge', threat: 'apex-stalkers' },
    fitness,
    createdAt: generation * 100,
  };
}

describe('LineageStrip', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
  });

  it('renders generation thumbnails, active highlight, branch badge, and sync status copy', () => {
    const nodes = [makeNode('n0', null, 0, 52), makeNode('n1', 'n0', 1, 68)];
    const branches = new Map<string, number>([['n0', 2]]);
    const onSelectNode = vi.fn();

    render(
      <LineageStrip
        nodes={nodes}
        activeNodeId="n1"
        branchCounts={branches}
        syncState="synced"
        onSelectNode={onSelectNode}
      />,
    );

    expect(screen.getByText('2 generations recorded')).toBeInTheDocument();
    expect(screen.getByText('Synced to account')).toBeInTheDocument();

    const activeBtn = screen.getByRole('button', { name: /Generation 1, fitness 68/i });
    expect(activeBtn).toHaveAttribute('aria-current', 'step');

    const rootBtn = screen.getByRole('button', { name: /Generation 0, fitness 52, branch point/i });
    fireEvent.click(rootBtn);
    expect(onSelectNode).toHaveBeenCalledWith(nodes[0]);
  });
});
