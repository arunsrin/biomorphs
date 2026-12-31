import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANTENNA_TIP_TYPES,
  createGenesisGenome,
  createSeededRng,
  EYE_COUNTS,
  HEAD_APPARATUS_TYPES,
  LIMB_TIP_TYPES,
  MARKINGS_STYLES,
  mutateGenome,
  type BiomorphGenome,
} from '../../domain';
import {
  drawBiomorph,
  exportBiomorphPngBlob,
  exportBiomorphPngDataUrl,
} from './biomorphRenderer';

interface RecordingContext {
  ctx: CanvasRenderingContext2D;
  calls: { method: string; args: unknown[] }[];
  saveDepth: () => number;
}

function createMockGradient() {
  return {
    addColorStop: vi.fn(),
  };
}

function createRecordingContext(): RecordingContext {
  const calls: { method: string; args: unknown[] }[] = [];
  let depth = 0;

  const record = (method: string) =>
    vi.fn((...args: unknown[]) => {
      calls.push({ method, args });
      if (method === 'save') depth += 1;
      if (method === 'restore') depth -= 1;
    });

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
    createLinearGradient: vi.fn(() => {
      calls.push({ method: 'createLinearGradient', args: [] });
      return createMockGradient();
    }),
    createRadialGradient: vi.fn(() => {
      calls.push({ method: 'createRadialGradient', args: [] });
      return createMockGradient();
    }),
  } as unknown as CanvasRenderingContext2D;

  return { ctx, calls, saveDepth: () => depth };
}

function baseGenome(): BiomorphGenome {
  return createGenesisGenome(createSeededRng(12345));
}

describe('biomorphRenderer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('draws every limb tip, antenna tip, head apparatus, marking style, eye count, and serration state cleanly', () => {
    const template = baseGenome();

    for (const tipType of LIMB_TIP_TYPES) {
      for (const antennaTip of ANTENNA_TIP_TYPES) {
        for (const headApparatus of HEAD_APPARATUS_TYPES) {
          const genome: BiomorphGenome = {
            ...template,
            limbPairs: template.limbPairs.map((l) => ({ ...l, tipType })),
            antennaCount: antennaTip === 'feather' ? 4 : 2,
            antennaTip,
            headApparatus,
            serrations: headApparatus === 'serrated-jaws' || tipType === 'claw',
          };
          const rec = createRecordingContext();
          drawBiomorph(rec.ctx, genome, 280, 280, { time: 0.4, detail: 'full' });
          expect(rec.saveDepth()).toBe(0);
          expect(rec.calls.some((c) => c.method === 'ellipse')).toBe(true);
        }
      }
    }

    for (const markingsStyle of MARKINGS_STYLES) {
      for (const eyeCount of EYE_COUNTS) {
        const genome: BiomorphGenome = {
          ...template,
          markingsStyle,
          markingsCount: 6,
          eyeCount,
        };
        const rec = createRecordingContext();
        drawBiomorph(rec.ctx, genome, 240, 240, { background: 'studio' });
        expect(rec.saveDepth()).toBe(0);
      }
    }
  });

  it('handles zero antennae, zero markings, zero glow, and thumbnail detail mode', () => {
    const genome: BiomorphGenome = {
      ...baseGenome(),
      antennaCount: 0,
      markingsCount: 0,
      glowIntensity: 0,
      serrations: false,
    };

    const fullRec = createRecordingContext();
    drawBiomorph(fullRec.ctx, genome, 280, 280, { detail: 'full' });

    const thumbRec = createRecordingContext();
    drawBiomorph(thumbRec.ctx, genome, 56, 56, {
      detail: 'thumbnail',
      animated: false,
      background: '#0f172a',
      facingAngle: Math.PI / 4,
    });

    expect(fullRec.saveDepth()).toBe(0);
    expect(thumbRec.saveDepth()).toBe(0);
    expect(thumbRec.calls.length).toBeLessThan(fullRec.calls.length);
    expect(thumbRec.calls.some((c) => c.method === 'rotate')).toBe(true);
  });

  it('skips drawing when canvas dimensions are non-positive', () => {
    const rec = createRecordingContext();
    drawBiomorph(rec.ctx, baseGenome(), 0, 100);
    drawBiomorph(rec.ctx, baseGenome(), 100, -1);
    expect(rec.calls).toHaveLength(0);
  });

  it('changes rendered coordinates across animation timestamps', () => {
    const rng = createSeededRng(77);
    const mutated = mutateGenome(baseGenome(), 'radical', rng);
    const recA = createRecordingContext();
    const recB = createRecordingContext();

    drawBiomorph(recA.ctx, mutated, 280, 280, { time: 0, animated: true });
    drawBiomorph(recB.ctx, mutated, 280, 280, { time: 0.7, animated: true });

    const ellipsesA = recA.calls.filter((c) => c.method === 'ellipse').map((c) => c.args);
    const ellipsesB = recB.calls.filter((c) => c.method === 'ellipse').map((c) => c.args);
    expect(ellipsesA.length).toBeGreaterThan(0);
    expect(ellipsesA).not.toEqual(ellipsesB);
  });

  it('exports a 1024x1024 PNG blob and data URL with optional caption text', async () => {
    const rec = createRecordingContext();
    let capturedWidth = 0;
    let capturedHeight = 0;
    const origCreate = document.createElement.bind(document);

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreate(tagName);
      if (tagName === 'canvas') {
        const canvas = el as HTMLCanvasElement;
        Object.defineProperty(canvas, 'getContext', {
          value: () => {
            capturedWidth = canvas.width;
            capturedHeight = canvas.height;
            return rec.ctx;
          },
        });
        Object.defineProperty(canvas, 'toBlob', {
          value: (cb: BlobCallback, type?: string) => {
            cb(new Blob(['png-bytes'], { type: type ?? 'image/png' }));
          },
        });
        Object.defineProperty(canvas, 'toDataURL', {
          value: (type?: string) => `data:${type ?? 'image/png'};base64,AAAA`,
        });
      }
      return el;
    });

    const blob = await exportBiomorphPngBlob(baseGenome(), {
      title: 'Apex Specimen',
      subtitle: 'Gen 4',
    });
    expect(blob.type).toBe('image/png');
    expect(capturedWidth).toBe(1024);
    expect(capturedHeight).toBe(1024);
    expect(rec.calls.some((c) => c.method === 'fillText' && c.args[0] === 'Apex Specimen')).toBe(
      true,
    );

    const dataUrl = exportBiomorphPngDataUrl(baseGenome(), { size: 512, background: 'transparent' });
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(capturedWidth).toBe(512);
    expect(capturedHeight).toBe(512);
    expect(rec.saveDepth()).toBe(0);
  });

  it('ignores non-positive scaleOverride and non-finite facingAngle', () => {
    const rec = createRecordingContext();
    drawBiomorph(rec.ctx, baseGenome(), 240, 240, {
      scaleOverride: -2,
      facingAngle: Number.POSITIVE_INFINITY,
    });
    const scaleCall = rec.calls.find((c) => c.method === 'scale');
    expect(scaleCall).toBeDefined();
    expect((scaleCall?.args[0] as number)).toBeGreaterThan(0);
    const rotateCalls = rec.calls.filter((c) => c.method === 'rotate');
    expect(rotateCalls.every((c) => Number.isFinite(c.args[0]))).toBe(true);
    expect(rec.saveDepth()).toBe(0);
  });

  it('rejects exportBiomorphPngBlob when toBlob returns null', async () => {
    const rec = createRecordingContext();
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreate(tagName);
      if (tagName === 'canvas') {
        Object.defineProperty(el, 'getContext', { value: () => rec.ctx });
        Object.defineProperty(el, 'toBlob', { value: (cb: BlobCallback) => cb(null) });
      }
      return el;
    });

    await expect(exportBiomorphPngBlob(baseGenome(), { size: Number.NaN })).rejects.toThrow(
      /PNG blob/,
    );
  });

  it('renders all cosmetic styles and studio backdrops with balanced save/restore', () => {
    const styles = ['none', 'iridescent', 'crystalline', 'aurora-trail'] as const;
    const backdrops = ['studio', 'obsidian-grid', 'parchment-atlas', 'nebula-glass'] as const;
    for (const cosmeticStyle of styles) {
      for (const studioBackdrop of backdrops) {
        const rec = createRecordingContext();
        drawBiomorph(rec.ctx, baseGenome(), 240, 240, {
          background: 'studio',
          cosmeticStyle,
          studioBackdrop,
          time: 1.25,
        });
        expect(rec.saveDepth()).toBe(0);
      }
    }
  });
});
