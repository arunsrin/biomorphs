import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGenesisGenome, createSeededRng } from '../domain';
import { WildEvolutionView } from './WildEvolutionView';

describe('WildEvolutionView', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
  });

  it('renders live controls, shifts biomes, switches speed/mutation, and invokes callbacks', () => {
    const genome = createGenesisGenome(createSeededRng(11));
    const ecosystem = {
      terrain: 'murky-swamp' as const,
      climate: 'oxygen-surge' as const,
      threat: 'apex-stalkers' as const,
    };
    const onBackToLab = vi.fn();
    const onSendToLab = vi.fn();
    const onEnterBiosphere = vi.fn();

    render(
      <WildEvolutionView
        initialGenome={genome}
        initialEcosystem={ecosystem}
        onBackToLab={onBackToLab}
        onSendToLab={onSendToLab}
        onEnterBiosphere={onEnterBiosphere}
      />,
    );

    expect(
      screen.getByRole('region', { name: 'Wild Evolution natural selection simulation' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/10 \/ 28/)).toBeInTheDocument();

    // Pause / Resume
    const pauseBtn = screen.getByRole('button', { name: 'Pause' });
    fireEvent.click(pauseBtn);
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveAttribute('aria-pressed', 'true');

    // Speed & Mutation rate toggles
    fireEvent.click(screen.getByRole('button', { name: '8×' }));
    expect(screen.getByRole('button', { name: '8×' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Radical' }));
    expect(screen.getByRole('button', { name: 'Radical' })).toHaveAttribute('aria-pressed', 'true');

    // Shift biome live updates heading & selection log
    fireEvent.change(screen.getByLabelText('Wild terrain'), {
      target: { value: 'glass-desert' },
    });
    expect(screen.getByRole('heading', { name: /Glass Desert/i })).toBeInTheDocument();

    // Send top survivor to Breeding Lab & Enter Biosphere
    fireEvent.click(screen.getByRole('button', { name: 'Send to Lab' }));
    expect(onSendToLab).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Biosphere' }));
    expect(onEnterBiosphere).toHaveBeenCalledTimes(1);

    // Modifier keys, repeat, and editable targets do not trigger speed/pause shortcuts
    fireEvent.keyDown(window, { key: '1', ctrlKey: true });
    expect(screen.getByRole('button', { name: '8×' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(screen.getByLabelText('Wild terrain'), { key: '1' });
    expect(screen.getByRole('button', { name: '8×' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: ' ', repeat: true });
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true');

    // Escape exits cleanly
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onBackToLab).toHaveBeenCalledTimes(1);
  });
});
