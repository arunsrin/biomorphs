/**
 * Procedural Web Audio API synthesizer + optional navigator.vibrate haptics.
 * Lazy AudioContext creation ensures zero autoplay warnings and safe SSR/jsdom execution.
 */

export type SoundCue =
  | 'select'
  | 'crit-leap'
  | 'crit-miss'
  | 'biome-shift'
  | 'stamp'
  | 'pin'
  | 'save'
  | 'genesis';

export interface PlaySoundOptions {
  /** Optional fitness delta hint to subtly pitch-shift selection chimes. */
  delta?: number;
}

const STORAGE_KEY = 'biomorphs.sound.v1';

let memoryMuted: boolean | null = null;
let sharedCtx: AudioContext | null = null;
const listeners = new Set<(muted: boolean) => void>();

function readStoredMuted(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === '1') return true;
      if (raw === '0') return false;
    }
  } catch {
    // Ignore storage access errors
  }
  return memoryMuted ?? false;
}

function writeStoredMuted(muted: boolean): void {
  memoryMuted = muted;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
    }
  } catch {
    // Ignore storage quota/blocked errors
  }
}

export function isSoundMuted(): boolean {
  return readStoredMuted();
}

export function setSoundMuted(muted: boolean): void {
  writeStoredMuted(muted);
  if (muted && sharedCtx && sharedCtx.state === 'running') {
    void sharedCtx.suspend().catch(() => {});
  }
  for (const listener of listeners) {
    listener(muted);
  }
}

export function toggleSoundMuted(): boolean {
  const next = !isSoundMuted();
  setSoundMuted(next);
  if (!next) {
    playSound('pin');
  }
  return next;
}

export function subscribeSoundMuted(listener: (muted: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (typeof AudioCtor !== 'function') return null;
  try {
    if (!sharedCtx || sharedCtx.state === 'closed') {
      sharedCtx = new AudioCtor();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function triggerHaptic(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported or blocked haptics
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
  endFreq?: number,
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + Math.min(0.015, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

/**
 * Plays a gentle synthesized Web Audio cue and optional device vibration.
 * Completely silent and side-effect-free when muted or unsupported.
 */
export function playSound(cue: SoundCue, options: PlaySoundOptions = {}): void {
  if (isSoundMuted()) return;

  switch (cue) {
    case 'select':
      triggerHaptic(10);
      break;
    case 'crit-leap':
      triggerHaptic([16, 24, 22]);
      break;
    case 'crit-miss':
      triggerHaptic(28);
      break;
    case 'biome-shift':
      triggerHaptic(10);
      break;
    case 'stamp':
      triggerHaptic([20, 28, 36]);
      break;
    case 'pin':
      triggerHaptic(8);
      break;
    case 'save':
      triggerHaptic(12);
      break;
    case 'genesis':
      triggerHaptic(14);
      break;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (cue) {
      case 'select': {
        const delta = options.delta ?? 0;
        const clamped = Math.max(-10, Math.min(12, delta));
        const baseFreq = 392 * Math.pow(2, clamped / 24);
        playTone(ctx, baseFreq, 0, 0.14, 0.08, 'triangle');
        playTone(ctx, baseFreq * 1.5, 0.03, 0.12, 0.03, 'sine');
        break;
      }
      case 'crit-leap':
        playTone(ctx, 523.25, 0, 0.16, 0.07, 'triangle');
        playTone(ctx, 659.25, 0.055, 0.18, 0.07, 'triangle');
        playTone(ctx, 783.99, 0.11, 0.22, 0.075, 'sine');
        playTone(ctx, 1046.5, 0.165, 0.34, 0.06, 'sine');
        break;
      case 'crit-miss':
        playTone(ctx, 220, 0, 0.18, 0.07, 'sawtooth', 146.83);
        playTone(ctx, 164.81, 0.05, 0.2, 0.05, 'triangle', 130.81);
        break;
      case 'biome-shift':
        playTone(ctx, 260, 0, 0.2, 0.05, 'sine', 390);
        playTone(ctx, 390, 0.06, 0.22, 0.04, 'triangle', 520);
        break;
      case 'stamp':
        playTone(ctx, 523.25, 0, 0.36, 0.07, 'triangle');
        playTone(ctx, 659.25, 0.07, 0.38, 0.065, 'sine');
        playTone(ctx, 783.99, 0.14, 0.42, 0.065, 'sine');
        playTone(ctx, 1046.5, 0.21, 0.5, 0.06, 'sine');
        break;
      case 'pin':
        playTone(ctx, 660, 0, 0.06, 0.05, 'sine', 580);
        break;
      case 'save':
        playTone(ctx, 587.33, 0, 0.14, 0.06, 'triangle');
        playTone(ctx, 880, 0.08, 0.24, 0.055, 'sine');
        break;
      case 'genesis':
        playTone(ctx, 293.66, 0, 0.16, 0.05, 'sine');
        playTone(ctx, 440, 0.06, 0.2, 0.05, 'triangle');
        playTone(ctx, 587.33, 0.12, 0.26, 0.05, 'sine');
        break;
    }
  } catch {
    // Never let audio playback errors disrupt gameplay
  }
}

/** Test-only helper to reset cached AudioContext & mute state. */
export function resetSoundEngineForTests(): void {
  memoryMuted = null;
  sharedCtx = null;
  listeners.clear();
}
