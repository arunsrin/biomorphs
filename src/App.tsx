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
import { GalleryModal } from './ui/GalleryModal';
import { SharedSpecimenView } from './ui/SharedSpecimenView';
import { WildEvolutionView } from './ui/WildEvolutionView';
import './App.css';

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  oauth_cancelled: 'Google sign-in was cancelled.',
  oauth_state_invalid: 'Google sign-in expired or could not be verified. Please try again.',
  oauth_exchange_failed: 'Could not complete Google sign-in. Please try again.',
  oauth_profile_failed: 'Could not load your Google profile. Please try again.',
  oauth_email_unverified: 'Your Google account email must be verified to sign in.',
  oauth_link_session_invalid: 'Your session changed while linking Google. Please try again.',
  oauth_already_linked: 'That Google account is already linked to another Watchmaker account.',
  oauth_account_failed: 'Could not create your account right now. Please try again.',
};

function parseShareSlug(pathname: string): string | null {
  const match = pathname.match(/^\/s\/([a-zA-Z0-9-]+)\/?$/);
  return match ? match[1]!.toLowerCase() : null;
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [soundMuted, setSoundMutedState] = useState<boolean>(() => isSoundMuted());
  const [shareSlug, setShareSlug] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parseShareSlug(window.location.pathname) : null,
  );
  const [pendingImport, setPendingImport] = useState<ImportedSpecimenRequest | null>(null);
  const [biosphereLaunch, setBiosphereLaunch] = useState<BiosphereLaunchConfig | null>(null);
  const [wildLaunch, setWildLaunch] = useState<BiosphereLaunchConfig | null>(null);
  const authVersionRef = useRef(0);
  const importTokenRef = useRef(0);

  useEffect(() => subscribeSoundMuted(setSoundMutedState), []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const oauthErr = url.searchParams.get('auth_error');
    const oauthLinked = url.searchParams.get('auth_linked');
    if (oauthErr || oauthLinked) {
      if (oauthErr) {
        setAuthError(OAUTH_ERROR_MESSAGES[oauthErr] ?? 'Sign-in could not be completed.');
      }
      url.searchParams.delete('auth_error');
      url.searchParams.delete('auth_linked');
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  const handleBackToLab = useCallback(() => {
    setBiosphereLaunch(null);
  }, []);

  const handleBackFromWild = useCallback(() => {
    setWildLaunch(null);
  }, []);

  const navigateHome = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setShareSlug(null);
  }, []);

  const handleInspectGallerySlug = useCallback((slug: string) => {
    const normalized = slug.toLowerCase();
    const nextPath = `/s/${encodeURIComponent(normalized)}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setGalleryOpen(false);
    setShareSlug(normalized);
  }, []);

  const handleOpenSharedInLab = useCallback(
    (genome: BiomorphGenome, biome: EcosystemConfig) => {
      importTokenRef.current += 1;
      setPendingImport({ genome, biome, token: importTokenRef.current });
      setGalleryOpen(false);
      setWildLaunch(null);
      navigateHome();
    },
    [navigateHome],
  );

  const handlePendingImportConsumed = useCallback((token: number) => {
    setPendingImport((prev) => (prev?.token === token ? null : prev));
  }, []);

  const handleEnterSharedBiosphere = useCallback(
    (genome: BiomorphGenome, ecosystem: EcosystemConfig, generation: number) => {
      setGalleryOpen(false);
      setWildLaunch(null);
      setBiosphereLaunch({ genome, ecosystem, generation });
    },
    [],
  );

  useEffect(() => {
    const onPopState = () => {
      setShareSlug(parseShareSlug(window.location.pathname));
      setBiosphereLaunch(null);
      setWildLaunch(null);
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
  const inWild = wildLaunch !== null;
  const inOverlay = inBiosphere || inWild;

  return (
    <main className="app-shell">
      <div inert={inOverlay} aria-hidden={inOverlay || undefined}>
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
              onClick={() => setGalleryOpen(true)}
            >
              Gallery
            </button>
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
            shortcutsDisabled={authOpen || inOverlay || galleryOpen}
            user={user}
            onEnterBiosphere={setBiosphereLaunch}
            onEnterWild={setWildLaunch}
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

      {wildLaunch && (
        <WildEvolutionView
          initialGenome={wildLaunch.genome}
          initialEcosystem={wildLaunch.ecosystem}
          onBackToLab={handleBackFromWild}
          onSendToLab={handleOpenSharedInLab}
          onEnterBiosphere={handleEnterSharedBiosphere}
        />
      )}

      {galleryOpen && (
        <GalleryModal
          onClose={() => setGalleryOpen(false)}
          onInspectSlug={handleInspectGallerySlug}
          onOpenInLab={handleOpenSharedInLab}
          onEnterBiosphere={handleEnterSharedBiosphere}
        />
      )}

      {authOpen && (
        <AuthModal onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthenticated} />
      )}
    </main>
  );
}

export default App;
