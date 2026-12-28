import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  calculateFitness,
  createGenesisGenome,
  createSeededRng,
  type EcosystemConfig,
} from '../domain';
import type { LineageNode } from '../data/lineageTypes';
import type { VaultEntry } from '../data/vaultTypes';
import { CryoVaultModal } from './CryoVaultModal';

const BIOME: EcosystemConfig = {
  terrain: 'abyssal-trench',
  climate: 'pitch-darkness',
  threat: 'parasite-swarms',
};

const GENOME = createGenesisGenome(createSeededRng(101));
const FITNESS = calculateFitness(GENOME, BIOME).score;

const SAMPLE_ENTRY: VaultEntry = {
  id: 'v1',
  name: 'Abyssal Glider',
  genome: GENOME,
  biome: BIOME,
  generation: 5,
  fitness: FITNESS,
  parentSpecimenId: null,
  shareUrl: null,
  localOnly: true,
  createdAt: 1000,
  updatedAt: 1000,
};

const SAMPLE_NODES: LineageNode[] = [
  { id: 'n0', runId: 'r1', parentNodeId: null, generation: 0, genome: GENOME, biome: BIOME, fitness: 50, createdAt: 1 },
  { id: 'n1', runId: 'r1', parentNodeId: 'n0', generation: 1, genome: GENOME, biome: BIOME, fitness: 58, createdAt: 2 },
  { id: 'n2a', runId: 'r1', parentNodeId: 'n1', generation: 2, genome: GENOME, biome: BIOME, fitness: 66, createdAt: 3 },
  { id: 'n2b', runId: 'r1', parentNodeId: 'n1', generation: 2, genome: GENOME, biome: BIOME, fitness: 62, createdAt: 4 },
];

describe('CryoVaultModal', () => {
  it('supports Vault CRUD actions, Biomorph Land stepping, Phylogeny rewind, and Terrarium toggle', async () => {
    const onSaveEntry = vi.fn().mockResolvedValue({ ok: true, entry: { ...SAMPLE_ENTRY, id: 'v2', name: 'Deep Scout' } });
    const onRenameEntry = vi.fn().mockResolvedValue({ ok: true, entry: { ...SAMPLE_ENTRY, name: 'Trench Scout' } });
    const onDeleteEntry = vi.fn().mockResolvedValue({ ok: true });
    const onLoadSpecimen = vi.fn();
    const onRewindToNode = vi.fn();
    const onClose = vi.fn();

    render(
      <CryoVaultModal
        entries={[SAMPLE_ENTRY]}
        syncState="local"
        activeGenome={GENOME}
        activeEcosystem={BIOME}
        activeGeneration={5}
        lineageNodes={SAMPLE_NODES}
        activeRunId="r1"
        activeNodeId="n2b"
        onSaveEntry={onSaveEntry}
        onRenameEntry={onRenameEntry}
        onDeleteEntry={onDeleteEntry}
        onLoadSpecimen={onLoadSpecimen}
        onRewindToNode={onRewindToNode}
        onClose={onClose}
      />,
    );

    // Save current champion
    fireEvent.change(screen.getByLabelText('Specimen name'), { target: { value: 'Deep Scout' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Champion' }));
    await waitFor(() => expect(onSaveEntry).toHaveBeenCalledTimes(1));

    // Rename saved specimen
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    fireEvent.change(screen.getByLabelText('Rename specimen'), { target: { value: 'Trench Scout' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onRenameEntry).toHaveBeenCalledWith('v1', 'Trench Scout'));

    // Two-step delete
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Delete' }));
    await waitFor(() => expect(onDeleteEntry).toHaveBeenCalledWith('v1'));

    // Biomorph Land tab: 9 cells (8 neighbors + 1 center), click a neighbor to walk
    fireEvent.click(screen.getByRole('tab', { name: /Biomorph Land/i }));
    expect(document.querySelectorAll('.morpho-cell')).toHaveLength(9);
    const neighborBtn = document.querySelectorAll('button.morpho-cell')[0]!;
    fireEvent.click(neighborBtn);
    expect(screen.getByText(/Step 1 · Center/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Step Back' }));
    expect(screen.getByText(/Step 0 · Center/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load into Lab' }));
    expect(onLoadSpecimen).toHaveBeenCalledTimes(1);

    // Phylogeny Tree tab: click branch point node & rewind
    fireEvent.click(screen.getByRole('tab', { name: /Phylogeny Tree/i }));
    expect(screen.getByText(/1 branch/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Generation 1, fitness 58/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Rewind Here' }));
    expect(onRewindToNode).toHaveBeenCalledWith(SAMPLE_NODES[1]);

    // Terrarium tab: renders canvas and pause/resume toggle
    fireEvent.click(screen.getByRole('tab', { name: /Terrarium/i }));
    expect(screen.getByRole('img', { name: /Ambient terrarium displaying/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();

    // Escape closes modal
    onClose.mockClear();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
