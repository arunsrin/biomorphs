import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearGuestLineage } from './data/lineageStorage';
import { App } from './App';

describe('App & AuthModal', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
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

  it('launches Living Biosphere from Breeding Lab, disables lab shortcuts while active, and returns cleanly', async () => {
    render(<App />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.anything());
    });

    fireEvent.click(screen.getByRole('button', { name: /Enter Biosphere/i }));
    expect(screen.getByRole('region', { name: 'Living Biosphere simulation' })).toBeInTheDocument();

    // Speed shortcut '2' should activate speed inside Biosphere without breeding in the lab
    fireEvent.keyDown(window, { key: '2' });
    expect(screen.getByRole('button', { name: '2×' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: /← Lab/i }));
    expect(screen.queryByRole('region', { name: 'Living Biosphere simulation' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Generation 0/i })).toBeInTheDocument();
  });
});
