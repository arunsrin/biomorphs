import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isSoundMuted,
  playSound,
  resetSoundEngineForTests,
  setSoundMuted,
  subscribeSoundMuted,
  toggleSoundMuted,
} from './soundEngine';

describe('soundEngine', () => {
  const origAudioContext = window.AudioContext;
  const origVibrate = navigator.vibrate;

  beforeEach(() => {
    localStorage.clear();
    resetSoundEngineForTests();
  });

  afterEach(() => {
    window.AudioContext = origAudioContext;
    Object.defineProperty(navigator, 'vibrate', {
      value: origVibrate,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it('persists mute state and notifies subscribers', () => {
    const listener = vi.fn();
    const unsub = subscribeSoundMuted(listener);

    expect(isSoundMuted()).toBe(false);
    setSoundMuted(true);
    expect(isSoundMuted()).toBe(true);
    expect(listener).toHaveBeenCalledWith(true);

    expect(toggleSoundMuted()).toBe(false);
    expect(isSoundMuted()).toBe(false);
    expect(listener).toHaveBeenCalledWith(false);

    unsub();
    setSoundMuted(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('synthesizes Web Audio oscillators and calls navigator.vibrate only when unmuted', () => {
    const start = vi.fn();
    const stop = vi.fn();
    const connect = vi.fn();
    const oscMock = {
      type: 'sine' as OscillatorType,
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect,
      start,
      stop,
    };
    const gainMock = {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect,
    };
    const createOscillator = vi.fn(() => oscMock);
    const createGain = vi.fn(() => gainMock);

    window.AudioContext = vi.fn(function () {
      return {
        state: 'running',
        currentTime: 0,
        destination: {},
        resume: vi.fn().mockResolvedValue(undefined),
        suspend: vi.fn().mockResolvedValue(undefined),
        createOscillator,
        createGain,
      };
    }) as unknown as typeof AudioContext;

    const vibrateSpy = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateSpy,
      configurable: true,
    });

    // Silent when muted
    setSoundMuted(true);
    playSound('crit-leap');
    expect(createOscillator).not.toHaveBeenCalled();
    expect(vibrateSpy).not.toHaveBeenCalled();

    // Plays harmonic chime + haptic pulse when unmuted
    setSoundMuted(false);
    playSound('crit-leap');
    expect(createOscillator).toHaveBeenCalledTimes(4);
    expect(start).toHaveBeenCalledTimes(4);
    expect(stop).toHaveBeenCalledTimes(4);
    expect(vibrateSpy).toHaveBeenCalledWith([16, 24, 22]);

    // Selection pitch cue works safely with negative delta
    playSound('select', { delta: -8 });
    expect(createOscillator).toHaveBeenCalledTimes(6);
  });
});
