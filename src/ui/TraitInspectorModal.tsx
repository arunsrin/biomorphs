import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildTraitInspectionReport,
  FIELD_NOTES,
  formatEcosystemTitle,
  TOTAL_FIELD_NOTES,
  type BiomorphGenome,
  type EcosystemConfig,
  type FieldNoteId,
  type FitnessEvaluation,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import './TraitInspectorModal.css';

export type InspectorTab = 'why' | 'notes';

export interface TraitInspectorModalProps {
  specimenLabel: string;
  genome: BiomorphGenome;
  ecosystem: EcosystemConfig;
  fitness: FitnessEvaluation;
  initialTab?: InspectorTab;
  highlightedFactorId?: string | null;
  seenNoteIds: ReadonlySet<FieldNoteId>;
  onClose: () => void;
}

export function TraitInspectorModal({
  specimenLabel,
  genome,
  ecosystem,
  fitness,
  initialTab = 'why',
  highlightedFactorId = null,
  seenNoteIds,
  onClose,
}: TraitInspectorModalProps) {
  const [tab, setTab] = useState<InspectorTab>(initialTab);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const report = useMemo(
    () => buildTraitInspectionReport(genome, fitness),
    [genome, fitness],
  );

  useEffect(() => {
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (!dialogRef.current.contains(document.activeElement)) {
          event.preventDefault();
          first.focus();
          return;
        }
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (prevFocusRef.current?.isConnected) {
        prevFocusRef.current.focus();
      }
    };
  }, []);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="inspector-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="trait-inspector-title"
      >
        <header className="inspector-header">
          <div>
            <span className="section-eyebrow">Evolutionary Guide</span>
            <h2 id="trait-inspector-title" className="inspector-title">
              {tab === 'why' ? `Why? · ${specimenLabel}` : 'Field Notes Journal'}
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost inspector-close-btn"
            aria-label="Close inspector"
            onClick={onClose}
          >
            ✕
          </button>
        </header>

        <div className="inspector-tabs" role="tablist" aria-label="Inspector sections">
          <button
            type="button"
            role="tab"
            id="inspector-tab-why"
            aria-selected={tab === 'why'}
            aria-controls="inspector-panel-why"
            className={`inspector-tab ${tab === 'why' ? 'is-active' : ''}`}
            onClick={() => setTab('why')}
          >
            Trait Why?
          </button>
          <button
            type="button"
            role="tab"
            id="inspector-tab-notes"
            aria-selected={tab === 'notes'}
            aria-controls="inspector-panel-notes"
            className={`inspector-tab ${tab === 'notes' ? 'is-active' : ''}`}
            onClick={() => setTab('notes')}
          >
            Field Notes ({seenNoteIds.size}/{TOTAL_FIELD_NOTES})
          </button>
        </div>

        {tab === 'why' ? (
          <div
            id="inspector-panel-why"
            role="tabpanel"
            aria-labelledby="inspector-tab-why"
            className="inspector-panel"
          >
            <div className="inspector-hero">
              <div className="inspector-canvas-box">
                <BiomorphCanvas
                  genome={genome}
                  width={84}
                  height={84}
                  animated={false}
                  background="studio"
                  label={`${specimenLabel} morphology preview`}
                />
              </div>
              <div className="inspector-hero-meta">
                <strong>{formatEcosystemTitle(ecosystem)}</strong>
                <div className="inspector-score-math">
                  <span className="phys-chip">Base {report.baselineScore}</span>
                  <span className="phys-chip">Raw {report.rawScore}</span>
                  <span className="score-pill">Fit {report.finalScore}</span>
                </div>
                <div className="inspector-phys-row">
                  <span>Metabolism {fitness.metabolicCost.toFixed(1)}</span>
                  <span>·</span>
                  <span>Visibility {fitness.visibilityRisk.toFixed(1)}</span>
                  <span>·</span>
                  <span>Agility {fitness.agility.toFixed(1)}</span>
                </div>
              </div>
            </div>

            {report.groups.length === 0 ? (
              <p className="inspector-empty">
                No strong adaptive modifiers triggered in this biome. Try adjusting a biome axis or
                mutating further to see selection trade-offs emerge.
              </p>
            ) : (
              <div className="inspector-groups">
                {report.groups.map((group) => (
                  <section key={group.axis} className="inspector-group">
                    <h3 className="inspector-section-title">{group.title}</h3>
                    <ul className="inspector-factor-list">
                      {group.factors.map((factor) => {
                        const isPro = factor.delta > 0;
                        const isHighlighted = factor.id === highlightedFactorId;
                        return (
                          <li
                            key={factor.id}
                            className={`inspector-factor-item ${isPro ? 'is-pro' : 'is-con'} ${
                              isHighlighted ? 'is-highlighted' : ''
                            }`}
                          >
                            <div className="inspector-factor-head">
                              <span className="inspector-factor-label">{factor.label}</span>
                              <span className={`inspector-factor-delta ${isPro ? 'is-pro' : 'is-con'}`}>
                                {isPro ? `+${factor.delta}` : factor.delta}
                              </span>
                            </div>
                            <p className="inspector-factor-why">{factor.explanation}</p>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}

            <section className="inspector-group">
              <h3 className="inspector-section-title">Developmental Genes &amp; Body Plan</h3>
              <ul className="inspector-anatomy-list">
                {report.anatomy.map((item) => (
                  <li key={item.id} className="inspector-anatomy-item">
                    <div className="inspector-anatomy-head">
                      <strong>{item.label}</strong>
                      <span className="inspector-anatomy-val">{item.value}</span>
                    </div>
                    <p className="inspector-factor-why">{item.why}</p>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        ) : (
          <div
            id="inspector-panel-notes"
            role="tabpanel"
            aria-labelledby="inspector-tab-notes"
            className="inspector-panel"
          >
            <p className="inspector-notes-intro">
              Short observations unlocked as you witness evolutionary principles in play.
            </p>
            <ul className="field-note-list">
              {[...FIELD_NOTES]
                .sort((a, b) => Number(seenNoteIds.has(b.id)) - Number(seenNoteIds.has(a.id)))
                .map((note) => {
                  const unlocked = seenNoteIds.has(note.id);
                  return (
                  <li
                    key={note.id}
                    className={`field-note-card ${unlocked ? 'is-unlocked' : 'is-locked'}`}
                  >
                    <div className="field-note-card-head">
                      <span className="field-note-eyebrow">
                        {unlocked ? note.eyebrow : 'Undiscovered'}
                      </span>
                      <span className="field-note-status-badge">
                        {unlocked ? 'Observed' : 'Locked'}
                      </span>
                    </div>
                    <h3 className="field-note-card-title">
                      {unlocked ? note.title : 'Keep exploring to discover'}
                    </h3>
                    <p className="field-note-card-body">
                      {unlocked
                        ? note.summary
                        : 'Continue breeding, shifting biomes, or testing specimens in the Living Biosphere to observe this phenomenon.'}
                    </p>
                    {unlocked && <p className="field-note-card-takeaway">{note.takeaway}</p>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
