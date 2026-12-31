import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFreeDefaultEntitlementRepository,
  createGenesisGenome,
  createInMemoryEntitlementRepository,
  createSeededRng,
  DEFAULT_COSMETIC_CONFIG,
  SUPPORTER_COSMETICS_ENTITLEMENT,
} from '../domain';
import { CosmeticsModal } from './CosmeticsModal';

describe('CosmeticsModal', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
  });

  it('allows previewing supporter styles while disabling Apply when unentitled', () => {
    const genome = createGenesisGenome(createSeededRng(7));
    const onApply = vi.fn();
    const onClose = vi.fn();

    render(
      <CosmeticsModal
        genome={genome}
        generation={3}
        activeConfig={DEFAULT_COSMETIC_CONFIG}
        entitlements={createFreeDefaultEntitlementRepository()}
        onApply={onApply}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('button', { name: 'Apply Style' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Iridescent/i }));
    expect(screen.getByText(/Previewing optional supporter style/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply Style' })).toBeDisabled();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
  });

  it('enables Apply and passes selected config when entitled', () => {
    const genome = createGenesisGenome(createSeededRng(9));
    const onApply = vi.fn();
    const onClose = vi.fn();

    render(
      <CosmeticsModal
        genome={genome}
        generation={5}
        activeConfig={DEFAULT_COSMETIC_CONFIG}
        entitlements={createInMemoryEntitlementRepository([SUPPORTER_COSMETICS_ENTITLEMENT])}
        onApply={onApply}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Crystalline/i }));
    fireEvent.click(screen.getByRole('button', { name: /Parchment Atlas/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply Style' }));

    expect(onApply).toHaveBeenCalledWith({
      style: 'crystalline',
      backdrop: 'parchment-atlas',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
