import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGenesisGenome, createSeededRng } from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';

function createStubContext(): CanvasRenderingContext2D {
  const grad = { addColorStop: vi.fn() };
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    save: vi.fn(),
    restore: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    ellipse: vi.fn(),
    arc: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    createLinearGradient: vi.fn(() => grad),
    createRadialGradient: vi.fn(() => grad),
  } as unknown as CanvasRenderingContext2D;
}

describe('BiomorphCanvas', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  let rafCallbacks: FrameRequestCallback[] = [];
  let cancelRafSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    rafCallbacks = [];
    HTMLCanvasElement.prototype.getContext = vi.fn(() => createStubContext()) as unknown as typeof origGetContext;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    cancelRafSpy = vi.fn();
    vi.stubGlobal('cancelAnimationFrame', cancelRafSpy);
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders HiDPI canvas without starting a frame loop when idle', () => {
    const genome = createGenesisGenome(createSeededRng(10));
    render(<BiomorphCanvas genome={genome} width={120} height={120} />);

    const canvas = screen.getByRole('img') as HTMLCanvasElement;
    expect(canvas.width).toBe(240);
    expect(canvas.height).toBe(240);
    expect(canvas.getAttribute('aria-label')).toContain(`${genome.segments.length} segments`);
    expect(rafCallbacks).toHaveLength(0);
  });

  it('draws synchronously, starts requestAnimationFrame, and cleans up when animated', () => {
    const stub = createStubContext();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => stub) as unknown as typeof origGetContext;
    const genome = createGenesisGenome(createSeededRng(11));
    const { unmount } = render(
      <BiomorphCanvas genome={genome} width={200} height={200} animated label="Animated specimen" />,
    );

    expect(screen.getByRole('img', { name: 'Animated specimen' })).toBeInTheDocument();
    expect(stub.clearRect).toHaveBeenCalledTimes(1);
    expect(rafCallbacks).toHaveLength(1);

    unmount();
    expect(cancelRafSpy).toHaveBeenCalledWith(1);
  });

  it('respects prefers-reduced-motion and skips the animation loop', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true })),
    );
    const genome = createGenesisGenome(createSeededRng(12));
    render(<BiomorphCanvas genome={genome} width={200} height={200} animated />);

    expect(rafCallbacks).toHaveLength(0);
  });
});
