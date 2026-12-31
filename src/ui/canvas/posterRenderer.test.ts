import { describe, expect, it, vi } from 'vitest';
import { createGenesisGenome, createSeededRng } from '../../domain';
import {
  drawPoster,
  exportPosterPngBlob,
  sampleLineageMilestones,
  type PosterLineageItem,
} from './posterRenderer';

function makeRecordingCtx() {
  const calls: { method: string; args: unknown[] }[] = [];
  let depth = 0;
  const record = (method: string) =>
    vi.fn((...args: unknown[]) => {
      calls.push({ method, args });
      if (method === 'save') depth += 1;
      if (method === 'restore') depth -= 1;
    });
  const grad = { addColorStop: vi.fn() };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'start',
    save: record('save'),
    restore: record('restore'),
    clearRect: record('clearRect'),
    fillRect: record('fillRect'),
    strokeRect: record('strokeRect'),
    translate: record('translate'),
    rotate: record('rotate'),
    scale: record('scale'),
    setTransform: record('setTransform'),
    beginPath: record('beginPath'),
    closePath: record('closePath'),
    moveTo: record('moveTo'),
    lineTo: record('lineTo'),
    quadraticCurveTo: record('quadraticCurveTo'),
    bezierCurveTo: record('bezierCurveTo'),
    ellipse: record('ellipse'),
    arc: record('arc'),
    clip: record('clip'),
    fill: record('fill'),
    stroke: record('stroke'),
    fillText: record('fillText'),
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
    createLinearGradient: vi.fn(() => grad),
    createRadialGradient: vi.fn(() => grad),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls, saveDepth: () => depth };
}

describe('posterRenderer', () => {
  it('samples lineage milestones evenly while preserving first and last', () => {
    const g = createGenesisGenome(createSeededRng(1));
    const items: PosterLineageItem[] = Array.from({ length: 12 }, (_, i) => ({
      generation: i,
      genome: g,
      fitness: 50 + i * 3,
    }));

    const sampled = sampleLineageMilestones(items, 6);
    expect(sampled).toHaveLength(6);
    expect(sampled[0]?.generation).toBe(0);
    expect(sampled[sampled.length - 1]?.generation).toBe(11);
    expect(sampleLineageMilestones(items.slice(0, 3), 6)).toHaveLength(3);
  });

  it('draws both species-card and lineage-poster templates with balanced save/restore', () => {
    const genome = createGenesisGenome(createSeededRng(42));
    const ecosystem = {
      terrain: 'murky-swamp' as const,
      climate: 'oxygen-surge' as const,
      threat: 'apex-stalkers' as const,
    };

    const card = makeRecordingCtx();
    drawPoster(card.ctx, {
      template: 'species-card',
      title: 'Apex Plate',
      genome,
      ecosystem,
      generation: 7,
      studioBackdrop: 'parchment-atlas',
      cosmeticStyle: 'crystalline',
    });
    expect(card.saveDepth()).toBe(0);
    expect(card.calls.some((c) => c.method === 'fillText' && c.args[0] === 'Apex Plate')).toBe(true);

    const poster = makeRecordingCtx();
    drawPoster(poster.ctx, {
      template: 'lineage-poster',
      title: 'Evolutionary Climb',
      genome,
      ecosystem,
      generation: 4,
      lineage: [
        { generation: 0, genome, fitness: 60 },
        { generation: 2, genome, fitness: 74 },
        { generation: 4, genome, fitness: 88 },
      ],
      studioBackdrop: 'obsidian-grid',
      cosmeticStyle: 'aurora-trail',
    });
    expect(poster.saveDepth()).toBe(0);
    expect(
      poster.calls.some((c) => c.method === 'fillText' && c.args[0] === 'Evolutionary Climb'),
    ).toBe(true);
  });

  it('exports PNG blobs at 1x and 2x resolutions', async () => {
    const rec = makeRecordingCtx();
    let capturedW = 0;
    let capturedH = 0;
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreate(tag);
      if (tag === 'canvas') {
        Object.defineProperty(el, 'width', {
          get: () => capturedW,
          set: (v: number) => {
            capturedW = v;
          },
        });
        Object.defineProperty(el, 'height', {
          get: () => capturedH,
          set: (v: number) => {
            capturedH = v;
          },
        });
        Object.defineProperty(el, 'getContext', { value: () => rec.ctx });
        Object.defineProperty(el, 'toBlob', {
          value: (cb: BlobCallback) => cb(new Blob(['png'], { type: 'image/png' })),
        });
      }
      return el;
    });

    const genome = createGenesisGenome(createSeededRng(7));
    const blob = await exportPosterPngBlob({
      template: 'lineage-poster',
      title: 'Hi-Res Plate',
      genome,
      ecosystem: { terrain: 'basalt-crags', climate: 'geothermal-heat', threat: 'extreme-gravity' },
      generation: 5,
      scale: 2,
    });
    expect(blob.type).toBe('image/png');
    expect(capturedW).toBe(2560);
    expect(capturedH).toBe(1920);
    vi.restoreAllMocks();
  });
});
