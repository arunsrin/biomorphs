import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../data/apiClient';
import { createGenesisGenome, createSeededRng, encodeDna } from '../domain';
import * as canvasModule from './canvas';
import { ShareImportModal } from './ShareImportModal';

const BIOME = {
  terrain: 'murky-swamp' as const,
  climate: 'oxygen-surge' as const,
  threat: 'apex-stalkers' as const,
};

describe('ShareImportModal', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    vi.restoreAllMocks();
  });

  it('exports Base64 DNA for guests, validates invalid DNA imports, and imports valid DNA', () => {
    const genome = createGenesisGenome(createSeededRng(7));
    const onClose = vi.fn();
    const onImportGenome = vi.fn();

    render(
      <ShareImportModal
        genome={genome}
        ecosystem={BIOME}
        generation={3}
        user={null}
        onClose={onClose}
        onImportGenome={onImportGenome}
      />,
    );

    expect(screen.getByLabelText('Base64 DNA Code')).toHaveValue(encodeDna(genome));
    expect(screen.getByText(/Sign in to save this specimen/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Import DNA' }));
    const input = screen.getByLabelText('Paste Base64 DNA Code');
    fireEvent.change(input, { target: { value: '%%%not-base64%%%' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/not valid Base64/i);
    expect(screen.getByRole('button', { name: 'Load into Breeding Lab' })).toBeDisabled();

    const imported = createGenesisGenome(createSeededRng(99));
    fireEvent.change(input, { target: { value: encodeDna(imported) } });
    expect(screen.getByText('Valid DNA detected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load into Breeding Lab' }));

    expect(onImportGenome).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('saves specimen, uploads PNG snapshot to R2, and shows public /s/<slug> share link when signed in', async () => {
    const genome = createGenesisGenome(createSeededRng(11));
    const baseRecord = {
      id: 'spec-1',
      name: 'Swamp Hero',
      genome,
      biome: BIOME,
      generation: 5,
      fitness: 82,
      parentSpecimenId: null,
      shareSlug: 'abc1234567',
      isPublic: true,
      hasSnapshot: false,
      snapshotUrl: null,
      shareUrl: '/s/abc1234567',
      createdAt: 1,
      updatedAt: 1,
    };

    const createSpy = vi
      .spyOn(apiClient, 'createSpecimen')
      .mockResolvedValue({ specimen: baseRecord });
    const exportSpy = vi
      .spyOn(canvasModule, 'exportBiomorphPngBlob')
      .mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    const uploadSpy = vi.spyOn(apiClient, 'uploadSpecimenSnapshot').mockResolvedValue({
      specimen: { ...baseRecord, hasSnapshot: true, snapshotUrl: '/api/share/abc1234567/image' },
    });

    render(
      <ShareImportModal
        genome={genome}
        ecosystem={BIOME}
        generation={5}
        user={{ id: 'u1', username: 'alice', displayName: 'Alice', createdAt: 1 }}
        onClose={vi.fn()}
        onImportGenome={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText('Specimen Name'), { target: { value: 'Swamp Hero' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save & Create Share Link' }));

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /\/s\/abc1234567/i })).toBeInTheDocument();
    });
    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ name: 'Swamp Hero', isPublic: true }));
    expect(exportSpy).toHaveBeenCalledTimes(1);
    expect(uploadSpy).toHaveBeenCalledWith('spec-1', expect.any(Blob));
    expect(screen.getByText('Preview snapshot saved.')).toBeInTheDocument();
    expect(screen.getByLabelText('Specimen Name')).toBeDisabled();
  });

  it('traps Tab focus, closes on Escape, and handles snapshot upload failure gracefully', async () => {
    const genome = createGenesisGenome(createSeededRng(17));
    const onClose = vi.fn();
    vi.spyOn(apiClient, 'createSpecimen').mockResolvedValue({
      specimen: {
        id: 'spec-2',
        name: 'Fallback Hero',
        genome,
        biome: BIOME,
        generation: 2,
        fitness: 70,
        parentSpecimenId: null,
        shareSlug: 'fall123456',
        isPublic: true,
        hasSnapshot: false,
        snapshotUrl: null,
        shareUrl: '/s/fall123456',
        createdAt: 1,
        updatedAt: 1,
      },
    });
    vi.spyOn(canvasModule, 'exportBiomorphPngBlob').mockRejectedValue(new Error('Canvas blocked'));

    render(
      <ShareImportModal
        genome={genome}
        ecosystem={BIOME}
        generation={2}
        user={{ id: 'u1', username: 'alice', displayName: 'Alice', createdAt: 1 }}
        onClose={onClose}
        onImportGenome={vi.fn()}
      />,
    );

    const closeBtn = screen.getByRole('button', { name: 'Close' });
    expect(closeBtn).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Save & Create Share Link' })).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(closeBtn).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Save & Create Share Link' }));
    await waitFor(() => {
      expect(
        screen.getByText(/preview snapshot could not be uploaded/i),
      ).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
