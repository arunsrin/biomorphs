import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateFitness, createGenesisGenome, createSeededRng, type FieldNoteId } from '../domain';
import { TraitInspectorModal } from './TraitInspectorModal';

describe('TraitInspectorModal', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const biome = {
    terrain: 'murky-swamp' as const,
    climate: 'oxygen-surge' as const,
    threat: 'apex-stalkers' as const,
  };

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    vi.restoreAllMocks();
  });

  it('renders grouped trait explanations, highlights selected factor, toggles to Field Notes, and closes on Escape', () => {
    const genome = {
      ...createGenesisGenome(createSeededRng(12)),
      serrations: true,
      headApparatus: 'mandibles' as const,
    };
    const fitness = calculateFitness(genome, biome);
    const highlightedId = fitness.pros[0]?.id ?? null;
    const onClose = vi.fn();
    const seenNoteIds = new Set<FieldNoteId>(['blind-mutation', 'genetic-drift']);

    render(
      <TraitInspectorModal
        specimenLabel="Champion Gen 2"
        genome={genome}
        ecosystem={biome}
        fitness={fitness}
        highlightedFactorId={highlightedId}
        seenNoteIds={seenNoteIds}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Why\? · Champion Gen 2/i)).toBeInTheDocument();
    expect(screen.getByText(/Developmental Genes & Body Plan/i)).toBeInTheDocument();
    if (highlightedId) {
      expect(document.querySelector('.inspector-factor-item.is-highlighted')).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('tab', { name: /Field Notes \(2\/9\)/i }));
    expect(screen.getByText('Field Notes Journal')).toBeInTheDocument();
    expect(screen.getByText('Blind Mutation')).toBeInTheDocument();
    expect(screen.getByText('Genetic Drift')).toBeInTheDocument();
    expect(screen.getAllByText('Locked').length).toBe(7);
    const cards = Array.from(document.querySelectorAll('.field-note-card'));
    expect(cards[0]).toHaveClass('is-unlocked');
    expect(cards[1]).toHaveClass('is-unlocked');
    expect(cards[2]).toHaveClass('is-locked');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
