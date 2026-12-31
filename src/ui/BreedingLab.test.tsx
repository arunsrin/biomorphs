import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../data/apiClient';
import { clearCodexSnapshot, loadCodexSnapshot, saveCodexSnapshot } from '../data/codexStorage';
import { clearDailySnapshot, loadDailySnapshot, saveDailySnapshot } from '../data/dailyStorage';
import { clearSeenFieldNotes, saveSeenFieldNoteIds } from '../data/fieldNotesStorage';
import { clearGuestLineage, loadGuestLineage, saveGuestLineage } from '../data/lineageStorage';
import { clearVaultSnapshot } from '../data/vaultStorage';
import { createGenesisGenome, createSeededRng } from '../domain';
import * as canvasModule from './canvas';
import { BreedingLab } from './BreedingLab';

describe('BreedingLab', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    localStorage.clear();
    clearGuestLineage();
    clearSeenFieldNotes();
    clearCodexSnapshot();
    clearDailySnapshot();
    clearVaultSnapshot();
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

  it('persists lineage locally across remount and supports rewind + branching', () => {
    const { unmount } = render(<BreedingLab />);

    fireEvent.click(screen.getByRole('button', { name: /Select Offspring A/i }));
    fireEvent.click(screen.getByRole('button', { name: /Select Offspring B/i }));
    expect(screen.getByText('3 generations recorded')).toBeInTheDocument();

    // Unmount and remount — guest lineage restores at Generation 2
    unmount();
    render(<BreedingLab />);
    expect(screen.getByRole('heading', { name: /Generation 2/i })).toBeInTheDocument();
    expect(screen.getByText('3 generations recorded')).toBeInTheDocument();

    // Rewind to Generation 0 and branch via Offspring B
    fireEvent.click(screen.getByRole('button', { name: /Rewind to Generation 0/i }));
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Select Offspring B/i }));
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Rewind to Generation 0.*branch point/i }),
    ).toBeInTheDocument();
  });

  it('merges guest lineage into account on login and syncs subsequent generations', async () => {
    const syncSpy = vi
      .spyOn(apiClient, 'syncLineage')
      .mockImplementation(async (nodes) => ({ mergedCount: nodes.length, nodes }));

    const { rerender } = render(<BreedingLab user={null} />);
    expect(screen.getByText('Saved on device')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Select Offspring A/i }));
    expect(syncSpy).not.toHaveBeenCalled();

    // User signs in -> local guest nodes merge upward
    rerender(
      <BreedingLab
        user={{ id: 'u1', username: 'darwin_42', displayName: 'Charles', createdAt: 1 }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Synced to account')).toBeInTheDocument();
    });
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(syncSpy.mock.calls[0]?.[0]).toHaveLength(2);

    // Subsequent breed pushes newly created node
    fireEvent.click(screen.getByRole('button', { name: /Select Offspring B/i }));
    await waitFor(() => {
      expect(syncSpy).toHaveBeenCalledTimes(2);
    });
    expect(syncSpy.mock.calls[1]?.[0]).toHaveLength(1);
  });

  it('retries all unacked ancestors when initial login sync fails and user keeps breeding', async () => {
    const syncSpy = vi
      .spyOn(apiClient, 'syncLineage')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockImplementation(async (nodes) => ({ mergedCount: nodes.length, nodes }));

    const { rerender } = render(<BreedingLab user={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Select Offspring A/i }));

    rerender(
      <BreedingLab
        user={{ id: 'u1', username: 'darwin_42', displayName: 'Charles', createdAt: 1 }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Saved on device · sync paused')).toBeInTheDocument();
    });
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(syncSpy.mock.calls[0]?.[0]).toHaveLength(2);

    // Next breed retries Gen 0, Gen 1, AND Gen 2 together so no child is orphaned
    fireEvent.click(screen.getByRole('button', { name: /Select Offspring B/i }));
    await waitFor(() => {
      expect(screen.getByText('Synced to account')).toBeInTheDocument();
    });
    expect(syncSpy).toHaveBeenCalledTimes(2);
    expect(syncSpy.mock.calls[1]?.[0]).toHaveLength(3);
  });

  it('restores cloud lineage on a fresh untouched device when signing in', async () => {
    const biome = {
      terrain: 'murky-swamp' as const,
      climate: 'oxygen-surge' as const,
      threat: 'apex-stalkers' as const,
    };
    const remoteNodes = [
      {
        id: 'cloud_g0',
        runId: 'cloud_run',
        parentNodeId: null,
        generation: 0,
        genome: createGenesisGenome(createSeededRng(10)),
        biome,
        fitness: 50,
        createdAt: 1000,
      },
      {
        id: 'cloud_g1',
        runId: 'cloud_run',
        parentNodeId: 'cloud_g0',
        generation: 1,
        genome: createGenesisGenome(createSeededRng(20)),
        biome,
        fitness: 78,
        createdAt: 2000,
      },
    ];
    const syncSpy = vi
      .spyOn(apiClient, 'syncLineage')
      .mockResolvedValue({ mergedCount: 0, nodes: remoteNodes });

    const { rerender } = render(<BreedingLab user={null} />);
    rerender(
      <BreedingLab
        user={{ id: 'u1', username: 'darwin_42', displayName: 'Charles', createdAt: 1 }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();
      expect(loadGuestLineage()?.ownerUserId).toBe('u1');
    });
    expect(syncSpy).toHaveBeenCalledWith([]);
    expect(screen.getByText(/Loaded Generation 1 from your account/i)).toBeInTheDocument();
  });

  it('isolates account lineages across logout and hides account cache from guests', async () => {
    const biome = {
      terrain: 'murky-swamp' as const,
      climate: 'oxygen-surge' as const,
      threat: 'apex-stalkers' as const,
    };
    saveGuestLineage({
      activeRunId: 'run_a',
      activeNodeId: 'node_a5',
      ownerUserId: 'user_a',
      nodes: [
        {
          id: 'node_a5',
          runId: 'run_a',
          parentNodeId: null,
          generation: 5,
          genome: createGenesisGenome(createSeededRng(55)),
          biome,
          fitness: 88,
          createdAt: 5000,
        },
      ],
    });

    const syncSpy = vi
      .spyOn(apiClient, 'syncLineage')
      .mockImplementation(async (nodes) => ({ mergedCount: nodes.length, nodes }));

    // Guest mount must NOT display User A's cached Generation 5 specimen
    const { rerender } = render(<BreedingLab user={null} />);
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();

    // User A signs in, breeds a generation, and signs out
    rerender(
      <BreedingLab user={{ id: 'user_a', username: 'alice', displayName: 'Alice', createdAt: 1 }} />,
    );
    await waitFor(() => expect(screen.getByText('Synced to account')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Select Offspring A/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();
    });
    await waitFor(() => expect(syncSpy).toHaveBeenCalledTimes(2));

    rerender(<BreedingLab user={null} />);
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();
    expect(loadGuestLineage()).toBeNull();

    // User B signs in — must NOT receive any of User A's nodes
    syncSpy.mockClear();
    rerender(
      <BreedingLab user={{ id: 'user_b', username: 'bob', displayName: 'Bob', createdAt: 2 }} />,
    );
    await waitFor(() => expect(syncSpy).toHaveBeenCalledTimes(1));
    expect(syncSpy.mock.calls[0]?.[0]).toEqual([]);
  });

  it('renders d6 mutation die badges on both duel cards and keeps normal rolls calm', async () => {
    const domain = await import('../domain');
    const baseGenome = createGenesisGenome(createSeededRng(77));
    vi.spyOn(domain, 'mutateGenomeWithRoll').mockImplementation(() => ({
      genome: baseGenome,
      roll: { die: 3, outcome: 'normal' },
    }));

    render(<BreedingLab />);

    expect(screen.getAllByLabelText('Mutation die rolled 3')).toHaveLength(2);
    expect(screen.queryByText('CRITICAL BREAKTHROUGH!')).not.toBeInTheDocument();
    expect(screen.queryByText('WILD MUTATION')).not.toBeInTheDocument();
    expect(screen.queryByText('COPY ERROR')).not.toBeInTheDocument();
  });

  it('renders CRITICAL BREAKTHROUGH, WILD MUTATION, and COPY ERROR callouts, announces them, and keeps cards selectable', async () => {
    const domain = await import('../domain');
    const biome = {
      terrain: 'murky-swamp' as const,
      climate: 'oxygen-surge' as const,
      threat: 'apex-stalkers' as const,
    };
    const parent = createGenesisGenome(createSeededRng(20261227));
    const parentScore = domain.calculateFitness(parent, biome).score;

    // Craft a high-fitness offspring (delta > 0) and a low-fitness offspring (delta <= 0)
    const highCandidate = {
      ...parent,
      segments: Array.from({ length: 4 }, () => ({ width: 24, height: 26, yOffset: 0 })),
      limbPairs: [
        { length1: 24, length2: 22, angle1: -0.3, angle2: 0.4, thickness: 5, tipType: 'pad' as const },
        { length1: 24, length2: 22, angle1: -0.5, angle2: 0.3, thickness: 5, tipType: 'pad' as const },
        { length1: 24, length2: 22, angle1: -0.2, angle2: 0.5, thickness: 5, tipType: 'pad' as const },
      ],
      headApparatus: 'mandibles' as const,
      serrations: true,
      glowIntensity: 0.1,
      eyeCount: 4 as const,
      antennaLength: 32,
      asymmetry: 0,
      allometricGradient: 0,
    };
    const lowCandidate = {
      ...parent,
      segments: [{ width: 10, height: 10, yOffset: 0 }],
      limbPairs: [
        { length1: 8, length2: 8, angle1: 0, angle2: 0, thickness: 2, tipType: 'taper' as const },
      ],
      headApparatus: 'none' as const,
      serrations: false,
      glowIntensity: 0.95,
      asymmetry: 0.65,
      antennaCount: 0,
      eyeCount: 1 as const,
    };

    expect(domain.calculateFitness(highCandidate, biome).score).toBeGreaterThan(parentScore);
    expect(domain.calculateFitness(lowCandidate, biome).score).toBeLessThanOrEqual(parentScore);

    let call = 0;
    vi.spyOn(domain, 'mutateGenomeWithRoll').mockImplementation(() => {
      call += 1;
      if (call === 1) return { genome: highCandidate, roll: { die: 6, outcome: 'critical-leap' } };
      if (call === 2) return { genome: lowCandidate, roll: { die: 1, outcome: 'critical-miss' } };
      if (call === 3) return { genome: lowCandidate, roll: { die: 6, outcome: 'critical-leap' } };
      return { genome: parent, roll: { die: 4, outcome: 'normal' } };
    });

    render(<BreedingLab />);

    expect(screen.getByText('CRITICAL BREAKTHROUGH!')).toBeInTheDocument();
    expect(screen.getByText('COPY ERROR')).toBeInTheDocument();
    expect(screen.getByLabelText('Mutation die rolled 6 (Natural 6 — 2× gene leap)')).toBeInTheDocument();
    expect(screen.getByLabelText('Mutation die rolled 1 (Natural 1 — copy error)')).toBeInTheDocument();
    const bursts = document.querySelectorAll('.duel-burst');
    expect(bursts).toHaveLength(2);
    bursts.forEach((b) => expect(b).toHaveAttribute('aria-hidden', 'true'));

    // Critical miss card remains fully selectable
    fireEvent.click(screen.getByRole('button', { name: /Select Offspring B/i }));

    // Next pair (calls 3 & 4) shows WILD MUTATION (Nat 6 with delta <= 0) and announces it
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();
    expect(screen.getByText('WILD MUTATION')).toBeInTheDocument();
    const liveRegion = document.querySelector('[aria-live="polite"]');
    expect(liveRegion?.textContent).toMatch(/Offspring A rolled Natural 6: WILD MUTATION/i);
  });

  it('triggers a contextual Field Note toast on breeding and opens the Trait Why? Inspector & Journal', () => {
    render(<BreedingLab />);

    expect(screen.getByRole('button', { name: /Field Notes \(0\/9\)/i })).toBeInTheDocument();

    // Selecting an offspring triggers the first unseen contextual Field Note
    fireEvent.click(screen.getByRole('button', { name: /Select Offspring A/i }));
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Field Notes \(1\/9\)/i })).toBeInTheDocument();

    // Dismissing hides the toast cleanly
    fireEvent.click(screen.getByRole('button', { name: /Dismiss field note/i }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    // Opening Trait Why? via Offspring A button
    fireEvent.click(screen.getByRole('button', { name: /Inspect why Offspring A scored/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Why\? · Offspring A/i)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Opening Field Notes via 'F' shortcut and verifying count persists
    fireEvent.keyDown(window, { key: 'f' });
    expect(screen.getByText('Field Notes Journal')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // Opening Trait Why? via '?' shortcut
    fireEvent.keyDown(window, { key: '?' });
    expect(screen.getByText(/Why\? · Champion Gen 1/i)).toBeInTheDocument();
  });

  it('opens Species Codex via button and C shortcut, and syncs unlocks per account on login/logout', async () => {
    vi.spyOn(apiClient, 'syncLineage').mockImplementation(async (nodes) => ({
      mergedCount: nodes.length,
      nodes,
    }));
    const codexSyncSpy = vi
      .spyOn(apiClient, 'syncCodex')
      .mockImplementation(async (unlocks) => ({
        mergedCount: unlocks.length,
        unlocks: [
          ...unlocks,
          { entryId: 'concept:convergent-evolution', unlockedAt: 1700000000000 },
        ],
      }));

    const { rerender } = render(<BreedingLab user={null} />);

    // Guest opens Codex via 'C' shortcut
    fireEvent.keyDown(window, { key: 'c' });
    const guestDialog = screen.getByRole('dialog');
    expect(within(guestDialog).getByRole('heading', { name: 'Species Codex' })).toBeInTheDocument();
    expect(within(guestDialog).getByText('Saved on device')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Sign in as User A -> merges guest unlocks upward and pulls cloud Convergent Evolution
    rerender(
      <BreedingLab
        user={{ id: 'codex_a', username: 'alice', displayName: 'Alice', createdAt: 1 }}
      />,
    );

    await waitFor(() => {
      expect(codexSyncSpy).toHaveBeenCalled();
    });
    fireEvent.click(screen.getByRole('button', { name: /Codex \(/i }));
    const syncedDialog = screen.getByRole('dialog');
    await waitFor(() => {
      expect(within(syncedDialog).getByText('Synced to account')).toBeInTheDocument();
    });
    expect(within(syncedDialog).getByText('Convergent Evolution')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // Logout clears account-owned cloud unlocks
    rerender(<BreedingLab user={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Codex \(/i }));
    const logoutDialog = screen.getByRole('dialog');
    expect(within(logoutDialog).getByText('Saved on device')).toBeInTheDocument();
    expect(within(logoutDialog).queryByText('Convergent Evolution')).not.toBeInTheDocument();
  });

  it('preserves cached account Codex unlocks across reload before auth resolves', async () => {
    saveCodexSnapshot({
      ownerUserId: 'codex_reload',
      unlocks: [{ entryId: 'mouthpart:proboscis', unlockedAt: 1700000000000 }],
    });
    vi.spyOn(apiClient, 'syncLineage').mockImplementation(async (nodes) => ({
      mergedCount: nodes.length,
      nodes,
    }));
    const codexSyncSpy = vi.spyOn(apiClient, 'syncCodex').mockImplementation(async (unlocks) => ({
      mergedCount: unlocks.length,
      unlocks,
    }));

    // Initial unauthenticated hydration must NOT overwrite User A's cached offline unlock
    const { rerender } = render(<BreedingLab user={null} />);
    expect(loadCodexSnapshot()?.ownerUserId).toBe('codex_reload');
    expect(loadCodexSnapshot()?.unlocks.map((u) => u.entryId)).toContain('mouthpart:proboscis');

    // Once /api/auth/me resolves to codex_reload, the offline unlock syncs upward
    rerender(
      <BreedingLab
        user={{ id: 'codex_reload', username: 'maya', displayName: 'Maya', createdAt: 1 }}
      />,
    );

    await waitFor(() => {
      expect(codexSyncSpy).toHaveBeenCalled();
    });
    const pushedIds = codexSyncSpy.mock.calls.flatMap((c) => c[0].map((u) => u.entryId));
    expect(pushedIds).toContain('mouthpart:proboscis');
  });

  it('does not leak User A seen Field Notes or convergent runs into User B on account switch', async () => {
    const biome = {
      terrain: 'murky-swamp' as const,
      climate: 'oxygen-surge' as const,
      threat: 'apex-stalkers' as const,
    };
    const genome = createGenesisGenome(createSeededRng(33));
    saveGuestLineage({
      ownerUserId: 'user_a',
      activeRunId: 'run_2',
      activeNodeId: 'n2',
      nodes: [
        {
          id: 'n1',
          runId: 'run_1',
          parentNodeId: null,
          generation: 1,
          genome,
          biome,
          fitness: 82,
          createdAt: 1000,
        },
        {
          id: 'n2',
          runId: 'run_2',
          parentNodeId: null,
          generation: 1,
          genome,
          biome,
          fitness: 85,
          createdAt: 2000,
        },
      ],
    });
    saveSeenFieldNoteIds(new Set(['blind-mutation']));

    vi.spyOn(apiClient, 'syncLineage').mockImplementation(async (nodes) => ({
      mergedCount: nodes.length,
      nodes,
    }));
    const codexSyncSpy = vi.spyOn(apiClient, 'syncCodex').mockImplementation(async (unlocks) => ({
      mergedCount: unlocks.length,
      unlocks,
    }));

    const { rerender } = render(
      <BreedingLab
        user={{ id: 'user_a', username: 'alice', displayName: 'Alice', createdAt: 1 }}
      />,
    );
    await waitFor(() => expect(codexSyncSpy).toHaveBeenCalled());

    codexSyncSpy.mockClear();
    rerender(
      <BreedingLab user={{ id: 'user_b', username: 'bob', displayName: 'Bob', createdAt: 2 }} />,
    );
    await waitFor(() => expect(codexSyncSpy).toHaveBeenCalled());

    const userBPushedIds = codexSyncSpy.mock.calls.flatMap((c) => c[0].map((u) => u.entryId));
    expect(userBPushedIds).not.toContain('concept:blind-mutation');
    expect(userBPushedIds).not.toContain('concept:convergent-evolution');
  });

  it('opens Daily Expedition via D shortcut, launches a seeded run, tracks progress, and preserves account cache across reload', async () => {
    vi.spyOn(apiClient, 'getDailyLeaderboard').mockResolvedValue({
      dateUtc: '2026-12-28',
      entries: [],
    });
    vi.spyOn(apiClient, 'syncLineage').mockImplementation(async (nodes) => ({
      mergedCount: nodes.length,
      nodes,
    }));
    vi.spyOn(apiClient, 'syncCodex').mockImplementation(async (unlocks) => ({
      mergedCount: unlocks.length,
      unlocks,
    }));
    const dailySyncSpy = vi.spyOn(apiClient, 'syncDaily').mockImplementation(async (records) => ({
      mergedCount: records.length,
      records,
    }));

    // Pre-seed cached account daily progress before /api/auth/me resolves
    saveDailySnapshot({
      ownerUserId: 'daily_u1',
      records: [
        {
          dateUtc: '2026-12-27',
          biomeSeed: 'daily-2026-12-27',
          bestFitness: 92,
          generationsUsed: 8,
          completedAt: 1700000000000,
        },
      ],
    });

    const { rerender } = render(<BreedingLab user={null} />);
    expect(loadDailySnapshot()?.ownerUserId).toBe('daily_u1');

    // Open Daily modal via 'D' shortcut and start today's expedition
    fireEvent.keyDown(window, { key: 'd' });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Daily Expedition' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Start Daily Expedition/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/Daily Goal \d+\+/i)).toBeInTheDocument();

    // Sign in as daily_u1 -> pushes cached offline record upward
    rerender(
      <BreedingLab
        user={{ id: 'daily_u1', username: 'elena', displayName: 'Elena', createdAt: 1 }}
      />,
    );
    await waitFor(() => expect(dailySyncSpy).toHaveBeenCalled());
    const syncedDates = dailySyncSpy.mock.calls.flatMap((c) => c[0].map((r) => r.dateUtc));
    expect(syncedDates).toContain('2026-12-27');
  });

  it('clears active daily expedition on New Genesis and across UTC midnight rollover', () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 28, 23, 59, 0));
    vi.spyOn(apiClient, 'getDailyLeaderboard').mockResolvedValue({
      dateUtc: '2026-12-28',
      entries: [],
    });

    try {
      render(<BreedingLab user={null} />);

      // Start Dec 28 expedition
      fireEvent.keyDown(window, { key: 'd' });
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Start Daily Expedition/i }));
      expect(screen.getByText(/Daily Goal \d+\+/i)).toBeInTheDocument();

      // New Genesis immediately clears the active expedition badge
      fireEvent.click(screen.getByRole('button', { name: /New Genesis/i }));
      expect(screen.queryByText(/Daily Goal \d+\+/i)).not.toBeInTheDocument();

      // Restart Dec 28 expedition, then advance past UTC midnight to Dec 29
      fireEvent.keyDown(window, { key: 'd' });
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Start Daily Expedition/i }));
      expect(screen.getByText(/Daily Goal \d+\+/i)).toBeInTheDocument();

      vi.setSystemTime(Date.UTC(2026, 11, 29, 0, 2, 0));
      // Selecting an offspring triggers re-render on Dec 29; Dec 28's run must NOT credit Dec 29
      fireEvent.click(screen.getByRole('button', { name: /Select Offspring A/i }));
      expect(screen.queryByText(/Daily Goal \d+\+/i)).not.toBeInTheDocument();
      const saved = loadDailySnapshot();
      expect(saved?.records.some((r) => r.dateUtc === '2026-12-29')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens Cryo-Vault via V shortcut and saves active champion locally', async () => {
    render(<BreedingLab user={null} />);
    fireEvent.keyDown(window, { key: 'v' });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: /Cryo-Vault & Biomorph Land/i })).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('Specimen name'), {
      target: { value: 'Founder Alpha' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Champion' }));

    await waitFor(() => {
      expect(within(dialog).getByText('Founder Alpha')).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Vault \(1\)/i })).toBeInTheDocument();
  });

  it('locks traits and applies targeted mutagens, then clears and pauses them during Daily Expeditions', () => {
    vi.spyOn(apiClient, 'getDailyLeaderboard').mockResolvedValue({
      dateUtc: '2026-12-31',
      entries: [],
    });
    render(<BreedingLab user={null} />);

    fireEvent.click(screen.getByRole('button', { name: 'Body' }));
    fireEvent.click(screen.getByRole('button', { name: 'Head' }));
    expect(screen.getByText('Mild spillover')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Mutagen'), { target: { value: 'hox-pulse' } });
    expect(screen.getByLabelText('Mutagen')).toHaveValue('hox-pulse');

    // Starting a Daily Expedition clears and pauses pins/mutagens for fair competition
    fireEvent.keyDown(window, { key: 'd' });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Start Daily Expedition/i }));
    expect(screen.getByText(/Natural drift active during Daily Expeditions/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Mutagen')).toBeDisabled();
    expect(screen.getByLabelText('Mutagen')).toHaveValue('none');
    expect(screen.getByRole('button', { name: 'Body' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Body' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Head' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Head' })).toHaveAttribute('aria-pressed', 'false');
  });
});
