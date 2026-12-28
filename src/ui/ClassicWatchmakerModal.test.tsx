import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createGenesisGenome, createSeededRng } from '../domain';
import { ClassicWatchmakerModal } from './ClassicWatchmakerModal';

describe('ClassicWatchmakerModal (1986 Watchmaker Exhibit)', () => {
  it('breeds generations via 3x3 litter, switches presets, adjusts 9 genes, and handles Escape/focus', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Open Exhibit';
    document.body.appendChild(opener);
    opener.focus();

    const onClose = vi.fn();
    const { unmount } = render(
      <ClassicWatchmakerModal
        modernGenome={createGenesisGenome(createSeededRng(99))}
        modernGeneration={4}
        modernFitness={76}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Gen 0 · 63 segments/i)).toBeInTheDocument();
    expect(document.querySelectorAll('.classic-cell')).toHaveLength(9);

    // Clicking a mutated child advances generation
    fireEvent.click(document.querySelectorAll('button.classic-cell')[0]!);
    expect(screen.getByText(/Gen 1/i)).toBeInTheDocument();

    // Switching preset resets generation to 0
    fireEvent.click(screen.getByRole('button', { name: 'Night Wing' }));
    expect(screen.getByRole('button', { name: 'Night Wing' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Gen 0/i)).toBeInTheDocument();

    // Adjusting Branch Order slider updates segment count (order 4 -> 15 segments)
    fireEvent.change(screen.getByRole('slider', { name: /Branch Order/i }), { target: { value: '4' } });
    expect(screen.getByText(/Gen 0 · 15 segments/i)).toBeInTheDocument();

    // Escape closes modal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    // Focus restores on unmount
    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
