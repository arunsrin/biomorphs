import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CLASSIC_GENE_META,
  CLASSIC_PRESETS,
  clampClassicGene,
  generateClassicLitter,
  randomClassicGenome,
  type BiomorphGenome,
  type ClassicGenome,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import { ClassicBiomorphCanvas } from './ClassicBiomorphCanvas';
import './ClassicWatchmakerModal.css';

export interface ClassicWatchmakerModalProps {
  modernGenome: BiomorphGenome;
  modernGeneration: number;
  modernFitness: number;
  onClose: () => void;
}

export function ClassicWatchmakerModal({
  modernGenome,
  modernGeneration,
  modernFitness,
  onClose,
}: ClassicWatchmakerModalProps) {
  const [parentGenes, setParentGenes] = useState<ClassicGenome>(CLASSIC_PRESETS[0]!.genes);
  const [generation, setGeneration] = useState(0);
  const [litterSeed, setLitterSeed] = useState(1986);
  const [activePresetId, setActivePresetId] = useState<string | null>(CLASSIC_PRESETS[0]!.id);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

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

  const litter = useMemo(
    () => generateClassicLitter(parentGenes, litterSeed, 8),
    [parentGenes, litterSeed],
  );

  const segmentCount = 2 ** parentGenes[8] - 1;

  const updateGene = (index: number, value: number) => {
    setActivePresetId(null);
    setParentGenes((prev) => {
      const next = [...prev];
      next[index] = clampClassicGene(index, value);
      return next as unknown as ClassicGenome;
    });
    setLitterSeed((s) => s + 1);
  };

  const gridItems = [...litter.slice(0, 4), null, ...litter.slice(4)];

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
        className="classic-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="classic-exhibit-title"
      >
        <header className="classic-header">
          <div>
            <span className="section-eyebrow">Codex Archive Exhibit · 1986 Algorithm</span>
            <h2 id="classic-exhibit-title" className="classic-title">
              1986 Watchmaker Exhibit
            </h2>
            <p className="classic-subtitle">
              Dawkins’s original 9-gene recursive tree (<code>dx</code>, <code>dy</code>,{' '}
              <code>order</code>): click any mutated child to steer cumulative selection.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost"
            aria-label="Close 1986 Watchmaker Exhibit"
            onClick={onClose}
          >
            ✕
          </button>
        </header>

        <div className="classic-toolbar">
          <div className="classic-preset-row" role="group" aria-label="Classic specimen presets">
            {CLASSIC_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={activePresetId === preset.id}
                className={`classic-preset-btn ${activePresetId === preset.id ? 'is-active' : ''}`}
                title={preset.note}
                onClick={() => {
                  setParentGenes(preset.genes);
                  setActivePresetId(preset.id);
                  setGeneration(0);
                  setLitterSeed((s) => s + 7);
                }}
              >
                {preset.name}
              </button>
            ))}
          </div>
          <div className="classic-actions">
            <span className="phys-chip">
              Gen {generation} · {segmentCount} segments
            </span>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                const nextSeed = litterSeed + 19;
                setParentGenes(randomClassicGenome(nextSeed));
                setActivePresetId(null);
                setGeneration(0);
                setLitterSeed(nextSeed);
              }}
            >
              Randomize
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setParentGenes(CLASSIC_PRESETS[0]!.genes);
                setActivePresetId(CLASSIC_PRESETS[0]!.id);
                setGeneration(0);
                setLitterSeed(1986);
              }}
            >
              Reset
            </button>
          </div>
        </div>

        <div className="classic-layout">
          <div className="classic-litter-grid" aria-label="Classic 3 by 3 breeding litter">
            {gridItems.map((child, idx) => {
              if (!child) {
                return (
                  <div key="classic-parent" className="classic-cell is-parent">
                    <ClassicBiomorphCanvas
                      genes={parentGenes}
                      width={136}
                      height={120}
                      accent="amber"
                      label={`Parent classic biomorph, generation ${generation}`}
                    />
                    <span className="classic-cell-meta">Parent · G{generation}</span>
                  </div>
                );
              }
              const meta = CLASSIC_GENE_META[child.mutatedIndex]!;
              return (
                <button
                  key={`${child.id}-${idx}`}
                  type="button"
                  className="classic-cell"
                  onClick={() => {
                    setParentGenes(child.genes);
                    setActivePresetId(null);
                    setGeneration((g) => g + 1);
                    setLitterSeed((s) => s + 13);
                  }}
                >
                  <ClassicBiomorphCanvas
                    genes={child.genes}
                    width={126}
                    height={112}
                    accent="cyan"
                    label={`Child mutating ${meta.label} by ${child.delta > 0 ? '+1' : '-1'}`}
                  />
                  <span className="classic-cell-meta">
                    {meta.symbol} {child.delta > 0 ? '+1' : '−1'}
                  </span>
                </button>
              );
            })}
          </div>

          <aside className="classic-side">
            <section className="classic-genes-panel" aria-label="9-Gene Vector Genome">
              <h3 className="classic-panel-title">9-Gene Vector Genome</h3>
              <div className="classic-gene-list">
                {CLASSIC_GENE_META.map((meta) => (
                  <label key={meta.symbol} className="classic-gene-row">
                    <span className="classic-gene-sym">{meta.symbol}</span>
                    <span className="classic-gene-info">
                      <span className="classic-gene-name">{meta.label}</span>
                      <span className="classic-gene-role">{meta.role}</span>
                    </span>
                    <input
                      type="range"
                      className="classic-gene-slider"
                      min={meta.min}
                      max={meta.max}
                      step={1}
                      value={parentGenes[meta.index]}
                      aria-label={`${meta.label} (${meta.symbol})`}
                      onChange={(event) => updateGene(meta.index, Number(event.target.value))}
                    />
                    <span className="classic-gene-val">{parentGenes[meta.index]}</span>
                  </label>
                ))}
              </div>
            </section>

            <section className="classic-compare-card" aria-label="1986 vs Modern comparison">
              <h3 className="classic-panel-title">1986 Tree vs Modern Arthromorph</h3>
              <div className="classic-compare-row">
                <div className="classic-compare-col">
                  <strong>1986 Classic</strong>
                  <span>9 integer genes</span>
                  <span>Symmetric recursive lines</span>
                  <span>Purely aesthetic selection</span>
                </div>
                <div className="classic-compare-col">
                  <strong>Modern Lab</strong>
                  <span>{modernGenome.segments.length} segments · {modernGenome.limbPairs.length} limbs</span>
                  <span>Biome fitness ({modernFitness} fit)</span>
                  <div className="classic-modern-preview">
                    <BiomorphCanvas
                      genome={modernGenome}
                      width={40}
                      height={36}
                      detail="thumbnail"
                      label={`Active modern champion generation ${modernGeneration}`}
                    />
                    <span>Gen {modernGeneration}</span>
                  </div>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
