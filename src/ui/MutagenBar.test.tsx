import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MutagenBar } from './MutagenBar';

describe('MutagenBar', () => {
  it('toggles gene pins, enforces 3-pin cap, updates mutagen, and shows spillover badges', () => {
    const onTogglePin = vi.fn();
    const onChangeMutagen = vi.fn();

    const { rerender } = render(
      <MutagenBar
        pinnedGenes={['body', 'limbs']}
        mutagen="none"
        onTogglePin={onTogglePin}
        onChangeMutagen={onChangeMutagen}
      />,
    );

    expect(screen.getByText('Mild spillover')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Body/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Head/i })).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Head/i }));
    expect(onTogglePin).toHaveBeenCalledWith('head');

    fireEvent.change(screen.getByLabelText('Mutagen'), { target: { value: 'hox-pulse' } });
    expect(onChangeMutagen).toHaveBeenCalledWith('hox-pulse');

    // At 3/3 pins, unpinned loci disable while pinned loci stay unlockable
    rerender(
      <MutagenBar
        pinnedGenes={['body', 'limbs', 'head']}
        mutagen="hox-pulse"
        onTogglePin={onTogglePin}
        onChangeMutagen={onChangeMutagen}
      />,
    );
    expect(screen.getByText('High spillover')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Antennae/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Pigment/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Body/i })).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Body/i }));
    expect(onTogglePin).toHaveBeenLastCalledWith('body');

    rerender(
      <MutagenBar
        pinnedGenes={['body']}
        mutagen="none"
        onTogglePin={onTogglePin}
        onChangeMutagen={onChangeMutagen}
      />,
    );
    expect(screen.queryByText(/spillover/i)).toBeInTheDocument();
    expect(screen.queryByText('Mild spillover')).not.toBeInTheDocument();
    expect(screen.queryByText('High spillover')).not.toBeInTheDocument();
  });

  it('disables controls and displays reason when paused (e.g. during Daily Expedition)', () => {
    render(
      <MutagenBar
        pinnedGenes={[]}
        mutagen="none"
        disabled
        disabledReason="Natural drift active during Daily Expeditions."
        onTogglePin={vi.fn()}
        onChangeMutagen={vi.fn()}
      />,
    );

    expect(screen.getByText('Natural drift active during Daily Expeditions.')).toBeInTheDocument();
    expect(screen.getByLabelText('Mutagen')).toBeDisabled();
    expect(screen.getByRole('button', { name: /Body/i })).toBeDisabled();
  });
});
