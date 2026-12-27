import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../data/apiClient';
import { createGenesisGenome, createSeededRng, encodeDna } from '../domain';
import { SharedSpecimenView } from './SharedSpecimenView';

const BIOME = {
  terrain: 'abyssal-trench' as const,
  climate: 'pitch-darkness' as const,
  threat: 'airborne-hunters' as const,
};

describe('SharedSpecimenView', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    vi.restoreAllMocks();
  });

  it('renders public specimen details and launches Biosphere or Breeding Lab import', async () => {
    const genome = createGenesisGenome(createSeededRng(33));
    vi.spyOn(apiClient, 'getPublicSpecimen').mockResolvedValue({
      specimen: {
        name: 'Trench Whisperer',
        creatorUsername: 'darwin_42',
        creatorDisplayName: 'Charles',
        genome,
        biome: BIOME,
        generation: 9,
        fitness: 88,
        shareSlug: 'trench1234',
        dna: encodeDna(genome),
        hasSnapshot: true,
        snapshotUrl: '/api/share/trench1234/image',
        createdAt: 1000,
      },
    });

    const onOpenInLab = vi.fn();
    const onEnterBiosphere = vi.fn();

    render(
      <SharedSpecimenView
        slug="trench1234"
        onGoHome={vi.fn()}
        onOpenInLab={onOpenInLab}
        onEnterBiosphere={onEnterBiosphere}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Trench Whisperer' })).toBeInTheDocument();
    });
    expect(screen.getByText(/@darwin_42/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open high-res snapshot/i })).toHaveAttribute(
      'href',
      '/api/share/trench1234/image',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open in Breeding Lab' }));
    expect(onOpenInLab).toHaveBeenCalledWith(genome, BIOME);

    fireEvent.click(screen.getByRole('button', { name: 'Enter Biosphere' }));
    expect(onEnterBiosphere).toHaveBeenCalledWith(genome, BIOME, 9);
  });

  it('renders friendly not-found view when share link is private or missing', async () => {
    vi.spyOn(apiClient, 'getPublicSpecimen').mockRejectedValue(new Error('Specimen not found.'));
    const onGoHome = vi.fn();

    render(
      <SharedSpecimenView
        slug="missing123"
        onGoHome={onGoHome}
        onOpenInLab={vi.fn()}
        onEnterBiosphere={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Specimen Not Found' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Play Biomorphs' }));
    expect(onGoHome).toHaveBeenCalledTimes(1);
  });
});
