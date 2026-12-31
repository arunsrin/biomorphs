import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFreeDefaultEntitlementRepository,
  createGenesisGenome,
  createSeededRng,
  DEFAULT_COSMETIC_CONFIG,
} from '../domain';
import { PosterStudioModal } from './PosterStudioModal';

describe('PosterStudioModal', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const origToBlob = HTMLCanvasElement.prototype.toBlob;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    HTMLCanvasElement.prototype.toBlob = origToBlob;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('switches templates/resolutions, enforces supporter preview gating, and closes on Escape', () => {
    const genome = createGenesisGenome(createSeededRng(19));
    const onClose = vi.fn();

    render(
      <PosterStudioModal
        genome={genome}
        ecosystem={{
          terrain: 'murky-swamp',
          climate: 'oxygen-surge',
          threat: 'apex-stalkers',
        }}
        generation={4}
        lineage={[{ generation: 0, genome, fitness: 70 }]}
        initialCosmetics={DEFAULT_COSMETIC_CONFIG}
        entitlements={createFreeDefaultEntitlementRepository()}
        onClose={onClose}
      />,
    );

    expect(screen.getByText('Output: 1024 × 1280 px PNG')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Lineage Poster (4:3)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Print Hi-Res (2×)' }));
    expect(screen.getByText('Output: 2560 × 1920 px PNG')).toBeInTheDocument();

    // Locked preview backdrop disables export cleanly
    fireEvent.change(screen.getByLabelText('Poster backdrop'), {
      target: { value: 'parchment-atlas' },
    });
    expect(screen.getByText(/Previewing optional supporter style/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download PNG' })).toBeDisabled();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('saves framed poster to Cloud Vault when signed in', async () => {
    const genome = createGenesisGenome(createSeededRng(21));
    const grad = { addColorStop: vi.fn() };
    const noop = vi.fn();
    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '',
      textAlign: 'start',
      save: noop,
      restore: noop,
      clearRect: noop,
      fillRect: noop,
      strokeRect: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      setTransform: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      ellipse: noop,
      arc: noop,
      clip: noop,
      fill: noop,
      stroke: noop,
      fillText: noop,
      measureText: (t: string) => ({ width: t.length * 8 }),
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
    } as unknown as CanvasRenderingContext2D;
    HTMLCanvasElement.prototype.getContext = vi.fn(() => mockCtx) as unknown as typeof origGetContext;
    HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => {
      cb(new Blob(['png'], { type: 'image/png' }));
    }) as unknown as typeof origToBlob;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/specimens')) {
        return new Response(JSON.stringify({ specimen: { id: 'sp-99' } }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/specimens/sp-99/snapshot')) {
        return new Response(JSON.stringify({ specimen: { id: 'sp-99', hasSnapshot: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <PosterStudioModal
        genome={genome}
        ecosystem={{
          terrain: 'murky-swamp',
          climate: 'oxygen-surge',
          threat: 'apex-stalkers',
        }}
        generation={6}
        lineage={[{ generation: 0, genome, fitness: 75 }]}
        initialCosmetics={DEFAULT_COSMETIC_CONFIG}
        user={{ id: 'u1', username: 'darwin', displayName: 'Charles', createdAt: 1 }}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save to Cloud Vault' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Saved .* plate to Cloud Vault/i);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/specimens/sp-99/snapshot',
      expect.objectContaining({ method: 'PUT' }),
    );
  });
});
