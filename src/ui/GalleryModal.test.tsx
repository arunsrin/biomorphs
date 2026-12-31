import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGenesisGenome, createSeededRng, encodeDna } from '../domain';
import type { PublicSpecimen } from '../data/specimenTypes';
import { GalleryModal } from './GalleryModal';

function makeSpecimen(slug: string, name: string, overrides: Partial<PublicSpecimen> = {}): PublicSpecimen {
  const genome = createGenesisGenome(createSeededRng(101));
  return {
    name,
    creatorUsername: 'darwin',
    creatorDisplayName: 'Charles',
    genome,
    biome: { terrain: 'murky-swamp', climate: 'oxygen-surge', threat: 'apex-stalkers' },
    generation: 6,
    fitness: 91,
    shareSlug: slug,
    dna: encodeDna(genome),
    hasSnapshot: false,
    snapshotUrl: null,
    createdAt: 1000,
    ...overrides,
  };
}

describe('GalleryModal', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    vi.unstubAllGlobals();
  });

  it('loads public specimens, supports sort/terrain/search filtering, pagination, and actions', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.searchParams.get('offset') === '2') {
        return new Response(
          JSON.stringify({
            specimens: [makeSpecimen('second22', 'Marsh Hopper', { fitness: 75 })],
            total: 3,
            hasMore: false,
            nextOffset: 3,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          specimens: [
            makeSpecimen('first111', 'Apex Stalker', {
              hasSnapshot: true,
              snapshotUrl: '/api/share/first111/image',
            }),
          ],
          total: 3,
          hasMore: true,
          // Simulates 1 corrupt row skipped server-side so nextOffset (2) > specimens.length (1)
          nextOffset: 2,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const onClose = vi.fn();
    const onInspectSlug = vi.fn();
    const onOpenInLab = vi.fn();
    const onEnterBiosphere = vi.fn();

    render(
      <GalleryModal
        onClose={onClose}
        onInspectSlug={onInspectSlug}
        onOpenInLab={onOpenInLab}
        onEnterBiosphere={onEnterBiosphere}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Apex Stalker')).toBeInTheDocument();
    });

    expect(screen.getByRole('heading', { name: 'Specimen Gallery (3)' })).toBeInTheDocument();
    // Broken snapshot gracefully falls back to procedural canvas
    const img = screen.getByRole('img', { name: /Apex Stalker, evolved by @darwin/i });
    fireEvent.error(img);
    expect(screen.queryByRole('img', { name: /Apex Stalker, evolved by @darwin/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Inspect' }));
    expect(onInspectSlug).toHaveBeenCalledWith('first111');

    fireEvent.click(screen.getByRole('button', { name: 'Open Lab' }));
    expect(onOpenInLab).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Biosphere' }));
    expect(onEnterBiosphere).toHaveBeenCalledTimes(1);

    // Load more uses server nextOffset=2 (not specimens.length=1)
    fireEvent.click(screen.getByRole('button', { name: /Load more \(1 left\)/i }));
    await waitFor(() => {
      expect(screen.getByText('Marsh Hopper')).toBeInTheDocument();
    });

    // Sort, terrain filter, and search trigger fresh query params
    fireEvent.click(screen.getByRole('tab', { name: 'Top Fitness' }));
    fireEvent.change(screen.getByLabelText('Filter by terrain'), {
      target: { value: 'basalt-crags' },
    });
    fireEvent.change(screen.getByLabelText('Search gallery specimens'), {
      target: { value: 'darwin' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([u]) => String(u));
      expect(
        urls.some(
          (u) =>
            u.includes('sort=fitness') &&
            u.includes('terrain=basalt-crags') &&
            u.includes('q=darwin'),
        ),
      ).toBe(true);
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows empty state and retryable error state', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Gallery offline' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ specimens: [], total: 0, hasMore: false, nextOffset: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <GalleryModal
        onClose={vi.fn()}
        onInspectSlug={vi.fn()}
        onOpenInLab={vi.fn()}
        onEnterBiosphere={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Gallery offline');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByText(/No public specimens yet/i)).toBeInTheDocument();
    });
  });
});
