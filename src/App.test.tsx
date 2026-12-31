import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearGuestLineage } from './data/lineageStorage';
import { resetSoundEngineForTests } from './data/soundEngine';
import { App } from './App';

describe('App & AuthModal', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    resetSoundEngineForTests();
    clearGuestLineage();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
    fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/auth/register')) {
        return new Response(
          JSON.stringify({
            user: {
              id: 'u1',
              username: 'darwin_42',
              displayName: 'Charles',
              createdAt: 1,
            },
            recoveryCode: 'BIO-ABCD-EFGH-JKLM',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/auth/logout')) {
        return new Response(JSON.stringify({ error: 'Network hiccup' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/lineage/sync')) {
        return new Response(JSON.stringify({ mergedCount: 0, nodes: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ user: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    window.history.pushState({}, '', '/');
    HTMLCanvasElement.prototype.getContext = origGetContext;
    vi.unstubAllGlobals();
  });

  it('renders clean game-focused header without backend status text or health polling', async () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Biomorphs' })).toBeInTheDocument();
    expect(screen.getByText('Playing as guest')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in \/ create account/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.anything());
    });

    expect(screen.queryByText(/Worker:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/D1:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/R2:/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Backend status')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/api/health'))).toBe(false);
  });

  it('toggles sound mute state via header button and persists preference', () => {
    render(<App />);

    const soundBtn = screen.getByRole('button', { name: /sound effects on — mute/i });
    expect(soundBtn).toHaveAttribute('aria-pressed', 'true');
    expect(soundBtn).toHaveTextContent('Sound');

    fireEvent.click(soundBtn);
    expect(soundBtn).toHaveAttribute('aria-pressed', 'false');
    expect(soundBtn).toHaveTextContent('Muted');
    expect(soundBtn).toHaveAccessibleName(/sound effects muted — turn on/i);
    expect(localStorage.getItem('biomorphs.sound.v1')).toBe('1');

    fireEvent.click(soundBtn);
    expect(soundBtn).toHaveAttribute('aria-pressed', 'true');
    expect(soundBtn).toHaveTextContent('Sound');
    expect(localStorage.getItem('biomorphs.sound.v1')).toBe('0');
  });

  it('marks user signed in even when recovery-code modal is closed via X, and surfaces logout errors', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /sign in \/ create account/i }));
    fireEvent.click(screen.getByRole('tab', { name: 'Create' }));
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'darwin_42' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'mount-improbable' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(screen.getByText('BIO-ABCD-EFGH-JKLM')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByText('Signed in as @darwin_42')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Network hiccup');
    });
    expect(screen.getByText('Signed in as @darwin_42')).toBeInTheDocument();
  });

  it('closes auth modal on Escape key and disables BreedingLab shortcuts while open', async () => {
    render(<App />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.anything());
    });

    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sign in \/ create account/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();
  });

  it('launches Living Biosphere from Breeding Lab, marks background inert, preserves lab state, and exits on Escape', async () => {
    render(<App />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.anything());
    });

    // Advance to Generation 1 before launching Biosphere
    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();

    // Launch via B shortcut
    fireEvent.keyDown(window, { key: 'b' });
    expect(screen.getByRole('region', { name: 'Living Biosphere simulation' })).toBeInTheDocument();
    expect(screen.getByText(/Living Biosphere · Gen 1/i)).toBeInTheDocument();

    // Background shell is inert while Biosphere is open
    const labButton = screen.getByRole('button', { name: /Enter Biosphere/i, hidden: true });
    expect(labButton.closest('[inert]')).not.toBeNull();

    // Speed shortcut '2' activates inside Biosphere without breeding in the lab
    fireEvent.keyDown(window, { key: '2' });
    expect(screen.getByRole('button', { name: '2×' })).toHaveAttribute('aria-pressed', 'true');

    // Escape exits cleanly and preserves Generation 1
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Living Biosphere simulation' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();
  });

  it('clears pendingImport after opening a shared specimen in Breeding Lab so remount preserves progress', async () => {
    const sharedGenome = (await import('./domain')).createGenesisGenome(
      (await import('./domain')).createSeededRng(77),
    );
    const dna = (await import('./domain')).encodeDna(sharedGenome);
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/share/shared9999')) {
        return new Response(
          JSON.stringify({
            specimen: {
              name: 'Shared Star',
              creatorUsername: 'darwin_42',
              creatorDisplayName: 'Charles',
              genome: sharedGenome,
              biome: { terrain: 'murky-swamp', climate: 'oxygen-surge', threat: 'apex-stalkers' },
              generation: 4,
              fitness: 77,
              shareSlug: 'shared9999',
              dna,
              hasSnapshot: false,
              snapshotUrl: null,
              createdAt: 1,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ user: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    window.history.pushState({}, '', '/s/shared9999');
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Shared Star' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Open in Breeding Lab' }));
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();

    // Breed to Gen 1, navigate back to /s/shared9999, then return home -> must stay at Gen 1
    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();

    act(() => {
      window.history.pushState({}, '', '/s/shared9999');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Shared Star' })).toBeInTheDocument();
    });

    act(() => {
      window.history.pushState({}, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('heading', { name: /Generation 1/i })).toBeInTheDocument();
  });

  it('opens Community Gallery from header, disables lab shortcuts while open, and surfaces OAuth errors cleanly', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/gallery')) {
        return new Response(
          JSON.stringify({ specimens: [], total: 0, hasMore: false, nextOffset: 0 }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }
      if (url.endsWith('/api/auth/providers')) {
        return new Response(JSON.stringify({ local: true, google: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ user: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    window.history.pushState({}, '', '/?auth_error=oauth_cancelled');
    render(<App />);

    expect(screen.getByRole('alert')).toHaveTextContent('Google sign-in was cancelled.');
    expect(window.location.search).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Gallery' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Specimen Gallery/i })).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Specimen Gallery/i })).not.toBeInTheDocument();

    // Google button appears when configured server-side
    fireEvent.click(screen.getByRole('button', { name: /sign in \/ create account/i }));
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
        'href',
        '/api/auth/google/start',
      );
    });
  });

  it('launches Wild Evolution via L shortcut, marks background inert, and exits cleanly on Escape', async () => {
    render(<App />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.anything());
    });

    fireEvent.keyDown(window, { key: 'l' });
    expect(
      screen.getByRole('region', { name: 'Wild Evolution natural selection simulation' }),
    ).toBeInTheDocument();

    const labButton = screen.getByRole('button', { name: /Wild Evolution/i, hidden: true });
    expect(labButton.closest('[inert]')).not.toBeNull();

    // Shortcut '1' inside Wild Evolution changes speed, not lab generation
    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(
      screen.queryByRole('region', { name: 'Wild Evolution natural selection simulation' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();
  });
});
