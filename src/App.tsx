import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, type AuthUser } from './data/apiClient';
import { AuthModal } from './ui/AuthModal';
import { BiosphereView } from './ui/BiosphereView';
import { BreedingLab, type BiosphereLaunchConfig } from './ui/BreedingLab';
import './App.css';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [biosphereLaunch, setBiosphereLaunch] = useState<BiosphereLaunchConfig | null>(null);
  const authVersionRef = useRef(0);

  const handleBackToLab = useCallback(() => {
    setBiosphereLaunch(null);
  }, []);

  useEffect(() => {
    let active = true;
    const initialAuthVersion = authVersionRef.current;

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

  const inBiosphere = biosphereLaunch !== null;

  return (
    <main className="app-shell">
      <div inert={inBiosphere} aria-hidden={inBiosphere || undefined}>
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

        <BreedingLab
          shortcutsDisabled={authOpen || inBiosphere}
          user={user}
          onEnterBiosphere={setBiosphereLaunch}
        />
      </div>

      {biosphereLaunch && (
        <BiosphereView
          genome={biosphereLaunch.genome}
          ecosystem={biosphereLaunch.ecosystem}
          generation={biosphereLaunch.generation}
          onBackToLab={handleBackToLab}
        />
      )}

      {authOpen && (
        <AuthModal onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthenticated} />
      )}
    </main>
  );
}

export default App;
