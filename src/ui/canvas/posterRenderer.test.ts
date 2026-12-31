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
    expect(sampleLineageMilestones(items, 0)).toEqual([]);
    expect(sampleLineageMilestones(items, -2)).toEqual([]);
    expect(sampleLineageMilestones(items, 1)).toEqual([items[11]]);
    expect(sampleLineageMilestones(items, 2)).toEqual([items[0], items[11]]);
    expect(sampleLineageMilestones([], 4)).toEqual([]);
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

    // Empty lineage falls back to founder baseline prompt
    const single = makeRecordingCtx();
    drawPoster(single.ctx, {
      template: 'lineage-poster',
      title: '   ',
      genome,
      ecosystem,
      generation: 3,
      lineage: [],
    });
    expect(single.calls.some((c) => c.method === 'fillText' && c.args[0] === 'Biomorph Gen 3')).toBe(
      true,
    );
    expect(
      single.calls.some(
        (c) =>
          c.method === 'fillText' &&
          typeof c.args[0] === 'string' &&
          c.args[0].includes('Founder baseline:'),
      ),
    ).toBe(true);
  });

  it('wraps wide species-card trait pills inside the stat band and falls back on whitespace titles', () => {
    const genome = createGenesisGenome(createSeededRng(101));
    const ecosystem = {
      terrain: 'murky-swamp' as const,
      climate: 'oxygen-surge' as const,
      threat: 'apex-stalkers' as const,
    };
    const rec = makeRecordingCtx();
    // Simulate wide proportional glyphs that would overflow a single row.
    (rec.ctx as unknown as { measureText: (t: string) => { width: number } }).measureText = (t) => ({
      width: t.length * 16,
    });

    const longTitle = 'A'.repeat(70);
    drawPoster(rec.ctx, {
      template: 'species-card',
      title: longTitle,
      genome,
      ecosystem,
      generation: 12,
    });

    const titleCall = rec.calls.find(
      (c) => c.method === 'fillText' && typeof c.args[0] === 'string' && c.args[0].startsWith('AAAA'),
    );
    expect(titleCall).toBeDefined();
    expect((titleCall!.args[0] as string).endsWith('…')).toBe(true);
    expect(titleCall!.args[3]).toBe(884); // 1024 - 140

    const pillRects = rec.calls
      .filter((c) => c.method === 'fillRect')
      .map((c) => c.args as [number, number, number, number])
      .filter(([, y, , h]) => y >= 1040 && y + h <= 1160);

    for (const [x, y, w, h] of pillRects) {
      expect(x).toBeGreaterThanOrEqual(88);
      expect(x + w).toBeLessThanOrEqual(1024 - 88);
      expect(y).toBeGreaterThan(1038);
      expect(y + h).toBeLessThan(1170);
    }
  });

  it('exports PNG blobs at 1x and 2x resolutions and rejects when canvas export fails', async () => {
    const rec = makeRecordingCtx();
    let capturedW = 0;
    let capturedH = 0;
    let returnCtx: CanvasRenderingContext2D | null = rec.ctx;
    let returnBlob: Blob | null = new Blob(['png'], { type: 'image/png' });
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
        Object.defineProperty(el, 'getContext', { value: () => returnCtx });
        Object.defineProperty(el, 'toBlob', {
          value: (cb: BlobCallback) => cb(returnBlob),
        });
      }
      return el;
    });

    const genome = createGenesisGenome(createSeededRng(7));
    const ecosystem = {
      terrain: 'basalt-crags' as const,
      climate: 'geothermal-heat' as const,
      threat: 'extreme-gravity' as const,
    };

    const blob1x = await exportPosterPngBlob({
      template: 'species-card',
      title: 'Standard Plate',
      genome,
      ecosystem,
      generation: 5,
      scale: 1,
    });
    expect(blob1x.type).toBe('image/png');
    expect(capturedW).toBe(1024);
    expect(capturedH).toBe(1280);
    expect(rec.calls.some((c) => c.method === 'scale' && c.args[0] === 1 && c.args[1] === 1)).toBe(
      true,
    );

    const blob2x = await exportPosterPngBlob({
      template: 'lineage-poster',
      title: 'Hi-Res Plate',
      genome,
      ecosystem,
      generation: 5,
      scale: 2,
    });
    expect(blob2x.type).toBe('image/png');
    expect(capturedW).toBe(2560);
    expect(capturedH).toBe(1920);
    expect(rec.calls.some((c) => c.method === 'scale' && c.args[0] === 2 && c.args[1] === 2)).toBe(
      true,
    );

    returnBlob = null;
    await expect(
      exportPosterPngBlob({
        template: 'species-card',
        title: 'Fail Blob',
        genome,
        ecosystem,
        generation: 5,
      }),
    ).rejects.toThrow(/Failed to encode poster canvas to PNG blob/i);

    returnCtx = null;
    await expect(
      exportPosterPngBlob({
        template: 'species-card',
        title: 'Fail Context',
        genome,
        ecosystem,
        generation: 5,
      }),
    ).rejects.toThrow(/Could not acquire 2D canvas context/i);

    vi.restoreAllMocks();
  });
});
