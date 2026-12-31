import { useEffect, useState } from 'react';
import {
  COSMETIC_STYLES,
  createFreeDefaultEntitlementRepository,
  getCosmeticStyleMeta,
  getStudioBackdropMeta,
  isCosmeticItemUnlocked,
  STUDIO_BACKDROPS,
  type BiomorphGenome,
  type CosmeticStyleConfig,
  type EntitlementRepository,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import './CosmeticsModal.css';

export interface CosmeticsModalProps {
  genome: BiomorphGenome;
  generation: number;
  activeConfig: CosmeticStyleConfig;
  entitlements?: EntitlementRepository;
  onApply: (config: CosmeticStyleConfig) => void;
  onClose: () => void;
}

const DEFAULT_FREE_REPO = createFreeDefaultEntitlementRepository();

export function CosmeticsModal({
  genome,
  generation,
  activeConfig,
  entitlements = DEFAULT_FREE_REPO,
  onApply,
  onClose,
}: CosmeticsModalProps) {
  const [preview, setPreview] = useState<CosmeticStyleConfig>(activeConfig);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const styleMeta = getCosmeticStyleMeta(preview.style);
  const backdropMeta = getStudioBackdropMeta(preview.backdrop);
  const styleUnlocked = isCosmeticItemUnlocked(styleMeta, entitlements);
  const backdropUnlocked = isCosmeticItemUnlocked(backdropMeta, entitlements);
  const canApply = styleUnlocked && backdropUnlocked;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cosmetics-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-card cosmetics-modal">
        <div className="modal-header">
          <div>
            <span className="section-eyebrow">Visual Studio · Zero Fitness Impact</span>
            <h2 id="cosmetics-modal-title">Cosmetic Render Layers</h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="cosmetics-layout">
          <div className="cosmetics-stage">
            <BiomorphCanvas
              genome={genome}
              width={260}
              height={260}
              animated
              background="studio"
              studioBackdrop={preview.backdrop}
              cosmeticStyle={preview.style}
              label={`Generation ${generation} preview with ${styleMeta.label} style and ${backdropMeta.label} backdrop`}
            />
            <p className="cosmetics-caption">
              <strong>{styleMeta.label}</strong> · {backdropMeta.label}
              {!canApply ? ' (Supporter preview)' : ''}
            </p>
            <p className="cosmetics-ethics-note">
              Cosmetic render layers never change genetics, mutation rolls, fitness scores, or
              biosphere survival math.
            </p>
          </div>

          <div className="cosmetics-controls">
            <div className="cosmetics-group">
              <h3>Carapace &amp; Trail Layer</h3>
              <div className="cosmetics-option-grid" role="group" aria-label="Cosmetic render style">
                {COSMETIC_STYLES.map((opt) => {
                  const unlocked = isCosmeticItemUnlocked(opt, entitlements);
                  const active = preview.style === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      className={`cosmetics-option ${active ? 'is-active' : ''}`}
                      onClick={() => setPreview((prev) => ({ ...prev, style: opt.id }))}
                    >
                      <span className="cosmetics-option-head">
                        <strong>{opt.label}</strong>
                        <span className={`cosmetics-tier-badge ${unlocked ? 'is-free' : 'is-preview'}`}>
                          {unlocked ? 'Free' : 'Preview'}
                        </span>
                      </span>
                      <span className="cosmetics-option-desc">{opt.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="cosmetics-group">
              <h3>Studio Backdrop</h3>
              <div className="cosmetics-option-grid" role="group" aria-label="Studio backdrop">
                {STUDIO_BACKDROPS.map((opt) => {
                  const unlocked = isCosmeticItemUnlocked(opt, entitlements);
                  const active = preview.backdrop === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      className={`cosmetics-option ${active ? 'is-active' : ''}`}
                      onClick={() => setPreview((prev) => ({ ...prev, backdrop: opt.id }))}
                    >
                      <span className="cosmetics-option-head">
                        <strong>{opt.label}</strong>
                        <span className={`cosmetics-tier-badge ${unlocked ? 'is-free' : 'is-preview'}`}>
                          {unlocked ? 'Free' : 'Preview'}
                        </span>
                      </span>
                      <span className="cosmetics-option-desc">{opt.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="cosmetics-footer">
              {!canApply && (
                <span className="modal-note">
                  Previewing optional supporter style — unlock coming later (core game stays 100% free).
                </span>
              )}
              <div className="cosmetics-footer-btns">
                <button type="button" className="btn btn-ghost" onClick={onClose}>
                  Close
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canApply}
                  onClick={() => {
                    onApply(preview);
                    onClose();
                  }}
                >
                  Apply Style
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
