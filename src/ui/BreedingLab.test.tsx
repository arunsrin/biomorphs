import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BreedingLab } from './BreedingLab';

describe('BreedingLab', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    vi.restoreAllMocks();
  });

  it('renders biome selector, champion strip, and two side-by-side offspring duel cards', () => {
    render(<BreedingLab />);

    expect(screen.getByText(/150 Biome Combinations/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Terrain')).toHaveValue('murky-swamp');
    expect(screen.getByLabelText('Climate')).toHaveValue('oxygen-surge');
    expect(screen.getByLabelText('Threat')).toHaveValue('apex-stalkers');

    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Offspring A' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Offspring B' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Select Offspring A/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Select Offspring B/i })).toBeInTheDocument();
  });

  it('advances generation when selecting Offspring A or B and resets on New Genesis', () => {
    render(<BreedingLab />);

    fireEvent.click(screen.getByRole('button', { name: /Select Offspring A/i }));
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Select Offspring B/i }));
    expect(screen.getByRole('heading', { name: /Generation 2/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /New Genesis/i }));
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();
  });

  it('re-evaluates biome axes and supports randomizing the biome', () => {
    render(<BreedingLab />);

    fireEvent.change(screen.getByLabelText('Terrain'), { target: { value: 'abyssal-trench' } });
    fireEvent.change(screen.getByLabelText('Climate'), { target: { value: 'pitch-darkness' } });
    fireEvent.change(screen.getByLabelText('Threat'), { target: { value: 'airborne-hunters' } });

    expect(
      screen.getByRole('heading', { name: /Abyssal Trench · Pitch Darkness · Airborne Hunters/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Randomize Biome/i }));
    expect(screen.getByLabelText('Terrain')).toBeInTheDocument();
  });

  it('toggles mutation intensity via buttons and keyboard shortcuts', () => {
    render(<BreedingLab />);

    const moderateBtn = screen.getByRole('button', { name: /Moderate/i });
    const subtleBtn = screen.getByRole('button', { name: /Subtle/i });
    const radicalBtn = screen.getByRole('button', { name: /Radical/i });

    expect(moderateBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(radicalBtn);
    expect(radicalBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(window, { key: 'q' });
    expect(subtleBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(window, { key: 'w' });
    expect(moderateBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(window, { key: 'e' });
    expect(radicalBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('handles 1/2/ArrowLeft/ArrowRight/R/G shortcuts and ignores them when disabled or in form controls', () => {
    const { rerender } = render(<BreedingLab />);

    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByRole('heading', { name: /Generation 2/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'g' });
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();

    // Ignored when focused inside a <select>
    const terrainSelect = screen.getByLabelText('Terrain');
    fireEvent.keyDown(terrainSelect, { key: '1' });
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();

    // Ignored when modal/overlay disables shortcuts
    rerender(<BreedingLab shortcutsDisabled />);
    fireEvent.keyDown(window, { key: '2' });
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();

    // Ignored when modifier key is held
    rerender(<BreedingLab />);
    fireEvent.keyDown(window, { key: '1', metaKey: true });
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();
  });
});
