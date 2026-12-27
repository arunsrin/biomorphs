import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { LineageNode } from '../data/lineageTypes';
import { createGenesisGenome, createSeededRng } from '../domain';
import { MountImprobableChart } from './MountImprobableChart';

function makeNode(id: string, generation: number, fitness: number): LineageNode {
  return {
    id,
    runId: 'run_1',
    parentNodeId: null,
    generation,
    genome: createGenesisGenome(createSeededRng(generation + 20)),
    biome: { terrain: 'murky-swamp', climate: 'oxygen-surge', threat: 'apex-stalkers' },
    fitness,
    createdAt: generation * 100,
  };
}

describe('MountImprobableChart', () => {
  it('renders null for empty node list and handles single-node gracefully', () => {
    const { container, rerender } = render(
      <MountImprobableChart nodes={[]} activeNodeId="" onSelectNode={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <MountImprobableChart
        nodes={[makeNode('n0', 0, 58)]}
        activeNodeId="n0"
        onSelectNode={vi.fn()}
      />,
    );
    expect(screen.getByText('Start 58')).toBeInTheDocument();
    expect(screen.getByText('Peak 58')).toBeInTheDocument();
    expect(screen.getByText('0 climb')).toBeInTheDocument();
  });

  it('shows cumulative climb stats and triggers rewind via click and Enter key', () => {
    const nodes = [
      makeNode('n0', 0, 48),
      makeNode('n1', 1, 72),
      makeNode('n2', 2, 69),
    ];
    const onSelectNode = vi.fn();

    render(
      <MountImprobableChart nodes={nodes} activeNodeId="n2" onSelectNode={onSelectNode} />,
    );

    expect(screen.getByText('Start 48')).toBeInTheDocument();
    expect(screen.getByText('Peak 72')).toBeInTheDocument();
    expect(screen.getByText('+21 climb')).toBeInTheDocument();
    expect(screen.getByText('Apex 90')).toBeInTheDocument();

    const dot0 = screen.getByRole('button', { name: /Jump to Generation 0, fitness 48/i });
    fireEvent.click(dot0);
    expect(onSelectNode).toHaveBeenCalledWith(nodes[0]);

    const dot1 = screen.getByRole('button', { name: /Jump to Generation 1, fitness 72/i });
    fireEvent.keyDown(dot1, { key: 'Enter' });
    expect(onSelectNode).toHaveBeenCalledWith(nodes[1]);
  });
});
