import { useEffect, useRef, useState } from 'react';
import { apiClient, type AuthUser, type HealthResponse } from './data/apiClient';
import { AuthModal } from './ui/AuthModal';
import { BreedingLab } from './ui/BreedingLab';
import './App.css';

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

        <div className="topbar-status" aria-label="Backend status">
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

      <BreedingLab shortcutsDisabled={authOpen} />

      {authOpen && (
        <AuthModal onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthenticated} />
      )}
    </main>
  );
}

export default App;
