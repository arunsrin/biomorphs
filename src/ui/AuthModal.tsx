import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiClient, type AuthUser } from '../data/apiClient';
import './AuthModal.css';

type AuthMode = 'login' | 'register' | 'recover';

interface AuthModalProps {
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthModal({ onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pendingUser, setPendingUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    apiClient
      .getAuthProviders()
      .then((res) => {
        if (active) setGoogleEnabled(Boolean(res?.google));
      })
      .catch(() => {
        if (active) setGoogleEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const dismiss = useCallback(() => {
    if (issuedCode && pendingUser) {
      onAuthenticated(pendingUser);
    }
    onClose();
  }, [issuedCode, pendingUser, onAuthenticated, onClose]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        dismiss();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dismiss]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await apiClient.login({ username, password });
        onAuthenticated(res.user);
        onClose();
      } else if (mode === 'register') {
        const res = await apiClient.register({
          username,
          password,
          displayName: displayName || undefined,
        });
        setPendingUser(res.user);
        setIssuedCode(res.recoveryCode ?? null);
        setCopied(false);
      } else {
        const res = await apiClient.recover({
          username,
          recoveryCode,
          newPassword: password,
        });
        setPendingUser(res.user);
        setIssuedCode(res.recoveryCode ?? null);
        setCopied(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyRecoveryCode() {
    if (!issuedCode || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(issuedCode);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-title"
      onClick={(event) => {
        // Require explicit dismissal while displaying a one-time recovery code.
        if (!issuedCode && event.target === event.currentTarget) {
          dismiss();
        }
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="auth-title">
            {issuedCode ? 'Save your recovery code' : 'Watchmaker Account'}
          </h2>
          <button type="button" className="btn btn-ghost" onClick={dismiss} aria-label="Close">
            ✕
          </button>
        </div>

        {issuedCode ? (
          <div className="recovery-box">
            <p className="modal-note">
              This one-time code is the only way to reset your password without email. Store it
              somewhere safe before continuing.
            </p>
            <div className="recovery-code">{issuedCode}</div>
            <div className="recovery-actions">
              <button type="button" className="btn" onClick={handleCopyRecoveryCode}>
                {copied ? 'Copied!' : 'Copy code'}
              </button>
              <button type="button" className="btn btn-primary" onClick={dismiss}>
                I’ve saved it — continue
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="auth-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={`auth-tab ${mode === 'login' ? 'is-active' : ''}`}
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                className={`auth-tab ${mode === 'register' ? 'is-active' : ''}`}
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
              >
                Create
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'recover'}
                className={`auth-tab ${mode === 'recover' ? 'is-active' : ''}`}
                onClick={() => {
                  setMode('recover');
                  setError(null);
                }}
              >
                Recover
              </button>
            </div>

            <form className="auth-form" onSubmit={handleSubmit}>
              <div className="field">
                <label htmlFor="auth-username">Username</label>
                <input
                  id="auth-username"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. darwin_42"
                  minLength={3}
                  maxLength={24}
                  required
                />
              </div>

              {mode === 'register' && (
                <div className="field">
                  <label htmlFor="auth-display">Display name (optional)</label>
                  <input
                    id="auth-display"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Charles"
                    maxLength={40}
                  />
                </div>
              )}

              {mode === 'recover' && (
                <div className="field">
                  <label htmlFor="auth-recovery">Recovery code</label>
                  <input
                    id="auth-recovery"
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    placeholder="BIO-XXXX-XXXX-XXXX"
                    required
                  />
                </div>
              )}

              <div className="field">
                <label htmlFor="auth-password">
                  {mode === 'recover' ? 'New password' : 'Password'}
                </label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={mode === 'login' ? 1 : 8}
                  maxLength={128}
                  required
                />
              </div>

              {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              )}

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting
                  ? 'Working...'
                  : mode === 'login'
                    ? 'Sign in'
                    : mode === 'register'
                      ? 'Create account'
                      : 'Reset password'}
              </button>
            </form>

            {googleEnabled && mode !== 'recover' && (
              <>
                <div className="auth-divider">or</div>
                <a href="/api/auth/google/start" className="btn btn-ghost auth-provider-btn">
                  Continue with Google
                </a>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
