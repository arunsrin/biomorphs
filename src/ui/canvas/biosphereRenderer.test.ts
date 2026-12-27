import { describe, expect, it, vi } from 'vitest';
import {
  CLIMATES,
  createBiosphere,
  createGenesisGenome,
  createSeededRng,
  setBiosphereTarget,
  TERRAINS,
  THREATS,
} from '../../domain';
import { computeArenaTransform, drawBiosphereFrame, screenToWorld } from './biosphereRenderer';

function createMockCtx() {
  const calls: string[] = [];
  const noop = () => {};
  const grad = { addColorStop: vi.fn() };
  const ctx = {
    save: vi.fn(() => calls.push('save')),
    restore: vi.fn(() => calls.push('restore')),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    arc: vi.fn(() => calls.push('arc')),
    ellipse: vi.fn(),
    rect: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    setLineDash: vi.fn(() => calls.push('setLineDash')),
    createRadialGradient: vi.fn(() => grad),
    createLinearGradient: vi.fn(() => grad),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    font: '',
    textAlign: 'left',
    fillText: vi.fn(noop),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('biosphereRenderer', () => {
  it('computes contain-fit transform and round-trips screenToWorld with clamping', () => {
    const bounds = { width: 1200, height: 700 };
    const t = computeArenaTransform(1200, 900, bounds);
    expect(t.scale).toBeCloseTo(1, 5);
    expect(t.offsetX).toBeCloseTo(0, 5);
    expect(t.offsetY).toBeCloseTo(100, 5);

    const rect = { left: 20, top: 30, width: 1200, height: 900 };
    expect(screenToWorld(620, 480, rect, bounds)).toEqual({ x: 600, y: 350 });
    expect(screenToWorld(-50, -50, rect, bounds)).toEqual({ x: 0, y: 0 });
    expect(screenToWorld(2000, 2000, rect, bounds)).toEqual({ x: 1200, y: 700 });

    const wide = computeArenaTransform(1800, 700, bounds);
    expect(wide.offsetX).toBeGreaterThan(0);
    expect(wide.offsetY).toBeCloseTo(0, 5);
  });

  it('draws full biosphere frames across all terrains, climates, threats, target beacon, and apex aura', () => {
    const genome = createGenesisGenome(createSeededRng(42));
    const { ctx, calls } = createMockCtx();

    for (let i = 0; i < TERRAINS.length; i += 1) {
      const ecosystem = {
        terrain: TERRAINS[i]!.id,
        climate: CLIMATES[i % CLIMATES.length]!.id,
        threat: THREATS[i % THREATS.length]!.id,
      };
      let state = createBiosphere({ genome, ecosystem, seed: 100 + i });
      state = setBiosphereTarget(state, { x: 400, y: 300 });
      state.status = i === 0 ? 'apex' : 'running';
      if (state.predators[0]) state.predators[0].hp = state.predators[0].maxHp * 0.5;
      if (state.predators[0]) state.predators[0].state = 'chase';
      if (state.rivals[0]) state.rivals[0].health = state.rivals[0].maxHealth * 0.5;

      drawBiosphereFrame(ctx, 1024, 640, state);
    }

    const saves = calls.filter((c) => c === 'save').length;
    const restores = calls.filter((c) => c === 'restore').length;
    expect(saves).toBeGreaterThan(0);
    expect(saves).toBe(restores);
    expect(calls).toContain('setLineDash');
    expect(calls).toContain('arc');
    expect(ctx.clearRect).not.toHaveBeenCalled();
  });
});
