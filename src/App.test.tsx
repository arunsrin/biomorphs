import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

describe('App walking skeleton', () => {
  beforeEach(() => {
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
        return new Response(JSON.stringify({ user: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
  });

  afterEach(() => {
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
});
