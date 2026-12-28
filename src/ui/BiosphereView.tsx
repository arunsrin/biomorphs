import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { recordCodexUnlocksLocal } from '../data/codexStorage';
import { markFieldNoteSeen } from '../data/fieldNotesStorage';
import {
  APEX_FITNESS_THRESHOLD,
  APEX_SURVIVAL_SECONDS,
  createBiosphere,
  detectCodexUnlocksForSpecimen,
  formatEcosystemTitle,
  getFieldNote,
  setBiosphereTarget,
  stepBiosphere,
  type BiomorphGenome,
  type BiosphereEvent,
  type BiosphereState,
  type EcosystemConfig,
  type ExtinctionDebrief,
} from '../domain';
import { drawBiosphereFrame, screenToWorld } from './canvas';
import './BiosphereView.css';

export type SimulationSpeed = 1 | 2 | 3;

export interface BiosphereViewProps {
  genome: BiomorphGenome;
  ecosystem: EcosystemConfig;
  generation: number;
  initialSeed?: number;
  onBackToLab: () => void;
}

interface HudSnapshot {
  status: BiosphereState['status'];
  time: number;
  health: number;
  maxHealth: number;
  energy: number;
  maxEnergy: number;
  fitness: number;
  preyEaten: number;
  predatorsRepelled: number;
  rivalsDefeated: number;
  apexTimerSeconds: number;
  apexCrowned: boolean;
  events: BiosphereEvent[];
  debrief: ExtinctionDebrief | null;
}

const FIXED_DT = 1 / 60;
const HUD_SYNC_INTERVAL_MS = 90;
const SPEED_OPTIONS: readonly SimulationSpeed[] = [1, 2, 3];

function toHudSnapshot(state: BiosphereState): HudSnapshot {
  return {
    status: state.status,
    time: state.time,
    health: state.player.stats.health,
    maxHealth: state.player.stats.maxHealth,
    energy: state.player.stats.energy,
    maxEnergy: state.player.stats.maxEnergy,
    fitness: state.player.stats.fitness,
    preyEaten: state.counters.preyEaten,
    predatorsRepelled: state.counters.predatorsRepelled,
    rivalsDefeated: state.counters.rivalsDefeated,
    apexTimerSeconds: state.counters.apexTimerSeconds,
    apexCrowned: state.counters.apexCrowned,
    events: state.events.slice(-4).reverse(),
    debrief: state.debrief,
  };
}

function barTone(ratio: number): string {
  if (ratio <= 0.28) return 'is-low';
  if (ratio <= 0.55) return 'is-mid';
  return 'is-high';
}

function isInteractiveOrEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    tag === 'BUTTON' ||
    tag === 'A' ||
    target.isContentEditable
  );
}

function isEditableOnly(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function BiosphereView({
  genome,
  ecosystem,
  generation,
  initialSeed = 20261227,
  onBackToLab,
}: BiosphereViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const backBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const tryAgainBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const seedRef = useRef<number>(initialSeed);
  const simRef = useRef<BiosphereState | null>(null);
  const propsKeyRef = useRef<string | null>(null);
  const pausedRef = useRef(false);
  const speedRef = useRef<SimulationSpeed>(1);
  const activePointerIdRef = useRef<number | null>(null);

  const initKey = `${initialSeed}:${ecosystem.terrain}:${ecosystem.climate}:${ecosystem.threat}:${generation}`;
  if (simRef.current === null || propsKeyRef.current !== initKey) {
    // Only allocate a fresh biosphere when uninitialized or when launch props actually change.
    seedRef.current = initialSeed;
    simRef.current = createBiosphere({ genome, ecosystem, seed: initialSeed });
    propsKeyRef.current = initKey;
  }

  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<SimulationSpeed>(1);
  const [hud, setHud] = useState<HudSnapshot>(() => toHudSnapshot(simRef.current!));

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!canvas || !sim) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBiosphereFrame(ctx, width, height, sim);
  }, []);

  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const width = Math.max(320, Math.round(rect.width || window.innerWidth || 1200));
    const height = Math.max(240, Math.round(rect.height || window.innerHeight || 700));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    renderCanvas();
  }, [renderCanvas]);

  const handleRestart = useCallback(() => {
    seedRef.current = (seedRef.current + 9973) >>> 0;
    simRef.current = createBiosphere({ genome, ecosystem, seed: seedRef.current });
    pausedRef.current = false;
    setPaused(false);
    setHud(toHudSnapshot(simRef.current));
    renderCanvas();
  }, [genome, ecosystem, renderCanvas]);

  const togglePause = useCallback(() => {
    if (simRef.current?.status === 'extinct') return;
    setPaused((prev) => {
      const next = !prev;
      pausedRef.current = next;
      return next;
    });
  }, []);

  const changeSpeed = useCallback((nextSpeed: SimulationSpeed) => {
    if (simRef.current?.status === 'extinct') return;
    speedRef.current = nextSpeed;
    setSpeed(nextSpeed);
  }, []);

  // Capture trigger focus on mount, focus the arena Back control, and restore on exit.
  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    backBtnRef.current?.focus();
    return () => {
      previousFocusRef.current?.focus();
    };
  }, []);

  // Sync HUD & reset pause when launched with a different specimen/biome.
  const syncedKeyRef = useRef<string>(initKey);
  useEffect(() => {
    if (syncedKeyRef.current === initKey) return;
    syncedKeyRef.current = initKey;
    pausedRef.current = false;
    setPaused(false);
    if (simRef.current) {
      setHud(toHudSnapshot(simRef.current));
    }
    renderCanvas();
  }, [initKey, renderCanvas]);

  // Focus & trap Tab inside the Extinction Debrief dialog when open.
  const isExtinct = hud.status === 'extinct' && hud.debrief !== null;
  useEffect(() => {
    recordCodexUnlocksLocal(detectCodexUnlocksForSpecimen(genome, ecosystem));
  }, [genome, ecosystem]);

  useEffect(() => {
    if (!isExtinct) return;
    markFieldNoteSeen('selection-pressure');
    recordCodexUnlocksLocal(['concept:selection-pressure']);
    tryAgainBtnRef.current?.focus();

    const handleTrapKey = (event: KeyboardEvent) => {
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

    window.addEventListener('keydown', handleTrapKey);
    return () => window.removeEventListener('keydown', handleTrapKey);
  }, [isExtinct]);

  // Responsive canvas sizing via ResizeObserver + fallback window resize.
  useEffect(() => {
    syncCanvasSize();
    const container = containerRef.current;
    if (typeof ResizeObserver !== 'undefined' && container) {
      const observer = new ResizeObserver(syncCanvasSize);
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', syncCanvasSize);
    return () => window.removeEventListener('resize', syncCanvasSize);
  }, [syncCanvasSize]);

  // Main fixed-timestep simulation + Canvas 2D render loop.
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let accumulator = 0;
    let lastHudSync = lastTs;
    let lastStatus = simRef.current?.status ?? 'running';

    const tick = (now: number) => {
      const frameDt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const sim = simRef.current;
      if (sim && !pausedRef.current) {
        accumulator += frameDt * speedRef.current;
        let steps = 0;
        let nextSim = sim;
        while (accumulator >= FIXED_DT && steps < 12) {
          nextSim = stepBiosphere(nextSim, FIXED_DT);
          accumulator -= FIXED_DT;
          steps += 1;
        }
        if (steps >= 12) accumulator = 0;
        simRef.current = nextSim;

        renderCanvas();

        const statusChanged = nextSim.status !== lastStatus;
        if (statusChanged || now - lastHudSync >= HUD_SYNC_INTERVAL_MS) {
          lastStatus = nextSim.status;
          lastHudSync = now;
          setHud(toHudSnapshot(nextSim));
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [renderCanvas]);

  // Keyboard shortcuts: Escape (back), Space (pause/resume outside controls), 1/2/3 (speed while active).
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onBackToLab();
        return;
      }
      if (simRef.current?.status === 'extinct') return;

      if (event.key === ' ') {
        if (isInteractiveOrEditable(event.target)) return;
        event.preventDefault();
        togglePause();
      } else if (!isEditableOnly(event.target)) {
        if (event.key === '1') changeSpeed(1);
        else if (event.key === '2') changeSpeed(2);
        else if (event.key === '3') changeSpeed(3);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBackToLab, togglePause, changeSpeed]);

  const applySteeringPointer = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      const sim = simRef.current;
      if (!canvas || !sim || sim.status === 'extinct') return;
      const rect = canvas.getBoundingClientRect();
      const target = screenToWorld(clientX, clientY, rect, sim.bounds);
      simRef.current = setBiosphereTarget(sim, target);
      if (pausedRef.current) {
        renderCanvas();
      }
    },
    [renderCanvas],
  );

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    activePointerIdRef.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events in tests/older browsers may not support capture.
    }
    applySteeringPointer(event.clientX, event.clientY);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== event.pointerId) return;
    applySteeringPointer(event.clientX, event.clientY);
  };

  const handlePointerRelease = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== event.pointerId) return;
    activePointerIdRef.current = null;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors for synthetic pointer events.
    }
  };

  const energyPct = Math.round((hud.energy / Math.max(1, hud.maxEnergy)) * 100);
  const healthPct = Math.round((hud.health / Math.max(1, hud.maxHealth)) * 100);
  const showApexProgress =
    hud.fitness >= APEX_FITNESS_THRESHOLD && !hud.apexCrowned && hud.status === 'running';

  return (
    <div
      ref={containerRef}
      className="biosphere-screen"
      role="region"
      aria-label="Living Biosphere simulation"
    >
      <canvas
        ref={canvasRef}
        className="biosphere-canvas"
        aria-label="Interactive biosphere arena — click or tap to steer"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerRelease}
        onPointerCancel={handlePointerRelease}
      />

      {/* Top Floating HUD */}
      <header className="bio-hud-top">
        <div className="bio-hud-left">
          <button
            ref={backBtnRef}
            type="button"
            className="btn btn-ghost bio-back-btn"
            onClick={onBackToLab}
          >
            ← Lab
          </button>
          <div className="bio-title-block">
            <span className="bio-eyebrow">
              Living Biosphere · Gen {generation} · {hud.fitness} fit
              {hud.apexCrowned && <strong className="bio-apex-pill">Apex</strong>}
            </span>
            <h2 className="bio-biome-title">{formatEcosystemTitle(ecosystem)}</h2>
          </div>
        </div>

        <div className="bio-controls">
          <div className="bio-speed-group" role="group" aria-label="Simulation speed">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={isExtinct}
                aria-pressed={speed === opt}
                className={`bio-speed-btn ${speed === opt ? 'is-active' : ''}`}
                onClick={() => changeSpeed(opt)}
              >
                {opt}×
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-ghost bio-ctrl-btn"
            disabled={isExtinct}
            onClick={togglePause}
          >
            {paused ? 'Resume' : 'Pause'}
          </button>

          <button type="button" className="btn btn-ghost bio-ctrl-btn" onClick={handleRestart}>
            Restart
          </button>
        </div>
      </header>

      {/* Bottom Floating HUD */}
      <footer className="bio-hud-bottom">
        <div className="bio-vitals-panel">
          <div className="bio-meter">
            <div className="bio-meter-head">
              <span>Health</span>
              <span>{healthPct}%</span>
            </div>
            <div
              className="bio-meter-track"
              role="progressbar"
              aria-label="Health"
              aria-valuenow={healthPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`bio-meter-fill is-health ${barTone(healthPct / 100)}`}
                style={{ width: `${healthPct}%` }}
              />
            </div>
          </div>

          <div className="bio-meter">
            <div className="bio-meter-head">
              <span>Energy</span>
              <span>{energyPct}%</span>
            </div>
            <div
              className="bio-meter-track"
              role="progressbar"
              aria-label="Energy"
              aria-valuenow={energyPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`bio-meter-fill is-energy ${barTone(energyPct / 100)}`}
                style={{ width: `${energyPct}%` }}
              />
            </div>
          </div>

          <div className="bio-stats-row">
            <span>{hud.time.toFixed(1)}s</span>
            <span>Prey {hud.preyEaten}</span>
            <span>Repelled {hud.predatorsRepelled}</span>
            <span>Rivals {hud.rivalsDefeated}</span>
          </div>

          {showApexProgress && (
            <div className="bio-apex-progress">
              Apex Dominance {hud.apexTimerSeconds.toFixed(1)}s / {APEX_SURVIVAL_SECONDS}s
            </div>
          )}
        </div>

        <div
          className="bio-ticker"
          aria-label="Biosphere event log"
          aria-live="polite"
          aria-relevant="additions"
        >
          {hud.events.length === 0 ? (
            <p className="bio-hint">
              Click or tap anywhere to steer · Leave idle for autonomous survival
            </p>
          ) : (
            hud.events.map((evt) => (
              <p key={evt.id} className={`bio-event is-${evt.severity}`}>
                {evt.message}
              </p>
            ))
          )}
        </div>
      </footer>

      {/* Extinction Debrief Modal */}
      {isExtinct && hud.debrief && (
        <div className="bio-modal-backdrop" role="presentation">
          <div
            ref={dialogRef}
            className="bio-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="extinction-debrief-title"
          >
            <span className="bio-debrief-eyebrow">Lineage Ended</span>
            <h3 id="extinction-debrief-title" className="bio-debrief-title">
              {hud.debrief.headline}
            </h3>
            <p className="bio-debrief-summary">{hud.debrief.summary}</p>

            <div className="bio-debrief-grid">
              <div className="bio-debrief-stat">
                <span className="bio-debrief-label">Survived</span>
                <strong>{hud.debrief.survivedSeconds.toFixed(1)}s</strong>
              </div>
              <div className="bio-debrief-stat">
                <span className="bio-debrief-label">Peak Fit</span>
                <strong>{hud.debrief.peakFitness}</strong>
              </div>
              <div className="bio-debrief-stat">
                <span className="bio-debrief-label">Prey</span>
                <strong>{hud.debrief.preyEaten}</strong>
              </div>
              <div className="bio-debrief-stat">
                <span className="bio-debrief-label">Repelled</span>
                <strong>{hud.debrief.predatorsRepelled}</strong>
              </div>
            </div>

            {(hud.debrief.dominantPros.length > 0 || hud.debrief.dominantCons.length > 0) && (
              <div className="bio-debrief-traits">
                {hud.debrief.dominantPros.map((label) => (
                  <span key={`pro-${label}`} className="factor-chip is-pro">
                    + {label}
                  </span>
                ))}
                {hud.debrief.dominantCons.map((label) => (
                  <span key={`con-${label}`} className="factor-chip is-con">
                    − {label}
                  </span>
                ))}
              </div>
            )}

            <p className="bio-debrief-tip">
              <strong>Field Note · {getFieldNote('selection-pressure').title}:</strong>{' '}
              {hud.debrief.adaptiveTip} {getFieldNote('selection-pressure').summary}
            </p>

            <div className="bio-debrief-actions">
              <button
                ref={tryAgainBtnRef}
                type="button"
                className="btn btn-primary"
                onClick={handleRestart}
              >
                Try Again
              </button>
              <button type="button" className="btn btn-ghost" onClick={onBackToLab}>
                Return to Breeding Lab
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
