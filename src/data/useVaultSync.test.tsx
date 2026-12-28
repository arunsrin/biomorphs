import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGenesisGenome, createSeededRng, type EcosystemConfig } from '../domain';
import { apiClient, type AuthUser } from './apiClient';
import { useVaultSync } from './useVaultSync';
import { clearVaultSnapshot, loadVaultSnapshot, saveVaultSnapshot } from './vaultStorage';

const BIOME: EcosystemConfig = {
  terrain: 'basalt-crags',
  climate: 'sub-zero-frost',
  threat: 'extreme-gravity',
};

const USER_A: AuthUser = { id: 'vault-u1', username: 'alice', displayName: 'Alice', createdAt: 1 };
const USER_B: AuthUser = { id: 'vault-u2', username: 'bob', displayName: 'Bob', createdAt: 2 };

describe('useVaultSync', () => {
  beforeEach(() => {
    clearVaultSnapshot();
  });

  afterEach(() => {
    clearVaultSnapshot();
    vi.restoreAllMocks();
  });

  it('saves, renames, and deletes guest specimens locally', async () => {
    const { result } = renderHook(() => useVaultSync({ user: null }));
    const genome = createGenesisGenome(createSeededRng(7));

    await act(async () => {
      const saved = await result.current.saveEntry({
        name: 'Frost Strider',
        genome,
        biome: BIOME,
        generation: 4,
      });
      expect(saved.ok).toBe(true);
    });

    expect(result.current.entries).toHaveLength(1);
    const id = result.current.entries[0]!.id;
    expect(result.current.entries[0]?.name).toBe('Frost Strider');
    expect(loadVaultSnapshot()?.entries).toHaveLength(1);

    await act(async () => {
      const renamed = await result.current.renameEntry(id, 'Glacier Runner');
      expect(renamed.ok).toBe(true);
    });
    expect(result.current.entries[0]?.name).toBe('Glacier Runner');

    await act(async () => {
      const deleted = await result.current.deleteEntry(id);
      expect(deleted.ok).toBe(true);
    });
    expect(result.current.entries).toHaveLength(0);
  });

  it('preserves cached account vault when initial sync fails and isolates across logout/switch', async () => {
    const genome = createGenesisGenome(createSeededRng(11));
    saveVaultSnapshot({
      ownerUserId: USER_A.id,
      entries: [
        {
          id: 'srv-1',
          name: 'Basalt Sentinel',
          genome,
          biome: BIOME,
          generation: 6,
          fitness: 78,
          parentSpecimenId: null,
          shareUrl: null,
          localOnly: false,
          createdAt: 1000,
          updatedAt: 1000,
        },
      ],
    });

    const listSpy = vi.spyOn(apiClient, 'listSpecimens').mockRejectedValueOnce(new Error('offline'));

    const { result, rerender } = renderHook(
      ({ user }: { user: AuthUser | null }) => useVaultSync({ user }),
      { initialProps: { user: USER_A as AuthUser | null } },
    );

    await waitFor(() => {
      expect(result.current.syncState).toBe('error');
    });
    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0]?.name).toBe('Basalt Sentinel');

    // Switch to USER_B -> clears USER_A entries cleanly
    listSpy.mockResolvedValueOnce({ specimens: [] });
    rerender({ user: USER_B });
    await waitFor(() => {
      expect(result.current.syncState).toBe('synced');
    });
    expect(result.current.entries).toHaveLength(0);

    // Logout -> resets cleanly to empty guest vault
    rerender({ user: null });
    expect(result.current.entries).toHaveLength(0);
    expect(result.current.syncState).toBe('local');
  });
});
