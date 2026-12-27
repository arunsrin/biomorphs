import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

describe('App walking skeleton & AuthModal', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof origGetContext;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/api/health')) {
          return new Response(
            JSON.stringify({
              ok: true,
              service: 'biomorphs',
              db: 'connected',
              r2: 'bound',
              timestamp: '2026-12-27T00:00:00.000Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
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
        return new Response(JSON.stringify({ user: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    vi.unstubAllGlobals();
  });

  it('renders guest header and live Worker/D1/R2 status badges', async () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Biomorphs' })).toBeInTheDocument();
    expect(screen.getByText('Playing as guest')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Worker: ready')).toBeInTheDocument();
      expect(screen.getByText('D1: connected')).toBeInTheDocument();
      expect(screen.getByText('R2: bound')).toBeInTheDocument();
    });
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
    await screen.findByText('Worker: ready');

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
});
