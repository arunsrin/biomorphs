import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  calculateFitness,
  CLIMATES,
  createGenesisGenome,
  createSeededRng,
  diffGenomes,
  formatEcosystemTitle,
  getClimateMeta,
  getTerrainMeta,
  getThreatMeta,
  mutateGenome,
  randomEcosystem,
  TERRAINS,
  THREATS,
  TOTAL_BIOME_COMBINATIONS,
  type BiomorphGenome,
  type EcosystemConfig,
  type FitnessEvaluation,
  type GenomeChange,
  type MutationIntensity,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import { exportBiomorphPngBlob } from './canvas';
import './BreedingLab.css';

export interface BreedingLabProps {
  /** Disable global keyboard shortcuts while a modal dialog (e.g. AuthModal) is open. */
  shortcutsDisabled?: boolean;
}

interface OffspringSlot {
  id: 'A' | 'B';
  genome: BiomorphGenome;
  seed: number;
}

interface LabState {
  generation: number;
  parent: BiomorphGenome;
  parentSeed: number;
  offspringA: OffspringSlot;
  offspringB: OffspringSlot;
  ecosystem: EcosystemConfig;
  intensity: MutationIntensity;
  nextSeed: number;
  announcement: string;
}

const INITIAL_SEED = 20261227;
const INTENSITY_OPTIONS: readonly { id: MutationIntensity; label: string; keyHint: string }[] = [
  { id: 'subtle', label: 'Subtle', keyHint: 'Q' },
  { id: 'moderate', label: 'Moderate', keyHint: 'W' },
  { id: 'radical', label: 'Radical', keyHint: 'E' },
];

function nextRandomSeed(current: number): number {
  return (current + 137) % 2147483647;
}

function breedPair(
  parent: BiomorphGenome,
  intensity: MutationIntensity,
  seedCursor: number,
): { offspringA: OffspringSlot; offspringB: OffspringSlot; nextSeed: number } {
  const seedA = nextRandomSeed(seedCursor);
  const seedB = nextRandomSeed(seedA + 31);
  // Blind variation invariant: mutateGenome NEVER receives EcosystemConfig.
  const genomeA = mutateGenome(parent, intensity, createSeededRng(seedA));
  const genomeB = mutateGenome(parent, intensity, createSeededRng(seedB));
  return {
    offspringA: { id: 'A', genome: genomeA, seed: seedA },
    offspringB: { id: 'B', genome: genomeB, seed: seedB },
    nextSeed: nextRandomSeed(seedB),
  };
}

function createInitialLabState(): LabState {
  const parentRng = createSeededRng(INITIAL_SEED);
  const parent = createGenesisGenome(parentRng);
  const ecosystem: EcosystemConfig = {
    terrain: 'murky-swamp',
    climate: 'oxygen-surge',
    threat: 'apex-stalkers',
  };
  const intensity: MutationIntensity = 'moderate';
  const { offspringA, offspringB, nextSeed } = breedPair(parent, intensity, INITIAL_SEED);
  return {
    generation: 0,
    parent,
    parentSeed: INITIAL_SEED,
    offspringA,
    offspringB,
    ecosystem,
    intensity,
    nextSeed,
    announcement: '',
  };
}

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

function deltaTone(delta: number): string {
  if (delta > 0) return 'is-up';
  if (delta < 0) return 'is-down';
  return 'is-flat';
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

interface FactorChipsProps {
  fitness: FitnessEvaluation;
  maxEach?: number;
}

function FactorChips({ fitness, maxEach = 3 }: FactorChipsProps) {
  const shownPros = fitness.pros.slice(0, maxEach);
  const shownCons = fitness.cons.slice(0, maxEach);
  const extraCount =
    Math.max(0, fitness.pros.length - maxEach) + Math.max(0, fitness.cons.length - maxEach);

  if (shownPros.length === 0 && shownCons.length === 0) {
    return <span className="factor-empty">No strong adaptive modifiers in this biome.</span>;
  }

  return (
    <div className="factor-chips">
      {shownPros.map((f) => (
        <span key={f.id} className="factor-chip is-pro" title={f.explanation}>
          +{f.delta} {f.label}
        </span>
      ))}
      {shownCons.map((f) => (
        <span key={f.id} className="factor-chip is-con" title={f.explanation}>
          {f.delta} {f.label}
        </span>
      ))}
      {extraCount > 0 && <span className="factor-chip is-more">+{extraCount} more</span>}
    </div>
  );
}

interface DiffChipsProps {
  changes: GenomeChange[];
}

function DiffChips({ changes }: DiffChipsProps) {
  const shown = changes.slice(0, 4);
  if (shown.length === 0) {
    return <span className="diff-empty">Minor continuous drift</span>;
  }
  return (
    <div className="diff-chips">
      {shown.map((change) => (
        <span
          key={`${change.field}-${change.label}`}
          className={`diff-chip ${change.isNeutral ? 'is-neutral' : ''}`}
          title={change.isNeutral ? 'Neutral drift (no direct fitness change)' : change.category}
        >
          {change.label}
        </span>
      ))}
      {changes.length > shown.length && (
        <span className="diff-chip is-neutral">+{changes.length - shown.length} changes</span>
      )}
    </div>
  );
}

export function BreedingLab({ shortcutsDisabled = false }: BreedingLabProps) {
  const [state, setState] = useState<LabState>(createInitialLabState);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const terrainMeta = useMemo(() => getTerrainMeta(state.ecosystem.terrain), [state.ecosystem.terrain]);
  const climateMeta = useMemo(() => getClimateMeta(state.ecosystem.climate), [state.ecosystem.climate]);
  const threatMeta = useMemo(() => getThreatMeta(state.ecosystem.threat), [state.ecosystem.threat]);

  const parentFitness = useMemo(
    () => calculateFitness(state.parent, state.ecosystem),
    [state.parent, state.ecosystem],
  );
  const fitnessA = useMemo(
    () => calculateFitness(state.offspringA.genome, state.ecosystem),
    [state.offspringA.genome, state.ecosystem],
  );
  const fitnessB = useMemo(
    () => calculateFitness(state.offspringB.genome, state.ecosystem),
    [state.offspringB.genome, state.ecosystem],
  );
  const diffA = useMemo(
    () => diffGenomes(state.parent, state.offspringA.genome),
    [state.parent, state.offspringA.genome],
  );
  const diffB = useMemo(
    () => diffGenomes(state.parent, state.offspringB.genome),
    [state.parent, state.offspringB.genome],
  );

  const selectOffspring = useCallback((choice: 'A' | 'B') => {
    setExportStatus(null);
    setExportError(null);
    setState((prev) => {
      const chosen = choice === 'A' ? prev.offspringA : prev.offspringB;
      const nextGen = prev.generation + 1;
      const { offspringA, offspringB, nextSeed } = breedPair(chosen.genome, prev.intensity, prev.nextSeed);
      const nextScore = calculateFitness(chosen.genome, prev.ecosystem).score;
      return {
        ...prev,
        generation: nextGen,
        parent: chosen.genome,
        parentSeed: chosen.seed,
        offspringA,
        offspringB,
        nextSeed,
        announcement: `Generation ${nextGen} selected from Offspring ${choice} (Fitness ${nextScore}).`,
      };
    });
  }, []);

  const setIntensity = useCallback((intensity: MutationIntensity) => {
    setState((prev) => {
      if (prev.intensity === intensity) return prev;
      const { offspringA, offspringB, nextSeed } = breedPair(prev.parent, intensity, prev.nextSeed);
      return {
        ...prev,
        intensity,
        offspringA,
        offspringB,
        nextSeed,
        announcement: `Mutation intensity set to ${intensity}.`,
      };
    });
  }, []);

  const randomizeBiome = useCallback(() => {
    setExportStatus(null);
    setExportError(null);
    setState((prev) => {
      let nextSeed = nextRandomSeed(prev.nextSeed + 79);
      let ecosystem = randomEcosystem(createSeededRng(nextSeed));
      if (
        ecosystem.terrain === prev.ecosystem.terrain &&
        ecosystem.climate === prev.ecosystem.climate &&
        ecosystem.threat === prev.ecosystem.threat
      ) {
        nextSeed = nextRandomSeed(nextSeed + 17);
        ecosystem = randomEcosystem(createSeededRng(nextSeed));
      }
      return {
        ...prev,
        ecosystem,
        nextSeed,
        announcement: `Biome shifted to ${formatEcosystemTitle(ecosystem)}.`,
      };
    });
  }, []);

  const handleNewGenesis = useCallback(() => {
    setExportStatus(null);
    setExportError(null);
    setState((prev) => {
      const parentSeed = nextRandomSeed(prev.nextSeed + 211);
      const parent = createGenesisGenome(createSeededRng(parentSeed));
      const { offspringA, offspringB, nextSeed } = breedPair(parent, prev.intensity, parentSeed);
      return {
        ...prev,
        generation: 0,
        parent,
        parentSeed,
        offspringA,
        offspringB,
        nextSeed,
        announcement: `New Genesis specimen created at Generation 0 (seed ${parentSeed}).`,
      };
    });
  }, []);

  const updateBiomeAxis = useCallback(
    <K extends keyof EcosystemConfig>(axis: K, value: EcosystemConfig[K]) => {
      setExportStatus(null);
      setExportError(null);
      setState((prev) => {
        const ecosystem = { ...prev.ecosystem, [axis]: value };
        return {
          ...prev,
          ecosystem,
          announcement: `Biome updated to ${formatEcosystemTitle(ecosystem)}.`,
        };
      });
    },
    [],
  );

  const handleExportPng = useCallback(async () => {
    setExportStatus(null);
    setExportError(null);
    try {
      const blob = await exportBiomorphPngBlob(state.parent, {
        size: 1024,
        background: 'studio',
        title: `Biomorph Gen ${state.generation}`,
        subtitle: `Fitness ${parentFitness.score} · ${getTerrainMeta(state.ecosystem.terrain).label}`,
      });
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `biomorph-gen-${state.generation}-${state.parentSeed}.png`;
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setExportStatus('Exported 1024×1024 PNG');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'PNG export failed.');
    }
  }, [state.parent, state.generation, state.parentSeed, state.ecosystem.terrain, parentFitness.score]);

  useEffect(() => {
    if (shortcutsDisabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      const key = event.key.toLowerCase();
      if (key === '1' || event.key === 'ArrowLeft') {
        event.preventDefault();
        selectOffspring('A');
      } else if (key === '2' || event.key === 'ArrowRight') {
        event.preventDefault();
        selectOffspring('B');
      } else if (key === 'r') {
        event.preventDefault();
        randomizeBiome();
      } else if (key === 'g') {
        event.preventDefault();
        handleNewGenesis();
      } else if (key === 'q') {
        setIntensity('subtle');
      } else if (key === 'w') {
        setIntensity('moderate');
      } else if (key === 'e') {
        setIntensity('radical');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shortcutsDisabled, selectOffspring, randomizeBiome, handleNewGenesis, setIntensity]);

  const duelEntries = [
    {
      slot: state.offspringA,
      fitness: fitnessA,
      diff: diffA,
      delta: fitnessA.score - parentFitness.score,
      keyHint: '1 / ←',
    },
    {
      slot: state.offspringB,
      fitness: fitnessB,
      diff: diffB,
      delta: fitnessB.score - parentFitness.score,
      keyHint: '2 / →',
    },
  ];

  return (
    <div className="lab-shell" aria-label="Breeding Lab">
      <div className="sr-only" aria-live="polite">
        {state.announcement}
      </div>

      {/* Biome Selector & Pressures */}
      <section className="lab-panel biome-panel" aria-label="Active biome selector">
        <div className="biome-header">
          <div>
            <span className="section-eyebrow">
              Selection Pressure · {TOTAL_BIOME_COMBINATIONS} Biome Combinations
            </span>
            <h2 className="biome-title">{formatEcosystemTitle(state.ecosystem)}</h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={randomizeBiome}>
            Randomize Biome <kbd className="key-hint">R</kbd>
          </button>
        </div>

        <div className="biome-controls">
          <label className="biome-field">
            <span>Terrain</span>
            <select
              className="biome-select"
              value={state.ecosystem.terrain}
              onChange={(e) =>
                updateBiomeAxis('terrain', e.target.value as EcosystemConfig['terrain'])
              }
            >
              {TERRAINS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="biome-field">
            <span>Climate</span>
            <select
              className="biome-select"
              value={state.ecosystem.climate}
              onChange={(e) =>
                updateBiomeAxis('climate', e.target.value as EcosystemConfig['climate'])
              }
            >
              {CLIMATES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="biome-field">
            <span>Threat</span>
            <select
              className="biome-select"
              value={state.ecosystem.threat}
              onChange={(e) =>
                updateBiomeAxis('threat', e.target.value as EcosystemConfig['threat'])
              }
            >
              {THREATS.map((th) => (
                <option key={th.id} value={th.id}>
                  {th.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="pressure-strip">
          <p className="pressure-note" style={{ borderColor: `hsl(${terrainMeta.accentHue}, 70%, 55%)` }}>
            <strong>{terrainMeta.label}:</strong> {terrainMeta.pressureSummary}
          </p>
          <p className="pressure-note" style={{ borderColor: `hsl(${climateMeta.accentHue}, 70%, 55%)` }}>
            <strong>{climateMeta.label}:</strong> {climateMeta.pressureSummary}
          </p>
          <p className="pressure-note" style={{ borderColor: `hsl(${threatMeta.accentHue}, 70%, 55%)` }}>
            <strong>{threatMeta.label}:</strong> {threatMeta.pressureSummary}
          </p>
        </div>
      </section>

      {/* Lab Controls + Active Parent / Champion */}
      <section className="lab-panel parent-panel" aria-label="Current parent champion">
        <div className="parent-stage">
          <BiomorphCanvas
            genome={state.parent}
            width={112}
            height={112}
            animated
            background="studio"
            label={`Generation ${state.generation} champion biomorph`}
          />
        </div>

        <div className="parent-info">
          <div className="parent-topline">
            <div>
              <span className="section-eyebrow">Active Champion</span>
              <h3 className="parent-title">
                Generation {state.generation}{' '}
                <span className="score-pill">{parentFitness.score} fit</span>
                {parentFitness.isApexCandidate && (
                  <span className="apex-badge">Apex Candidate</span>
                )}
              </h3>
            </div>

            <div className="lab-toolbar">
              <div className="intensity-group" role="group" aria-label="Mutation intensity">
                {INTENSITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={state.intensity === opt.id}
                    className={`intensity-btn ${state.intensity === opt.id ? 'is-active' : ''}`}
                    onClick={() => setIntensity(opt.id)}
                  >
                    {opt.label} <kbd className="key-hint">{opt.keyHint}</kbd>
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-ghost" onClick={handleNewGenesis}>
                New Genesis <kbd className="key-hint">G</kbd>
              </button>
              <button type="button" className="btn btn-ghost" onClick={handleExportPng}>
                Export PNG
              </button>
            </div>
          </div>

          <div className="physiology-row" aria-label="Champion physiology">
            <span className="phys-chip">Metabolism {parentFitness.metabolicCost.toFixed(1)}</span>
            <span className="phys-chip">Visibility {parentFitness.visibilityRisk.toFixed(1)}</span>
            <span className="phys-chip">Agility {parentFitness.agility.toFixed(1)}</span>
          </div>

          <FactorChips fitness={parentFitness} maxEach={3} />

          {exportStatus && <p className="lab-status">{exportStatus}</p>}
          {exportError && (
            <p className="auth-error" role="alert">
              {exportError}
            </p>
          )}
        </div>
      </section>

      {/* 2-Way Offspring Duel */}
      <section className="duel-grid" aria-label="Offspring duel">
        {duelEntries.map(({ slot, fitness, diff, delta, keyHint }) => (
          <article key={slot.id} className="duel-card">
            <header className="duel-card-header">
              <div>
                <span className="section-eyebrow">Candidate {slot.id}</span>
                <h3>Offspring {slot.id}</h3>
              </div>
              <div className="duel-score-group">
                <span className="score-pill is-lg">{fitness.score}</span>
                <span className={`delta-pill ${deltaTone(delta)}`}>{formatDelta(delta)}</span>
                {fitness.isApexCandidate && <span className="apex-badge">Apex</span>}
              </div>
            </header>

            <div className="duel-canvas-wrap">
              <BiomorphCanvas
                genome={slot.genome}
                width={240}
                height={240}
                animated
                background="transparent"
                label={`Offspring ${slot.id}, fitness ${fitness.score}`}
              />
            </div>

            <div className="duel-details">
              <FactorChips fitness={fitness} maxEach={3} />
              <div className="diff-section">
                <span className="diff-heading">Blind mutations vs Gen {state.generation}</span>
                <DiffChips changes={diff} />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary duel-select-btn"
              onClick={() => selectOffspring(slot.id)}
            >
              Select Offspring {slot.id} <kbd className="key-hint is-on-primary">{keyHint}</kbd>
            </button>
          </article>
        ))}
      </section>

      <footer className="lab-footnote">
        <span>
          <strong>Blind mutation, cumulative selection:</strong> Mutations never inspect the biome —
          only your selection drives adaptation.
        </span>
        <span className="shortcut-summary">
          Shortcuts: <kbd className="key-hint">1</kbd>/<kbd className="key-hint">←</kbd> A ·{' '}
          <kbd className="key-hint">2</kbd>/<kbd className="key-hint">→</kbd> B ·{' '}
          <kbd className="key-hint">Q</kbd>/<kbd className="key-hint">W</kbd>/
          <kbd className="key-hint">E</kbd> intensity · <kbd className="key-hint">R</kbd> biome ·{' '}
          <kbd className="key-hint">G</kbd> genesis
        </span>
      </footer>
    </div>
  );
}
