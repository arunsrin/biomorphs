import { useEffect, useMemo, useRef, useState } from 'react';
import { apiClient, type AuthUser } from '../data/apiClient';
import { playSound } from '../data/soundEngine';
import {
  calculateFitness,
  COSMETIC_STYLES,
  createFreeDefaultEntitlementRepository,
  encodeDna,
  getCosmeticStyleMeta,
  getStudioBackdropMeta,
  isCosmeticItemUnlocked,
  STUDIO_BACKDROPS,
  type BiomorphGenome,
  type CosmeticStyleConfig,
  type CosmeticStyleId,
  type EcosystemConfig,
  type EntitlementRepository,
  type StudioBackdropId,
} from '../domain';
import {
  drawPoster,
  exportPosterPngBlob,
  POSTER_DIMENSIONS,
  type PosterLineageItem,
  type PosterTemplateId,
} from './canvas';
import './PosterStudioModal.css';

export interface PosterStudioModalProps {
  genome: BiomorphGenome;
  ecosystem: EcosystemConfig;
  generation: number;
  lineage: readonly PosterLineageItem[];
  initialCosmetics: CosmeticStyleConfig;
  entitlements?: EntitlementRepository;
  user?: AuthUser | null;
  onRequestAuth?: () => void;
  onClose: () => void;
}

const DEFAULT_FREE_REPO = createFreeDefaultEntitlementRepository();

function slugifyFilename(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'biomorph-plate';
}

export function PosterStudioModal({
  genome,
  ecosystem,
  generation,
  lineage,
  initialCosmetics,
  entitlements = DEFAULT_FREE_REPO,
  user = null,
  onRequestAuth,
  onClose,
}: PosterStudioModalProps) {
  const [template, setTemplate] = useState<PosterTemplateId>('species-card');
  const [title, setTitle] = useState(`Champion Gen ${generation}`);
  const [style, setStyle] = useState<CosmeticStyleId>(initialCosmetics.style);
  const [backdrop, setBackdrop] = useState<StudioBackdropId>(initialCosmetics.backdrop);
  const [scale, setScale] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const mountedRef = useRef(true);
  const savedPlateRef = useRef<{ key: string; specimenId: string; name: string } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const styleMeta = useMemo(() => getCosmeticStyleMeta(style), [style]);
  const backdropMeta = useMemo(() => getStudioBackdropMeta(backdrop), [backdrop]);
  const canExport =
    isCosmeticItemUnlocked(styleMeta, entitlements) &&
    isCosmeticItemUnlocked(backdropMeta, entitlements);

  const dims = POSTER_DIMENSIONS[template];
  const exportW = dims.width * scale;
  const exportH = dims.height * scale;

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    // Render preview at 0.5x internal resolution for crisp instant updates.
    const previewScale = 0.5;
    canvas.width = Math.round(dims.width * previewScale);
    canvas.height = Math.round(dims.height * previewScale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(previewScale, previewScale);
    drawPoster(ctx, {
      template,
      title,
      genome,
      ecosystem,
      generation,
      lineage,
      cosmeticStyle: style,
      studioBackdrop: backdrop,
      scale: 1,
    });
    ctx.restore();
  }, [template, title, genome, ecosystem, generation, lineage, style, backdrop, dims]);

  async function handleDownload() {
    if (!canExport || busy) return;
    setBusy(true);
    setStatus(null);
    setError(null);
    try {
      const blob = await exportPosterPngBlob({
        template,
        title,
        genome,
        ecosystem,
        generation,
        lineage,
        cosmeticStyle: style,
        studioBackdrop: backdrop,
        scale,
      });
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `${slugifyFilename(title)}-${template}-${exportW}x${exportH}.png`;
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      playSound('save');
      if (mountedRef.current) {
        setStatus(`Downloaded ${exportW}×${exportH} PNG`);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Poster export failed.');
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function handleSaveToCloud() {
    if (!canExport || busy || !user) return;
    setBusy(true);
    setStatus(null);
    setError(null);
    try {
      const normalizedTitle = title.trim().replace(/\s+/g, ' ').slice(0, 60);
      const safeName = normalizedTitle || `Biomorph Gen ${generation}`;
      const fitness = calculateFitness(genome, ecosystem).score;
      const plateKey = [
        template,
        safeName,
        generation,
        ecosystem.terrain,
        ecosystem.climate,
        ecosystem.threat,
        style,
        backdrop,
        encodeDna(genome),
      ].join('|');

      // Save at 1x scale so the PNG stays compact under the 2 MB upload limit.
      const blob = await exportPosterPngBlob({
        template,
        title: safeName,
        genome,
        ecosystem,
        generation,
        lineage,
        cosmeticStyle: style,
        studioBackdrop: backdrop,
        scale: 1,
      });
      if (!mountedRef.current) return;

      let specimenId =
        savedPlateRef.current?.key === plateKey ? savedPlateRef.current.specimenId : null;
      if (!specimenId) {
        const { specimen } = await apiClient.createSpecimen({
          name: safeName,
          genome,
          biome: ecosystem,
          generation,
          fitness,
          isPublic: false,
        });
        specimenId = specimen.id;
        savedPlateRef.current = { key: plateKey, specimenId, name: safeName };
      }

      if (!mountedRef.current) return;

      try {
        await apiClient.uploadSpecimenSnapshot(specimenId, blob);
        savedPlateRef.current = null;
        playSound('save');
        if (mountedRef.current) {
          setStatus(`Saved "${safeName}" plate to Cloud Vault!`);
        }
      } catch {
        if (mountedRef.current) {
          setStatus(
            `Saved "${safeName}" to Cloud Vault, but the plate image could not be uploaded. Retry to attach it.`,
          );
        }
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Could not save plate to Cloud Vault.');
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="poster-studio-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-card poster-modal">
        <div className="modal-header">
          <div>
            <span className="section-eyebrow">High-Res Print &amp; Collector Plates</span>
            <h2 id="poster-studio-title">Poster &amp; Lineage Studio</h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="poster-layout">
          <div className="poster-preview-col">
            <div className="poster-preview-frame">
              <canvas
                ref={previewRef}
                className="poster-preview-canvas"
                role="img"
                aria-label={`Preview of ${template === 'species-card' ? 'Species Card' : 'Lineage Poster'} titled ${title || 'Untitled'}`}
              />
            </div>
            <span className="poster-dim-caption">
              Output: {exportW} × {exportH} px PNG
            </span>
          </div>

          <div className="poster-controls-col">
            <div className="poster-field">
              <span className="poster-label">Template</span>
              <div className="poster-segmented" role="group" aria-label="Poster template">
                <button
                  type="button"
                  aria-pressed={template === 'species-card'}
                  className={`poster-seg-btn ${template === 'species-card' ? 'is-active' : ''}`}
                  onClick={() => {
                    setTemplate('species-card');
                    setStatus(null);
                  }}
                >
                  Species Card (4:5)
                </button>
                <button
                  type="button"
                  aria-pressed={template === 'lineage-poster'}
                  className={`poster-seg-btn ${template === 'lineage-poster' ? 'is-active' : ''}`}
                  onClick={() => {
                    setTemplate('lineage-poster');
                    setStatus(null);
                  }}
                >
                  Lineage Poster (4:3)
                </button>
              </div>
            </div>

            <label className="poster-field">
              <span className="poster-label">Plate Title</span>
              <input
                type="text"
                className="poster-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={60}
                placeholder={`Champion Gen ${generation}`}
              />
            </label>

            <label className="poster-field">
              <span className="poster-label">Studio Backdrop</span>
              <select
                className="biome-select"
                aria-label="Poster backdrop"
                value={backdrop}
                onChange={(e) => setBackdrop(e.target.value as StudioBackdropId)}
              >
                {STUDIO_BACKDROPS.map((opt) => {
                  const unlocked = isCosmeticItemUnlocked(opt, entitlements);
                  return (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                      {unlocked ? '' : ' (Preview)'}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="poster-field">
              <span className="poster-label">Carapace Style</span>
              <select
                className="biome-select"
                aria-label="Poster carapace style"
                value={style}
                onChange={(e) => setStyle(e.target.value as CosmeticStyleId)}
              >
                {COSMETIC_STYLES.map((opt) => {
                  const unlocked = isCosmeticItemUnlocked(opt, entitlements);
                  return (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                      {unlocked ? '' : ' (Preview)'}
                    </option>
                  );
                })}
              </select>
            </label>

            <div className="poster-field">
              <span className="poster-label">Resolution</span>
              <div className="poster-segmented" role="group" aria-label="Export resolution">
                <button
                  type="button"
                  aria-pressed={scale === 1}
                  className={`poster-seg-btn ${scale === 1 ? 'is-active' : ''}`}
                  onClick={() => setScale(1)}
                >
                  Standard (1×)
                </button>
                <button
                  type="button"
                  aria-pressed={scale === 2}
                  className={`poster-seg-btn ${scale === 2 ? 'is-active' : ''}`}
                  onClick={() => setScale(2)}
                >
                  Print Hi-Res (2×)
                </button>
              </div>
            </div>

            {!canExport && (
              <p className="modal-note">
                Previewing optional supporter style — switch back to free options to export.
              </p>
            )}

            {status && (
              <p className="poster-status" role="status">
                {status}
              </p>
            )}
            {error && (
              <p className="auth-error" role="alert">
                {error}
              </p>
            )}

            <div className="poster-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canExport || busy}
                onClick={() => void handleDownload()}
              >
                {busy ? 'Rendering…' : 'Download PNG'}
              </button>
              {user ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={!canExport || busy}
                  onClick={() => void handleSaveToCloud()}
                >
                  Save to Cloud Vault
                </button>
              ) : (
                onRequestAuth && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      onClose();
                      onRequestAuth();
                    }}
                  >
                    Sign in to Save Plate
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
