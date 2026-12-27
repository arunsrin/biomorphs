import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as canvasModule from './canvas';
import { BreedingLab } from './BreedingLab';

describe('BreedingLab', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    vi.useRealTimers();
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

  it('advances generation with live announcements and resets on New Genesis', () => {
    render(<BreedingLab />);

    fireEvent.click(screen.getByRole('button', { name: /Select Offspring A/i }));
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();
    expect(screen.getByText(/Generation 1 selected from Offspring A/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Select Offspring B/i }));
    expect(screen.getByRole('heading', { name: /Generation 2/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /New Genesis/i }));
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();
    expect(screen.getByText(/New Genesis specimen created at Generation 0 \(seed/i)).toBeInTheDocument();
  });

  it('re-evaluates fitness without resetting champion on biome changes and shifts biome on randomize', () => {
    render(<BreedingLab />);

    const initialChampionHeading = screen.getByRole('heading', { name: /Generation 0/i }).textContent;
    const initialBiomeHeading = screen.getByRole('heading', { name: /Murky Swamp/i }).textContent;

    fireEvent.change(screen.getByLabelText('Terrain'), { target: { value: 'abyssal-trench' } });
    fireEvent.change(screen.getByLabelText('Climate'), { target: { value: 'pitch-darkness' } });
    fireEvent.change(screen.getByLabelText('Threat'), { target: { value: 'airborne-hunters' } });

    expect(
      screen.getByRole('heading', { name: /Abyssal Trench · Pitch Darkness · Airborne Hunters/i }),
    ).toBeInTheDocument();
    // Champion stays at Gen 0 while score re-evaluates under new pressures
    const updatedChampionHeading = screen.getByRole('heading', { name: /Generation 0/i }).textContent;
    expect(updatedChampionHeading).not.toBe(initialChampionHeading);

    fireEvent.click(screen.getByRole('button', { name: /Randomize Biome/i }));
    const randomizedHeading = screen.getByRole('heading', { level: 2 }).textContent;
    expect(randomizedHeading).not.toBe(initialBiomeHeading);
    expect(randomizedHeading).not.toBe('Abyssal Trench · Pitch Darkness · Airborne Hunters');
  });

  it('toggles mutation intensity via buttons and Q/W/E shortcuts', () => {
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

  it('handles 1/2/ArrowLeft/ArrowRight/R/G shortcuts and guards repeat, inputs, modifiers, and disabled state', () => {
    const { rerender } = render(<BreedingLab />);

    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: '2' });
    expect(screen.getByRole('heading', { name: /Generation 2/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByRole('heading', { name: /Generation 3/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByRole('heading', { name: /Generation 4/i })).toBeInTheDocument();

    // Ignored on auto-repeat
    fireEvent.keyDown(window, { key: '1', repeat: true });
    expect(screen.getByRole('heading', { name: /Generation 4/i })).toBeInTheDocument();

    // R randomizes biome
    const beforeBiome = screen.getByRole('heading', { level: 2 }).textContent;
    fireEvent.keyDown(window, { key: 'r' });
    expect(screen.getByRole('heading', { level: 2 }).textContent).not.toBe(beforeBiome);

    // G resets to Gen 0
    fireEvent.keyDown(window, { key: 'g' });
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();

    // Ignored when focused inside a <select>
    fireEvent.keyDown(screen.getByLabelText('Terrain'), { key: '1' });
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

  it('exports a 1024x1024 PNG and revokes the object URL', async () => {
    const exportSpy = vi
      .spyOn(canvasModule, 'exportBiomorphPngBlob')
      .mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<BreedingLab />);
    fireEvent.click(screen.getByRole('button', { name: /Export PNG/i }));

    await waitFor(() => {
      expect(screen.getByText('Exported 1024×1024 PNG')).toBeInTheDocument();
    });
    expect(exportSpy).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ size: 1024 }));
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-url'), { timeout: 2000 });
  });
});
