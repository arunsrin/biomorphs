import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playSound } from '../data/soundEngine';
import {
  CLIMATES,
  createSeededRng,
  createWildSimulation,
  DEFAULT_WILD_BOUNDS,
  formatEcosystemTitle,
  getWildSummary,
  MAX_WILD_POPULATION,
  randomEcosystem,
  setWildMutationIntensity,
  shiftWildBiome,
  stepWildSimulation,
  TERRAINS,
  THREATS,
  type BiomorphGenome,
  type EcosystemConfig,
  type MutationIntensity,
  type WildHistorySample,
  type WildSimulationState,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import { drawWildFrame } from './canvas/wildRenderer';
import './WildEvolutionView.css';

export interface WildEvolutionViewProps {
  initialGenome: BiomorphGenome;
  initialEcosystem: EcosystemConfig;
  onBackToLab: () => void;
  onSendToLab: (genome: BiomorphGenome, biome: EcosystemConfig) => void;
  onEnterBiosphere: (genome: BiomorphGenome, biome: EcosystemConfig, generation: number) => void;
}

const SPEED_OPTIONS = [1, 2, 4, 8] as const;
const INTENSITY_OPTIONS: readonly { id: MutationIntensity; label: string }[] = [
  { id: 'subtle', label: 'Subtle' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'radical', label: 'Radical' },
];

function isEditableShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target.isContentEditable;
}

interface HudSnapshot {
  status: WildSimulationState['status'];
  timeSec: number;
  ecosystem: EcosystemConfig;
  intensity: MutationIntensity;
  births: number;
  deaths: number;
  population: number;
  avgFitness: number;
  maxFitness: number;
  avgGeneration: number;
  activeLineages: number;
  dominantLineageId: number | null;
  dominantLineageCount: number;
  bestEverGenome: BiomorphGenome;
  bestEverFitness: number;
  bestEverGeneration: number;
  topGenome: BiomorphGenome | null;
  topFitness: number;
  topGeneration: number;
  topLineageId: number | null;
  history: WildHistorySample[];
  events: WildSimulationState['events'];
}

function snapshotFromState(sim: WildSimulationState): HudSnapshot {
  const summary = getWildSummary(sim);
  return {
    status: sim.status,
    timeSec: sim.timeSec,
    ecosystem: sim.ecosystem,
    intensity: sim.intensity,
    births: sim.births,
    deaths: sim.deaths,
    population: summary.population,
    avgFitness: summary.avgFitness,
    maxFitness: summary.maxFitness,
    avgGeneration: summary.avgGeneration,
    activeLineages: summary.activeLineages,
    dominantLineageId: summary.dominantLineageId,
    dominantLineageCount: summary.dominantLineageCount,
    bestEverGenome: sim.bestEverGenome,
    bestEverFitness: sim.bestEverFitness,
    bestEverGeneration: sim.bestEverGeneration,
    topGenome: summary.topOrganism?.genome ?? null,
    topFitness: summary.topOrganism?.fitness ?? 0,
    topGeneration: summary.topOrganism?.generation ?? 0,
    topLineageId: summary.topOrganism?.lineageId ?? null,
    history: sim.history.slice(),
    events: sim.events.slice(0, 12),
  };
}

function buildLinePath(
  samples: readonly WildHistorySample[],
  valueOf: (s: WildHistorySample) => number,
  maxVal: number,
  width: number,
  height: number,
): string {
  if (samples.length < 2) return '';
  const padX = 6;
  const padY = 8;
  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);
  return samples
    .map((s, idx) => {
      const x = padX + (idx / (samples.length - 1)) * innerW;
      const clamped = Math.max(0, Math.min(maxVal, valueOf(s)));
      const y = padY + (1 - clamped / maxVal) * innerH;
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function getEffectiveDpr(): number {
  if (typeof window === 'undefined' || !Number.isFinite(window.devicePixelRatio)) return 1;
  return Math.max(1, Math.min(2, window.devicePixelRatio));
}

export function WildEvolutionView({
  initialGenome,
  initialEcosystem,
  onBackToLab,
  onSendToLab,
  onEnterBiosphere,
}: WildEvolutionViewProps) {
  const seedCounterRef = useRef(918273);
  const simRef = useRef<WildSimulationState | null>(null);
  if (simRef.current === null) {
    simRef.current = createWildSimulation({
      ecosystem: initialEcosystem,
      seedGenome: initialGenome,
      intensity: 'moderate',
      seed: seedCounterRef.current,
    });
  }
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(() => snapshotFromState(simRef.current!));
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEED_OPTIONS)[number]>(2);

  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onBackToLab();
        return;
      }
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableShortcutTarget(event.target)) return;

      if (event.key === ' ') {
        if (event.target instanceof HTMLElement && event.target.tagName === 'BUTTON') return;
        event.preventDefault();
        setPaused((prev) => !prev);
      } else if (event.key === '1') {
        setSpeed(1);
      } else if (event.key === '2') {
        setSpeed(2);
      } else if (event.key === '3') {
        setSpeed(4);
      } else if (event.key === '4') {
        setSpeed(8);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBackToLab]);

  useEffect(() => {
    let rafId = 0;
    let lastMs = performance.now();
    let hudAccum = 0;
    let lastRenderedTime = -1;
    let lastRenderedSim: WildSimulationState | null = null;

    const renderCanvas = () => {
      const canvas = canvasRef.current;
      const sim = simRef.current;
      if (!canvas || !sim) return;
      const dpr = getEffectiveDpr();
      const targetW = Math.round(DEFAULT_WILD_BOUNDS.width * dpr);
      const targetH = Math.round(DEFAULT_WILD_BOUNDS.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      drawWildFrame(ctx, sim, DEFAULT_WILD_BOUNDS.width, DEFAULT_WILD_BOUNDS.height);
      ctx.restore();
      lastRenderedTime = sim.timeSec;
      lastRenderedSim = sim;
    };

    renderCanvas();

    const loop = (nowMs: number) => {
      const elapsed = Math.min(0.1, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const sim = simRef.current;

      if (sim && !pausedRef.current && sim.status === 'running') {
        const substeps = speedRef.current;
        const stepDt = Math.min(0.05, elapsed);
        for (let i = 0; i < substeps; i += 1) {
          stepWildSimulation(sim, stepDt);
          if (sim.organisms.length === 0) break;
        }
        renderCanvas();
        hudAccum += elapsed;
        if (hudAccum >= 0.25 || sim.organisms.length === 0) {
          hudAccum = 0;
          setHud(snapshotFromState(sim));
        }
      } else if (sim && (sim !== lastRenderedSim || sim.timeSec !== lastRenderedTime)) {
        renderCanvas();
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const handleRestart = useCallback(
    (useChampionSeed: boolean) => {
      const current = simRef.current!;
      seedCounterRef.current += 104729;
      simRef.current = createWildSimulation({
        ecosystem: current.ecosystem,
        seedGenome: useChampionSeed ? initialGenome : undefined,
        intensity: current.intensity,
        seed: seedCounterRef.current,
      });
      setPaused(false);
      setHud(snapshotFromState(simRef.current));
      playSound('genesis');
    },
    [initialGenome],
  );

  const handleIntensity = useCallback((intensity: MutationIntensity) => {
    simRef.current = setWildMutationIntensity(simRef.current!, intensity);
    setHud(snapshotFromState(simRef.current));
  }, []);

  const handleBiomeShift = useCallback((nextEcosystem: EcosystemConfig) => {
    simRef.current = shiftWildBiome(simRef.current!, nextEcosystem);
    setHud(snapshotFromState(simRef.current));
    playSound('biome-shift');
  }, []);

  const handleRandomizeBiome = useCallback(() => {
    const current = simRef.current!;
    seedCounterRef.current += 7919;
    const rng = createSeededRng(seedCounterRef.current);
    let next = randomEcosystem(rng);
    if (
      next.terrain === current.ecosystem.terrain &&
      next.climate === current.ecosystem.climate &&
      next.threat === current.ecosystem.threat
    ) {
      next = randomEcosystem(createSeededRng(seedCounterRef.current + 31));
    }
    handleBiomeShift(next);
  }, [handleBiomeShift]);

  const sparkW = 280;
  const sparkH = 112;
  const avgFitPath = useMemo(
    () => buildLinePath(hud.history, (s) => s.avgFitness, 100, sparkW, sparkH),
    [hud.history],
  );
  const maxFitPath = useMemo(
    () => buildLinePath(hud.history, (s) => s.maxFitness, 100, sparkW, sparkH),
    [hud.history],
  );
  const popPath = useMemo(
    () => buildLinePath(hud.history, (s) => s.population, MAX_WILD_POPULATION, sparkW, sparkH),
    [hud.history],
  );

  const featuredGenome = hud.topGenome ?? hud.bestEverGenome;
  const featuredFitness = hud.topGenome ? hud.topFitness : hud.bestEverFitness;
  const featuredGen = hud.topGenome ? hud.topGeneration : hud.bestEverGeneration;

  return (
    <section
      className="wild-overlay"
      role="region"
      aria-label="Wild Evolution natural selection simulation"
    >
      <header className="wild-topbar">
        <div className="wild-title-group">
          <span className="section-eyebrow">Hands-Off Natural Selection</span>
          <h2 className="wild-title">Wild Evolution · {formatEcosystemTitle(hud.ecosystem)}</h2>
          <p className="wild-subtitle">
            No human breeding choices — organisms survive, reproduce with blind mutation, and adapt
            strictly through natural selection.
          </p>
        </div>

        <div className="wild-controls">
          <button
            type="button"
            className="btn btn-ghost"
            aria-pressed={paused}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? 'Resume' : 'Pause'}
          </button>

          <div className="wild-segmented" role="group" aria-label="Simulation speed">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={speed === opt}
                className={`wild-seg-btn ${speed === opt ? 'is-active' : ''}`}
                onClick={() => setSpeed(opt)}
              >
                {opt}×
              </button>
            ))}
          </div>

          <div className="wild-segmented" role="group" aria-label="Mutation rate">
            {INTENSITY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={hud.intensity === opt.id}
                className={`wild-seg-btn ${hud.intensity === opt.id ? 'is-active' : ''}`}
                onClick={() => handleIntensity(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button type="button" className="btn btn-ghost" onClick={() => handleRestart(true)}>
            Seed Champion
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => handleRestart(false)}>
            Random Founders
          </button>
          <button type="button" className="btn btn-primary" onClick={onBackToLab}>
            Back to Lab
          </button>
        </div>
      </header>

      <div className="wild-layout">
        <div className="wild-arena-col">
          <div className="wild-canvas-frame">
            <canvas
              ref={canvasRef}
              className="wild-canvas"
              role="img"
              aria-label={`Wild Evolution arena with ${hud.population} living biomorphs`}
            />
            {hud.status === 'extinct' && (
              <div className="wild-extinct-banner" role="alert">
                <h3>Mass Extinction</h3>
                <p>
                  All lineages perished after {hud.timeSec.toFixed(0)}s. Peak survivor reached
                  Generation {hud.bestEverGeneration} at {hud.bestEverFitness} fit.
                </p>
                <div className="wild-controls">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleRestart(true)}
                  >
                    Restart with Champion
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => handleRestart(false)}
                  >
                    Random Founders
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="wild-biome-bar" aria-label="Shift environment live">
            <span className="section-eyebrow">Shift Biome Live:</span>
            <select
              className="biome-select"
              aria-label="Wild terrain"
              value={hud.ecosystem.terrain}
              onChange={(e) =>
                handleBiomeShift({
                  ...hud.ecosystem,
                  terrain: e.target.value as EcosystemConfig['terrain'],
                })
              }
            >
              {TERRAINS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <select
              className="biome-select"
              aria-label="Wild climate"
              value={hud.ecosystem.climate}
              onChange={(e) =>
                handleBiomeShift({
                  ...hud.ecosystem,
                  climate: e.target.value as EcosystemConfig['climate'],
                })
              }
            >
              {CLIMATES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              className="biome-select"
              aria-label="Wild threat"
              value={hud.ecosystem.threat}
              onChange={(e) =>
                handleBiomeShift({
                  ...hud.ecosystem,
                  threat: e.target.value as EcosystemConfig['threat'],
                })
              }
            >
              {THREATS.map((th) => (
                <option key={th.id} value={th.id}>
                  {th.label}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-ghost" onClick={handleRandomizeBiome}>
              Randomize
            </button>
          </div>

          <div className="wild-stats-grid" aria-label="Population statistics">
            <div className="wild-stat-card">
              <span className="wild-stat-label">Population</span>
              <span className="wild-stat-value">{hud.population} / {MAX_WILD_POPULATION}</span>
            </div>
            <div className="wild-stat-card">
              <span className="wild-stat-label">Avg Fitness</span>
              <span className="wild-stat-value">{hud.avgFitness.toFixed(1)}</span>
            </div>
            <div className="wild-stat-card">
              <span className="wild-stat-label">Peak Fitness</span>
              <span className="wild-stat-value">{hud.maxFitness}</span>
            </div>
            <div className="wild-stat-card">
              <span className="wild-stat-label">Avg Gen</span>
              <span className="wild-stat-value">{hud.avgGeneration.toFixed(1)}</span>
            </div>
            <div className="wild-stat-card">
              <span className="wild-stat-label">Lineages</span>
              <span className="wild-stat-value">{hud.activeLineages}</span>
            </div>
            <div className="wild-stat-card">
              <span className="wild-stat-label">Births / Deaths</span>
              <span className="wild-stat-value">
                {hud.births} / {hud.deaths}
              </span>
            </div>
          </div>
        </div>

        <aside className="wild-side-col">
          <div className="wild-panel">
            <div className="wild-panel-head">
              <h3>{hud.topGenome ? 'Top Living Survivor' : 'Best Recorded Survivor'}</h3>
              <span className="score-pill">{featuredFitness} fit</span>
            </div>
            <div className="wild-top-body">
              <BiomorphCanvas
                genome={featuredGenome}
                width={92}
                height={92}
                animated
                background="studio"
                label={`Top wild survivor, Generation ${featuredGen}, Fitness ${featuredFitness}`}
              />
              <div className="wild-top-meta">
                <span>
                  <strong>Gen {featuredGen}</strong>
                  {hud.topLineageId !== null ? ` · Lineage #${hud.topLineageId}` : ''}
                </span>
                <span>Elapsed: {hud.timeSec.toFixed(0)}s</span>
                <span>
                  Best: <strong>{hud.bestEverFitness} fit</strong> · Gen {hud.bestEverGeneration}
                </span>
              </div>
            </div>
            <div className="wild-top-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onSendToLab(featuredGenome, hud.ecosystem)}
              >
                Send to Lab
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onEnterBiosphere(featuredGenome, hud.ecosystem, featuredGen)}
              >
                Biosphere
              </button>
            </div>
          </div>

          <div className="wild-panel">
            <h3>Natural Selection Curve</h3>
            <svg
              className="wild-sparkline"
              viewBox={`0 0 ${sparkW} ${sparkH}`}
              role="img"
              aria-label="Chart of population size, average fitness, and max fitness over time"
            >
              {popPath && (
                <path d={popPath} fill="none" stroke="rgba(148, 163, 184, 0.7)" strokeWidth="1.5" />
              )}
              {avgFitPath && (
                <path d={avgFitPath} fill="none" stroke="var(--accent-primary)" strokeWidth="2" />
              )}
              {maxFitPath && (
                <path d={maxFitPath} fill="none" stroke="var(--status-ok)" strokeWidth="1.6" />
              )}
            </svg>
            <div className="wild-legend">
              <span>
                <span className="wild-legend-dot" style={{ background: 'var(--status-ok)' }} />
                Peak Fit
              </span>
              <span>
                <span className="wild-legend-dot" style={{ background: 'var(--accent-primary)' }} />
                Avg Fit
              </span>
              <span>
                <span
                  className="wild-legend-dot"
                  style={{ background: 'rgba(148, 163, 184, 0.7)' }}
                />
                Pop
              </span>
            </div>
          </div>

          <div className="wild-panel">
            <h3>Selection Log</h3>
            <ul className="wild-event-list" aria-live="polite">
              {hud.events.map((ev) => (
                <li key={ev.id} className={`wild-event-item is-${ev.kind}`}>
                  {ev.message}
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </section>
  );
}
