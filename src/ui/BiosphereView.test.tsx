import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as domain from '../domain';
import { BiosphereView } from './BiosphereView';

const SWAMP: domain.EcosystemConfig = {
  terrain: 'murky-swamp',
  climate: 'oxygen-surge',
  threat: 'apex-stalkers',
};

describe('BiosphereView', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const origRaf = window.requestAnimationFrame;
  const origCancelRaf = window.cancelAnimationFrame;
  let rafCallback: FrameRequestCallback | null = null;

  beforeEach(() => {
    rafCallback = null;
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
    window.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      rafCallback = cb;
      return 1;
    });
    window.cancelAnimationFrame = vi.fn();
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCancelRaf;
    vi.restoreAllMocks();
  });

  it('renders HUD controls, vitals bars, biome title, and handles speed, pause, and Escape', () => {
    const onBackToLab = vi.fn();
    const genome = domain.createGenesisGenome(domain.createSeededRng(10));

    render(
      <BiosphereView
        genome={genome}
        ecosystem={SWAMP}
        generation={4}
        onBackToLab={onBackToLab}
      />,
    );

    expect(screen.getByText(/Gen 4/i)).toBeInTheDocument();
    expect(screen.getByText(/Murky Swamp · Oxygen Surge · Apex Stalkers/i)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Health' })).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('progressbar', { name: 'Energy' })).toHaveAttribute('aria-valuenow', '100');

    // Speed toggles via buttons and keys
    const speed2 = screen.getByRole('button', { name: '2×' });
    const speed3 = screen.getByRole('button', { name: '3×' });
    fireEvent.click(speed2);
    expect(speed2).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: '3' });
    expect(speed3).toHaveAttribute('aria-pressed', 'true');

    // Pause / Resume via button and Space
    const pauseBtn = screen.getByRole('button', { name: 'Pause' });
    fireEvent.click(pauseBtn);
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.getByRole('button', { name: 'Pause' })).toHaveAttribute('aria-pressed', 'false');

    // Escape returns to Breeding Lab
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onBackToLab).toHaveBeenCalledTimes(1);
  });

  it('sets manual steering target on canvas pointer down', () => {
    const setTargetSpy = vi.spyOn(domain, 'setBiosphereTarget');
    const genome = domain.createGenesisGenome(domain.createSeededRng(12));

    render(
      <BiosphereView
        genome={genome}
        ecosystem={SWAMP}
        generation={1}
        onBackToLab={vi.fn()}
      />,
    );

    const canvas = screen.getByLabelText(/Interactive biosphere arena/i);
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1200,
      height: 700,
      right: 1200,
      bottom: 700,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const ev = new Event('pointerdown', { bubbles: true });
    Object.assign(ev, { clientX: 600, clientY: 350, button: 0, pointerType: 'mouse' });
    fireEvent(canvas, ev);
    expect(setTargetSpy).toHaveBeenCalledTimes(1);
    expect(setTargetSpy.mock.calls[0]?.[1]).toEqual({ x: 600, y: 350 });
  });

  it('shows Extinction Debrief modal when lineage ends and restarts cleanly on Try Again', () => {
    const genome = domain.createGenesisGenome(domain.createSeededRng(21));
    const onBackToLab = vi.fn();

    // Force immediate extinction on first simulation step
    const stepSpy = vi.spyOn(domain, 'stepBiosphere').mockImplementation((prev) => ({
      ...prev,
      status: 'extinct',
      time: 14.2,
      player: {
        ...prev.player,
        stats: {
          ...prev.player.stats,
          alive: false,
          health: 0,
          energy: 0,
          causeOfDeath: 'starvation',
        },
      },
      debrief: {
        cause: 'starvation',
        headline: 'Metabolic Exhaustion',
        summary: 'Survived 14.2s · Ate 3 prey.',
        survivedSeconds: 14.2,
        peakFitness: 62,
        preyEaten: 3,
        rivalsDefeated: 0,
        predatorsRepelled: 1,
        finalEnergy: 0,
        finalHealth: 0,
        dominantPros: ['Buoyant Grip'],
        dominantCons: ['Heavy Metabolic Load'],
        adaptiveTip: 'Trim extra armor to save energy.',
      },
    }));

    render(
      <BiosphereView
        genome={genome}
        ecosystem={SWAMP}
        generation={2}
        onBackToLab={onBackToLab}
      />,
    );

    act(() => {
      rafCallback?.(performance.now() + 50);
    });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Metabolic Exhaustion')).toBeInTheDocument();
    expect(screen.getByText(/Trim extra armor to save energy/i)).toBeInTheDocument();
    expect(screen.getByText('+ Buoyant Grip')).toBeInTheDocument();
    expect(screen.getByText('− Heavy Metabolic Load')).toBeInTheDocument();

    stepSpy.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
