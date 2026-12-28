import { useEffect, useMemo, useRef, useState } from 'react';
import { apiClient, type AuthUser } from '../data/apiClient';
import type { SpecimenRecord } from '../data/specimenTypes';
import {
  calculateFitness,
  decodeDna,
  encodeDna,
  formatEcosystemTitle,
  getTerrainMeta,
  type BiomorphGenome,
  type EcosystemConfig,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import { exportBiomorphPngBlob } from './canvas';
import './ShareImportModal.css';

export interface ShareImportModalProps {
  genome: BiomorphGenome;
  ecosystem: EcosystemConfig;
  generation: number;
  user: AuthUser | null;
  onClose: () => void;
  onImportGenome: (genome: BiomorphGenome) => void;
  onRequestAuth?: () => void;
}

type ModalTab = 'export' | 'import';

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back below.
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function ShareImportModal({
  genome,
  ecosystem,
  generation,
  user,
  onClose,
  onImportGenome,
  onRequestAuth,
}: ShareImportModalProps) {
  const [tab, setTab] = useState<ModalTab>('export');
  const [specimenName, setSpecimenName] = useState(
    () => `Gen ${generation} ${getTerrainMeta(ecosystem.terrain).label}`,
  );
  const [dnaCopyState, setDnaCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [linkCopyState, setLinkCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [snapshotNote, setSnapshotNote] = useState<string | null>(null);
  const [savedSpecimen, setSavedSpecimen] = useState<SpecimenRecord | null>(null);

  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const mountedRef = useRef(true);
  const dnaTimerRef = useRef<number | null>(null);
  const linkTimerRef = useRef<number | null>(null);
  const dna = useMemo(() => encodeDna(genome), [genome]);
  const fitness = useMemo(() => calculateFitness(genome, ecosystem), [genome, ecosystem]);

  const decodedPreview = useMemo(() => {
    const trimmed = importText.trim();
    if (!trimmed) return null;
    return decodeDna(trimmed);
  }, [importText]);

  const importedFitness = useMemo(
    () => (decodedPreview?.ok ? calculateFitness(decodedPreview.genome, ecosystem) : null),
    [decodedPreview, ecosystem],
  );

  useEffect(() => {
    mountedRef.current = true;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('keydown', onKeyDown);
      if (dnaTimerRef.current !== null) window.clearTimeout(dnaTimerRef.current);
      if (linkTimerRef.current !== null) window.clearTimeout(linkTimerRef.current);
      previousFocusRef.current?.focus();
    };
  }, [onClose]);

  const shareUrl = savedSpecimen?.shareUrl
    ? `${window.location.origin}${savedSpecimen.shareUrl}`
    : null;

  async function handleCopyDna() {
    const ok = await copyTextSafe(dna);
    if (!mountedRef.current) return;
    setDnaCopyState(ok ? 'copied' : 'failed');
    if (dnaTimerRef.current !== null) window.clearTimeout(dnaTimerRef.current);
    dnaTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setDnaCopyState('idle');
    }, 2000);
  }

  async function handleCopyLink() {
    if (!shareUrl) return;
    const ok = await copyTextSafe(shareUrl);
    if (!mountedRef.current) return;
    setLinkCopyState(ok ? 'copied' : 'failed');
    if (linkTimerRef.current !== null) window.clearTimeout(linkTimerRef.current);
    linkTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setLinkCopyState('idle');
    }, 2000);
  }

  async function handleSaveAndShare() {
    const trimmedName = specimenName.trim();
    if (!trimmedName) {
      setSaveError('Please enter a name for this specimen.');
      return;
    }

    setSaving(true);
    setSaveError(null);
    setSnapshotNote(null);

    try {
      const { specimen } = await apiClient.createSpecimen({
        name: trimmedName,
        genome,
        biome: ecosystem,
        generation,
        fitness: fitness.score,
        isPublic: true,
      });

      if (!mountedRef.current) return;
      let latest = specimen;
      try {
        const blob = await exportBiomorphPngBlob(genome, {
          size: 1024,
          background: 'studio',
          title: trimmedName,
          subtitle: `Gen ${generation} · Fitness ${fitness.score} · ${getTerrainMeta(ecosystem.terrain).label}`,
        });
        if (!mountedRef.current) return;
        const uploaded = await apiClient.uploadSpecimenSnapshot(specimen.id, blob);
        latest = uploaded.specimen;
        if (mountedRef.current) setSnapshotNote('Preview snapshot saved.');
      } catch {
        if (mountedRef.current) {
          setSnapshotNote('Share link ready (preview snapshot could not be uploaded).');
        }
      }

      if (mountedRef.current) setSavedSpecimen(latest);
    } catch (err) {
      if (mountedRef.current) {
        setSaveError(err instanceof Error ? err.message : 'Failed to save specimen.');
      }
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }

  function handleConfirmImport() {
    const result = decodeDna(importText);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    setImportError(null);
    onImportGenome(result.genome);
    onClose();
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="share-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-import-title"
      >
        <header className="share-modal-header">
          <div>
            <span className="section-eyebrow">Portable Genetics</span>
            <h2 id="share-import-title" className="share-modal-title">
              Share &amp; Import DNA
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost share-close-btn"
            aria-label="Close"
            onClick={onClose}
          >
            ✕
          </button>
        </header>

        <div className="share-tabs" role="tablist" aria-label="Share or import mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'export'}
            className={`share-tab ${tab === 'export' ? 'is-active' : ''}`}
            onClick={() => setTab('export')}
          >
            Export &amp; Share
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'import'}
            className={`share-tab ${tab === 'import' ? 'is-active' : ''}`}
            onClick={() => setTab('import')}
          >
            Import DNA
          </button>
        </div>

        {tab === 'export' ? (
          <div className="share-panel" role="tabpanel">
            <div className="share-preview-row">
              <BiomorphCanvas
                genome={genome}
                width={96}
                height={96}
                animated
                background="studio"
                label={`Specimen preview, Generation ${generation}`}
              />
              <div className="share-preview-meta">
                <strong>Generation {generation}</strong>
                <span>{formatEcosystemTitle(ecosystem)}</span>
                <span className="score-pill">{fitness.score} fit</span>
              </div>
            </div>

            <div className="share-field">
              <div className="share-field-head">
                <label htmlFor="dna-export-text">Base64 DNA Code</label>
                <button type="button" className="btn btn-ghost share-inline-btn" onClick={handleCopyDna}>
                  {dnaCopyState === 'copied'
                    ? 'Copied!'
                    : dnaCopyState === 'failed'
                      ? 'Copy failed'
                      : 'Copy DNA'}
                </button>
              </div>
              <textarea
                id="dna-export-text"
                className="share-textarea"
                rows={4}
                readOnly
                value={dna}
                onFocus={(e) => e.currentTarget.select()}
              />
            </div>

            <div className="share-link-section">
              <h3 className="share-subtitle">Public Share Link</h3>
              {user ? (
                <>
                  <label className="share-field">
                    <span>Specimen Name</span>
                    <input
                      type="text"
                      className="share-input"
                      maxLength={60}
                      disabled={saving || savedSpecimen !== null}
                      value={specimenName}
                      onChange={(e) => setSpecimenName(e.target.value)}
                      placeholder="e.g. Swamp Apex MK-II"
                    />
                  </label>

                  {saveError && (
                    <p className="auth-error" role="alert">
                      {saveError}
                    </p>
                  )}

                  {shareUrl ? (
                    <div className="share-ready-box">
                      <div className="share-ready-row">
                        <a href={savedSpecimen!.shareUrl!} className="share-url-link">
                          {shareUrl}
                        </a>
                        <button
                          type="button"
                          className="btn btn-primary share-inline-btn"
                          onClick={handleCopyLink}
                        >
                          {linkCopyState === 'copied'
                            ? 'Copied!'
                            : linkCopyState === 'failed'
                              ? 'Copy failed'
                              : 'Copy Link'}
                        </button>
                      </div>
                      {snapshotNote && <p className="share-note">{snapshotNote}</p>}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saving}
                      onClick={handleSaveAndShare}
                    >
                      {saving ? 'Saving & creating link…' : 'Save & Create Share Link'}
                    </button>
                  )}
                </>
              ) : (
                <div className="share-guest-box">
                  <p className="share-note">
                    Anyone can copy or import DNA strings above. Sign in to save this specimen and
                    create a public <code>/s/…</code> share link with a snapshot preview.
                  </p>
                  {onRequestAuth && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => {
                        onClose();
                        onRequestAuth();
                      }}
                    >
                      Sign in / Create account
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="share-panel" role="tabpanel">
            <label className="share-field">
              <span>Paste Base64 DNA Code</span>
              <textarea
                className="share-textarea"
                rows={4}
                placeholder="Paste a Biomorphs Base64 DNA string…"
                value={importText}
                onChange={(e) => {
                  setImportText(e.target.value);
                  setImportError(null);
                }}
              />
            </label>

            {(importError || (decodedPreview && !decodedPreview.ok)) && (
              <p className="auth-error" role="alert">
                {importError || (decodedPreview && !decodedPreview.ok ? decodedPreview.error : '')}
              </p>
            )}

            {decodedPreview?.ok && importedFitness && (
              <div className="share-preview-row">
                <BiomorphCanvas
                  genome={decodedPreview.genome}
                  width={96}
                  height={96}
                  animated
                  background="studio"
                  label={`Imported specimen preview, fitness ${importedFitness.score}`}
                />
                <div className="share-preview-meta">
                  <strong>Valid DNA detected</strong>
                  <span>
                    {decodedPreview.genome.segments.length} segments ·{' '}
                    {decodedPreview.genome.limbPairs.length} limb pairs
                  </span>
                  <span className="score-pill">{importedFitness.score} fit in current biome</span>
                </div>
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              disabled={!decodedPreview?.ok}
              onClick={handleConfirmImport}
            >
              Load into Breeding Lab
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
