import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, type AuthUser } from './data/apiClient';
import { isSoundMuted, subscribeSoundMuted, toggleSoundMuted } from './data/soundEngine';
import type { BiomorphGenome, EcosystemConfig } from './domain';
import { AuthModal } from './ui/AuthModal';
import { BiosphereView } from './ui/BiosphereView';
import {
  BreedingLab,
  type BiosphereLaunchConfig,
  type ImportedSpecimenRequest,
} from './ui/BreedingLab';
import { SharedSpecimenView } from './ui/SharedSpecimenView';
import './App.css';

function parseShareSlug(pathname: string): string | null {
  const match = pathname.match(/^\/s\/([a-zA-Z0-9-]+)\/?$/);
  return match ? match[1]!.toLowerCase() : null;
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [soundMuted, setSoundMutedState] = useState<boolean>(() => isSoundMuted());
  const [shareSlug, setShareSlug] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parseShareSlug(window.location.pathname) : null,
  );
  const [pendingImport, setPendingImport] = useState<ImportedSpecimenRequest | null>(null);
  const [biosphereLaunch, setBiosphereLaunch] = useState<BiosphereLaunchConfig | null>(null);
  const authVersionRef = useRef(0);
  const importTokenRef = useRef(0);

  useEffect(() => subscribeSoundMuted(setSoundMutedState), []);

  const handleBackToLab = useCallback(() => {
    setBiosphereLaunch(null);
  }, []);

  const navigateHome = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setShareSlug(null);
  }, []);

  const handleOpenSharedInLab = useCallback(
    (genome: BiomorphGenome, biome: EcosystemConfig) => {
      importTokenRef.current += 1;
      setPendingImport({ genome, biome, token: importTokenRef.current });
      navigateHome();
    },
    [navigateHome],
  );

  const handlePendingImportConsumed = useCallback((token: number) => {
    setPendingImport((prev) => (prev?.token === token ? null : prev));
  }, []);

  const handleEnterSharedBiosphere = useCallback(
    (genome: BiomorphGenome, ecosystem: EcosystemConfig, generation: number) => {
      setBiosphereLaunch({ genome, ecosystem, generation });
    },
    [],
  );

  useEffect(() => {
    const onPopState = () => {
      setShareSlug(parseShareSlug(window.location.pathname));
      setBiosphereLaunch(null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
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
          <div className="brand" role={shareSlug ? 'button' : undefined} tabIndex={shareSlug ? 0 : undefined} onClick={shareSlug ? navigateHome : undefined} onKeyDown={shareSlug ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigateHome(); } } : undefined} style={shareSlug ? { cursor: 'pointer' } : undefined}>
            <span className="brand-mark" aria-hidden="true">
              🧬
            </span>
            <div>
              <h1 className="brand-title">Biomorphs</h1>
              <p className="brand-sub">The Evolutionary Watchmaker</p>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-ghost"
              aria-pressed={!soundMuted}
              aria-label={soundMuted ? 'Sound effects muted — turn on' : 'Sound effects on — mute'}
              onClick={() => toggleSoundMuted()}
            >
              <span aria-hidden="true">{soundMuted ? '🔇' : '🔊'}</span>
              {soundMuted ? 'Muted' : 'Sound'}
            </button>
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

        {shareSlug ? (
          <SharedSpecimenView
            slug={shareSlug}
            onGoHome={navigateHome}
            onOpenInLab={handleOpenSharedInLab}
            onEnterBiosphere={handleEnterSharedBiosphere}
          />
        ) : (
          <BreedingLab
            shortcutsDisabled={authOpen || inBiosphere}
            user={user}
            onEnterBiosphere={setBiosphereLaunch}
            onRequestAuth={() => setAuthOpen(true)}
            pendingImport={pendingImport}
            onPendingImportConsumed={handlePendingImportConsumed}
          />
        )}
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
