import { useEffect, useRef, useState } from 'react';
import { apiClient, type AuthUser, type HealthResponse } from './data/apiClient';
import { AuthModal } from './ui/AuthModal';
import { RendererPreview } from './ui/RendererPreview';
import './App.css';

const MODULES = [
  {
    phase: 'Slice 1.2 – 2.1',
    title: 'Breeding Lab',
    description:
      'Blind mutation meets cumulative selection across 150 biome combinations with a 2-way offspring duel.',
  },
  {
    phase: 'Slice 2.3 – 2.4',
    title: 'Living Biosphere',
    description:
      'Guide evolved specimens through autonomous prey, predators, and rivals on a 60fps Canvas 2D arena.',
  },
  {
    phase: 'Slice 2.5 – 3.4',
    title: 'Cryo-Vault & Sharing',
    description:
      'Persist lineages in D1, host PNG snapshots in R2, and publish read-only /s/<slug> species links.',
  },
  {
    phase: 'Slice 3.1 – 3.5',
    title: 'Codex & Field Notes',
    description:
      'Unlock evolutionary concepts, daily biome expeditions, and the classic 1986 recursive tree exhibit.',
  },
];

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const authVersionRef = useRef(0);

  useEffect(() => {
    let active = true;
    const initialAuthVersion = authVersionRef.current;

    apiClient
      .health()
      .then((res) => {
        if (active) setHealth(res);
      })
      .catch(() => {
        if (active) setHealthError('API offline');
      });

    apiClient
      .me()
      .then((res) => {
        if (active && authVersionRef.current === initialAuthVersion) {
          setUser(res.user);
        }
      })
      .catch(() => {
        if (active && authVersionRef.current === initialAuthVersion) {
          setUser(null);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  function handleAuthenticated(nextUser: AuthUser) {
    authVersionRef.current += 1;
    setAuthError(null);
    setUser(nextUser);
  }

  async function handleLogout() {
    setAuthError(null);
    try {
      await apiClient.logout();
      authVersionRef.current += 1;
      setUser(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to sign out.');
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            🧬
          </span>
          <div>
            <h1 className="brand-title">Biomorphs</h1>
            <p className="brand-sub">The Evolutionary Watchmaker</p>
          </div>
        </div>

        <div className="topbar-actions">
          {user ? (
            <>
              <span className="user-pill">Signed in as @{user.username}</span>
              <button type="button" className="btn btn-ghost" onClick={handleLogout}>
                Sign out
              </button>
            </>
          ) : (
            <>
              <span className="user-pill">Playing as guest</span>
              <button type="button" className="btn btn-primary" onClick={() => setAuthOpen(true)}>
                Sign in / Create account
              </button>
            </>
          )}
        </div>
      </header>

      {authError && (
        <p className="auth-error" role="alert">
          {authError}
        </p>
      )}

      <section className="hero">
        <h2>Play immediately. Sync your lineages when you want.</h2>
        <p>
          Slice 1.1 walking skeleton is live: React 19 + Vite + modular CSS connected to a Hono
          Cloudflare Worker, D1 SQLite database, R2 asset bucket, and guest-first local accounts.
        </p>

        <div className="status-row" aria-label="Backend status">
          <span className={`badge ${health?.ok ? 'is-ok' : healthError ? 'is-err' : ''}`}>
            Worker: {health ? (health.ok ? 'ready' : 'degraded') : healthError ?? 'checking...'}
          </span>
          <span className={`badge ${health?.db === 'connected' ? 'is-ok' : ''}`}>
            D1: {health ? health.db : '—'}
          </span>
          <span className={`badge ${health?.r2 === 'bound' ? 'is-ok' : ''}`}>
            R2: {health ? health.r2 : '—'}
          </span>
        </div>
      </section>

      <RendererPreview />

      <section className="pillar-grid" aria-label="Upcoming modules">
        {MODULES.map((mod) => (
          <article key={mod.title} className="pillar-card">
            <span className="pillar-phase">{mod.phase}</span>
            <h3>{mod.title}</h3>
            <p>{mod.description}</p>
          </article>
        ))}
      </section>

      {authOpen && (
        <AuthModal onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthenticated} />
      )}
    </main>
  );
}

export default App;
