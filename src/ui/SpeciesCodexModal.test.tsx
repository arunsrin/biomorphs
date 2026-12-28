import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TOTAL_CODEX_ENTRIES } from '../domain';
import { SpeciesCodexModal } from './SpeciesCodexModal';

describe('SpeciesCodexModal', () => {
  it('displays completion progress, filters categories, sorts unlocked entries first, and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <SpeciesCodexModal
        unlocks={[
          { entryId: 'mouthpart:fangs', unlockedAt: 1700000000000 },
          { entryId: 'concept:convergent-evolution', unlockedAt: 1700000001000 },
        ]}
        syncState="synced"
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Synced to account')).toBeInTheDocument();
    const progressbar = screen.getByRole('progressbar', { name: /Species Codex completion/i });
    expect(progressbar).toHaveAttribute('aria-valuenow', '2');
    expect(progressbar).toHaveAttribute('aria-valuemax', String(TOTAL_CODEX_ENTRIES));

    const allCards = Array.from(document.querySelectorAll('.codex-card'));
    expect(allCards[0]).toHaveClass('is-unlocked');
    expect(allCards[1]).toHaveClass('is-unlocked');
    expect(allCards[2]).toHaveClass('is-locked');

    fireEvent.click(screen.getByRole('tab', { name: /Mouthparts/i }));
    expect(screen.getByText('Curved Fangs')).toBeInTheDocument();
    expect(screen.queryByText('Convergent Evolution')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
