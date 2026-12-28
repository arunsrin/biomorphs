import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  createGenesisGenome,
  createSeededRng,
  type EcosystemConfig,
} from '../domain';
import type { VaultEntry } from '../data/vaultTypes';
import { CrossoverPanel } from './CrossoverPanel';

const BIOME: EcosystemConfig = {
  terrain: 'murky-swamp',
  climate: 'oxygen-surge',
  threat: 'apex-stalkers',
};

const ENTRIES: VaultEntry[] = [
  {
    id: 'v-a',
    name: 'Alpha Runner',
    genome: { ...createGenesisGenome(createSeededRng(10)), headApparatus: 'fangs' },
    biome: BIOME,
    generation: 3,
    fitness: 70,
    parentSpecimenId: null,
    shareUrl: null,
    localOnly: true,
    createdAt: 1000,
    updatedAt: 1000,
  },
  {
    id: 'v-b',
    name: 'Beta Glider',
    genome: { ...createGenesisGenome(createSeededRng(20)), headApparatus: 'proboscis' },
    biome: BIOME,
    generation: 5,
    fitness: 74,
    parentSpecimenId: null,
    shareUrl: null,
    localOnly: true,
    createdAt: 2000,
    updatedAt: 2000,
  },
];

describe('CrossoverPanel', () => {
  it('cross-breeds two saved Cryo-Vault specimens, previews trait inheritance, saves, and loads', async () => {
    const onSaveHybrid = vi.fn().mockResolvedValue({
      ok: true,
      entry: { ...ENTRIES[0]!, id: 'v-hyb', name: 'Alpha × Beta F1' },
    });
    const onLoadHybrid = vi.fn();
    const onStatus = vi.fn();

    render(
      <CrossoverPanel
        entries={ENTRIES}
        activeGenome={ENTRIES[0]!.genome}
        activeEcosystem={BIOME}
        activeGeneration={4}
        busy={false}
        onSaveHybrid={onSaveHybrid}
        onLoadHybrid={onLoadHybrid}
        onStatus={onStatus}
      />,
    );

    expect(screen.getByLabelText('Choose Parent A')).toHaveValue('v-a');
    expect(screen.getByLabelText('Choose Parent B')).toHaveValue('v-b');
    expect(document.querySelectorAll('.cross-litter-card')).toHaveLength(4);
    expect(screen.getByLabelText('Trait inheritance preview')).toBeInTheDocument();

    // Force Head & Armor to inherit from Parent B -> reflects immediately in preview
    const headGroup = screen.getByRole('group', { name: 'Head & Armor inheritance rule' });
    fireEvent.click(headGroup.querySelectorAll('button')[2]!); // 'B'
    expect(screen.getByText(/Head & Armor ← Parent B/i)).toBeInTheDocument();

    // Select sibling #2, save to vault, and load into lab
    fireEvent.click(document.querySelectorAll('.cross-litter-card')[1]!);
    expect(screen.getByText(/F1 Hybrid #2 · G6/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save Hybrid to Vault' }));
    await waitFor(() => expect(onSaveHybrid).toHaveBeenCalledTimes(1));
    expect(onSaveHybrid.mock.calls[0]![0].generation).toBe(6);
    expect(onSaveHybrid.mock.calls[0]![0].parentSpecimenId).toBe('v-a');

    fireEvent.click(screen.getByRole('button', { name: 'Load into Lab' }));
    expect(onLoadHybrid).toHaveBeenCalledTimes(1);
  });
});
