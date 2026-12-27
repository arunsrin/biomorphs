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

    // Pause / Resume via button and Space (outside buttons)
    const pauseBtn = screen.getByRole('button', { name: 'Pause' });
    fireEvent.click(pauseBtn);
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();

    // Space while a button is focused MUST NOT toggle pause
    const resumeBtn = screen.getByRole('button', { name: 'Resume' });
    resumeBtn.focus();
    fireEvent.keyDown(resumeBtn, { key: ' ' });
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();

    // Space on the arena resumes simulation
    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();

    // Escape returns to Breeding Lab
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onBackToLab).toHaveBeenCalledTimes(1);
  });

  it('initializes createBiosphere once and stops stepping while paused', () => {
    const createSpy = vi.spyOn(domain, 'createBiosphere');
    const stepSpy = vi.spyOn(domain, 'stepBiosphere');
    const genome = domain.createGenesisGenome(domain.createSeededRng(15));

    const { unmount } = render(
      <BiosphereView
        genome={genome}
        ecosystem={SWAMP}
        generation={0}
        onBackToLab={vi.fn()}
      />,
    );
    expect(createSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    act(() => {
      rafCallback?.(performance.now() + 200);
      rafCallback?.(performance.now() + 400);
    });
    expect(stepSpy).not.toHaveBeenCalled();
    expect(createSpy).toHaveBeenCalledTimes(1);

    unmount();
    expect(window.cancelAnimationFrame).toHaveBeenCalled();
  });

  it('sets manual steering target on primary pointer down/move and ignores right clicks', () => {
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

    // Right click ignored
    const rightEv = new Event('pointerdown', { bubbles: true });
    Object.assign(rightEv, { clientX: 200, clientY: 200, button: 2, pointerType: 'mouse', pointerId: 1 });
    fireEvent(canvas, rightEv);
    expect(setTargetSpy).not.toHaveBeenCalled();

    // Primary drag updates steering target until matching pointerId releases
    const downEv = new Event('pointerdown', { bubbles: true });
    Object.assign(downEv, { clientX: 600, clientY: 350, button: 0, pointerType: 'mouse', pointerId: 7 });
    fireEvent(canvas, downEv);
    expect(setTargetSpy).toHaveBeenCalledTimes(1);
    expect(setTargetSpy.mock.calls[0]?.[1]).toEqual({ x: 600, y: 350 });

    const moveOther = new Event('pointermove', { bubbles: true });
    Object.assign(moveOther, { clientX: 100, clientY: 100, pointerId: 9 });
    fireEvent(canvas, moveOther);
    expect(setTargetSpy).toHaveBeenCalledTimes(1);

    const moveSame = new Event('pointermove', { bubbles: true });
    Object.assign(moveSame, { clientX: 720, clientY: 400, pointerId: 7 });
    fireEvent(canvas, moveSame);
    expect(setTargetSpy).toHaveBeenCalledTimes(2);
    expect(setTargetSpy.mock.calls[1]?.[1]).toEqual({ x: 720, y: 400 });

    const upEv = new Event('pointerup', { bubbles: true });
    Object.assign(upEv, { pointerId: 7 });
    fireEvent(canvas, upEv);
    const moveAfterUp = new Event('pointermove', { bubbles: true });
    Object.assign(moveAfterUp, { clientX: 800, clientY: 450, pointerId: 7 });
    fireEvent(canvas, moveAfterUp);
    expect(setTargetSpy).toHaveBeenCalledTimes(2);
  });

  it('shows Extinction Debrief modal with focus trap, ignores speed shortcuts while extinct, and restarts cleanly', () => {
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

    // Focus lands on Try Again and wraps Tab/Shift+Tab inside modal
    const tryAgainBtn = screen.getByRole('button', { name: 'Try Again' });
    const returnBtn = screen.getByRole('button', { name: 'Return to Breeding Lab' });
    expect(tryAgainBtn).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(returnBtn).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(tryAgainBtn).toHaveFocus();

    // Speed shortcuts ignored while extinct
    fireEvent.keyDown(window, { key: '3' });
    expect(screen.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true');

    stepSpy.mockRestore();
    fireEvent.click(tryAgainBtn);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
