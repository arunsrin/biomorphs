import {
  calculateFitness,
  encodeDna,
  formatEcosystemTitle,
  type BiomorphGenome,
  type CosmeticStyleId,
  type EcosystemConfig,
  type StudioBackdropId,
} from '../../domain';
import { drawBiomorph } from './biomorphRenderer';
import { drawStudioBackdrop } from './cosmeticLayers';

export type PosterTemplateId = 'species-card' | 'lineage-poster';

export interface PosterLineageItem {
  generation: number;
  genome: BiomorphGenome;
  fitness: number;
}

export interface DrawPosterOptions {
  template: PosterTemplateId;
  title: string;
  genome: BiomorphGenome;
  ecosystem: EcosystemConfig;
  generation: number;
  lineage?: readonly PosterLineageItem[];
  cosmeticStyle?: CosmeticStyleId;
  studioBackdrop?: StudioBackdropId;
  /** Output width multiplier (1 = base size, 2 = print hi-res). */
  scale?: 1 | 2;
}

export const POSTER_DIMENSIONS: Readonly<Record<PosterTemplateId, { width: number; height: number }>> = {
  'species-card': { width: 1024, height: 1280 },
  'lineage-poster': { width: 1280, height: 960 },
};

/**
 * Evenly samples up to `maxCount` milestone specimens along a lineage path,
 * always preserving the founder (first) and active champion (last) nodes.
 */
export function sampleLineageMilestones(
  lineage: readonly PosterLineageItem[],
  maxCount = 6,
): PosterLineageItem[] {
  if (maxCount <= 0) return [];
  if (lineage.length <= maxCount) return lineage.slice();
  if (maxCount === 1) return [lineage[lineage.length - 1]!];
  if (maxCount === 2) return [lineage[0]!, lineage[lineage.length - 1]!];

  const picked: PosterLineageItem[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < maxCount; i += 1) {
    const idx = Math.round((i * (lineage.length - 1)) / (maxCount - 1));
    if (!seen.has(idx)) {
      seen.add(idx);
      picked.push(lineage[idx]!);
    }
  }
  return picked;
}

function getPosterPalette(backdrop: StudioBackdropId, glowHue: number) {
  const isLight = backdrop === 'parchment-atlas';
  const hue = ((Number.isFinite(glowHue) ? glowHue : 190) % 360 + 360) % 360;
  return {
    isLight,
    inkPrimary: isLight ? '#2c2218' : 'rgba(241, 245, 249, 0.96)',
    inkSecondary: isLight ? '#5f4c38' : 'rgba(148, 163, 184, 0.92)',
    inkMuted: isLight ? '#7a654e' : 'rgba(148, 163, 184, 0.68)',
    border: isLight ? 'rgba(72, 56, 38, 0.42)' : 'rgba(148, 163, 184, 0.28)',
    borderInner: isLight ? 'rgba(72, 56, 38, 0.22)' : `hsla(${hue.toFixed(0)}, 75%, 65%, 0.25)`,
    cardBg: isLight ? 'rgba(255, 248, 232, 0.62)' : 'rgba(15, 23, 42, 0.56)',
    proBg: isLight ? 'rgba(21, 128, 61, 0.14)' : 'rgba(16, 185, 129, 0.18)',
    proInk: isLight ? '#166534' : '#6ee7b7',
    conBg: isLight ? 'rgba(185, 28, 28, 0.12)' : 'rgba(244, 63, 94, 0.18)',
    conInk: isLight ? '#991b1b' : '#fda4af',
    accent: isLight ? '#0f766e' : `hsl(${hue.toFixed(0)}, 85%, 68%)`,
    curveOk: isLight ? '#15803d' : '#34d399',
  };
}

function drawMuseumFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  borderColor: string,
  innerColor: string,
): void {
  const outer = 28;
  const inner = 38;
  ctx.save();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(outer, outer, width - outer * 2, height - outer * 2);

  ctx.strokeStyle = innerColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(inner, inner, width - inner * 2, height - inner * 2);

  // Corner ticks
  const tick = 18;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2.5;
  const corners: readonly [number, number, number, number][] = [
    [outer - 6, outer - 6, 1, 1],
    [width - outer + 6, outer - 6, -1, 1],
    [outer - 6, height - outer + 6, 1, -1],
    [width - outer + 6, height - outer + 6, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * tick);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * tick, cy);
    ctx.stroke();
  }
  ctx.restore();
}

function truncateText(value: string, maxChars: number): string {
  const chars = Array.from(value.trim());
  if (chars.length <= maxChars) return chars.join('');
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join('')}…`;
}

/**
 * Renders either a framed 4:5 Species Card or a 4:3 Phylogenetic Lineage Poster onto `ctx`.
 */
export function drawPoster(ctx: CanvasRenderingContext2D, options: DrawPosterOptions): void {
  const dims = POSTER_DIMENSIONS[options.template];
  const { width, height } = dims;
  const backdrop = options.studioBackdrop ?? 'studio';
  const cosmeticStyle = options.cosmeticStyle ?? 'none';
  const palette = getPosterPalette(backdrop, options.genome.glowHue);
  const safeTitle = truncateText(options.title.trim() || `Biomorph Gen ${options.generation}`, 44);
  const biomeTitle = formatEcosystemTitle(options.ecosystem);
  const maxHeaderWidth = width - 140;

  ctx.save();
  drawStudioBackdrop(ctx, width, height, backdrop, options.genome.glowHue);
  drawMuseumFrame(ctx, width, height, palette.border, palette.borderInner);

  if (options.template === 'species-card') {
    const fitness = calculateFitness(options.genome, options.ecosystem);

    // Header
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.accent;
    ctx.font = '700 20px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('BIOMORPHS  ·  FIELD SPECIMEN PLATE', width / 2, 92, maxHeaderWidth);

    ctx.fillStyle = palette.inkPrimary;
    ctx.font = '700 54px Inter, system-ui, sans-serif';
    ctx.fillText(safeTitle, width / 2, 158, maxHeaderWidth);

    ctx.fillStyle = palette.inkSecondary;
    ctx.font = '500 22px Inter, system-ui, sans-serif';
    ctx.fillText(`Generation ${options.generation}  ·  ${biomeTitle}`, width / 2, 198, maxHeaderWidth);

    // Central specimen frame
    const stageSize = 650;
    const stageX = (width - stageSize) / 2;
    const stageY = 236;
    ctx.save();
    ctx.translate(stageX, stageY);
    drawBiomorph(ctx, options.genome, stageSize, stageSize, {
      animated: false,
      detail: 'full',
      background: 'transparent',
      clearBeforeDraw: false,
      paddingRatio: 0.14,
      cosmeticStyle,
      time: 0,
    });
    ctx.restore();

    // Subtle divider line
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(88, 912);
    ctx.lineTo(width - 88, 912);
    ctx.stroke();

    // 4-Stat band
    const stats: readonly [string, string][] = [
      ['FITNESS', `${fitness.score}`],
      ['METABOLISM', fitness.metabolicCost.toFixed(1)],
      ['VISIBILITY', fitness.visibilityRisk.toFixed(1)],
      ['AGILITY', fitness.agility.toFixed(1)],
    ];
    const colW = (width - 176) / stats.length;
    stats.forEach(([label, val], idx) => {
      const x = 88 + colW * idx + colW / 2;
      ctx.fillStyle = palette.cardBg;
      ctx.fillRect(88 + colW * idx + 8, 938, colW - 16, 100);
      ctx.strokeStyle = palette.borderInner;
      ctx.strokeRect(88 + colW * idx + 8, 938, colW - 16, 100);

      ctx.fillStyle = palette.inkMuted;
      ctx.font = '700 15px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(label, x, 974);

      ctx.fillStyle = idx === 0 ? palette.accent : palette.inkPrimary;
      ctx.font = '700 38px Inter, system-ui, sans-serif';
      ctx.fillText(val, x, 1020);
    });

    // Top trait factor pills wrapped across up to 2 centered rows within the inner stat band
    const pills: { text: string; isPro: boolean }[] = [
      ...fitness.pros.slice(0, 2).map((p) => ({ text: `+${p.delta} ${p.label}`, isPro: true })),
      ...fitness.cons.slice(0, 2).map((c) => ({ text: `${c.delta} ${c.label}`, isPro: false })),
    ];
    if (pills.length > 0) {
      ctx.font = '600 17px Inter, system-ui, sans-serif';
      const maxRowWidth = width - 176;
      const padX = 14;
      const pillGap = 12;
      const rowGap = 10;

      const measured = pills.map((p) => ({
        ...p,
        width: Math.min(ctx.measureText(p.text).width + padX * 2, maxRowWidth),
      }));

      let rows: Array<typeof measured> = [];
      let currentRow: typeof measured = [];
      let currentW = 0;
      for (const pill of measured) {
        const nextW = currentRow.length === 0 ? pill.width : currentW + pillGap + pill.width;
        if (currentRow.length > 0 && nextW > maxRowWidth) {
          rows.push(currentRow);
          currentRow = [pill];
          currentW = pill.width;
        } else {
          currentRow.push(pill);
          currentW = nextW;
        }
      }
      if (currentRow.length > 0) rows.push(currentRow);

      // Guarantee at most 2 rows by splitting evenly and clamping per-pill width to fit maxRowWidth.
      if (rows.length > 2) {
        const mid = Math.ceil(measured.length / 2);
        rows = [measured.slice(0, mid), measured.slice(mid)].map((row) => {
          const slotMax = Math.max(
            60,
            (maxRowWidth - (row.length - 1) * pillGap) / Math.max(1, row.length),
          );
          return row.map((p) => ({ ...p, width: Math.min(p.width, slotMax) }));
        });
      }

      const pillH = rows.length === 1 ? 38 : 36;
      const totalH = rows.length * pillH + (rows.length - 1) * rowGap;
      const startY = Math.round(1100 - totalH / 2);

      rows.forEach((row, rIdx) => {
        const rowW =
          row.reduce((sum, p) => sum + p.width, 0) + Math.max(0, row.length - 1) * pillGap;
        let cursorX = (width - rowW) / 2;
        const pillY = startY + rIdx * (pillH + rowGap);
        for (const pill of row) {
          ctx.fillStyle = pill.isPro ? palette.proBg : palette.conBg;
          ctx.fillRect(cursorX, pillY, pill.width, pillH);
          ctx.fillStyle = pill.isPro ? palette.proInk : palette.conInk;
          ctx.textAlign = 'left';
          ctx.fillText(pill.text, cursorX + padX, pillY + Math.round(pillH * 0.68), pill.width - padX * 2);
          cursorX += pill.width + pillGap;
        }
      });
      ctx.textAlign = 'center';
    }

    // DNA fingerprint & colophon
    const dna = encodeDna(options.genome);
    const dnaPreview = dna.length > 48 ? `${dna.slice(0, 48)}…` : dna;
    ctx.fillStyle = palette.inkMuted;
    ctx.font = '500 14px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`DNA: ${dnaPreview}`, width / 2, 1170, maxHeaderWidth);

    ctx.fillStyle = palette.inkSecondary;
    ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('BLIND MUTATION · CUMULATIVE SELECTION · biomorphs.arunsr.in', width / 2, 1212, maxHeaderWidth);
  } else {
    // 'lineage-poster' (1280 x 960)
    const fallbackItem: PosterLineageItem = {
      generation: options.generation,
      genome: options.genome,
      fitness: calculateFitness(options.genome, options.ecosystem).score,
    };
    const fullLineage =
      options.lineage && options.lineage.length > 0 ? options.lineage : [fallbackItem];
    const milestones = sampleLineageMilestones(fullLineage, 6);
    const peakFit = fullLineage.reduce((m, n) => Math.max(m, n.fitness), 0);

    ctx.textAlign = 'center';
    ctx.fillStyle = palette.accent;
    ctx.font = '700 19px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('BIOMORPHS  ·  PHYLOGENETIC LINEAGE PLATE', width / 2, 88, maxHeaderWidth);

    ctx.fillStyle = palette.inkPrimary;
    ctx.font = '700 48px Inter, system-ui, sans-serif';
    ctx.fillText(safeTitle, width / 2, 146, maxHeaderWidth);

    ctx.fillStyle = palette.inkSecondary;
    ctx.font = '500 20px Inter, system-ui, sans-serif';
    ctx.fillText(
      `${fullLineage.length} Recorded Steps  ·  Peak Fitness ${peakFit}  ·  ${biomeTitle}`,
      width / 2,
      184,
      maxHeaderWidth,
    );

    // Sampled specimen medallions across center band
    const count = milestones.length;
    const areaLeft = 86;
    const areaWidth = width - areaLeft * 2;
    const cellW = areaWidth / Math.max(1, count);
    const medalSize = Math.min(200, Math.max(142, cellW * 0.84));
    const medalY = 390;

    milestones.forEach((node, idx) => {
      const cx = areaLeft + cellW * idx + cellW / 2;

      if (idx < count - 1) {
        const nextCx = areaLeft + cellW * (idx + 1) + cellW / 2;
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + medalSize * 0.5 + 4, medalY);
        ctx.lineTo(nextCx - medalSize * 0.5 - 8, medalY);
        ctx.stroke();

        // Arrow head
        const ax = nextCx - medalSize * 0.5 - 6;
        ctx.beginPath();
        ctx.moveTo(ax - 8, medalY - 6);
        ctx.lineTo(ax, medalY);
        ctx.lineTo(ax - 8, medalY + 6);
        ctx.stroke();
      }

      // Medallion background frame
      ctx.fillStyle = palette.cardBg;
      ctx.beginPath();
      ctx.arc(cx, medalY, medalSize * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = idx === count - 1 ? palette.accent : palette.border;
      ctx.lineWidth = idx === count - 1 ? 3 : 1.5;
      ctx.stroke();

      ctx.save();
      ctx.translate(cx - medalSize * 0.45, medalY - medalSize * 0.45);
      drawBiomorph(ctx, node.genome, medalSize * 0.9, medalSize * 0.9, {
        animated: false,
        detail: 'full',
        background: 'transparent',
        clearBeforeDraw: false,
        paddingRatio: 0.14,
        cosmeticStyle,
        time: 0,
      });
      ctx.restore();

      ctx.fillStyle = palette.inkPrimary;
      ctx.font = '700 20px Inter, system-ui, sans-serif';
      ctx.fillText(`Gen ${node.generation}`, cx, medalY + medalSize * 0.5 + 34);
      ctx.fillStyle = idx === count - 1 ? palette.accent : palette.inkSecondary;
      ctx.font = '600 17px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(`${node.fitness} fit`, cx, medalY + medalSize * 0.5 + 60);
    });

    // Mount Improbable fitness elevation curve across lower band
    const chartX = 96;
    const chartY = 610;
    const chartW = width - 192;
    const chartH = 220;

    ctx.fillStyle = palette.cardBg;
    ctx.fillRect(chartX, chartY, chartW, chartH);
    ctx.strokeStyle = palette.borderInner;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(chartX, chartY, chartW, chartH);

    ctx.textAlign = 'left';
    ctx.fillStyle = palette.inkMuted;
    ctx.font = '700 14px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('MOUNT IMPROBABLE  ·  CUMULATIVE FITNESS TRAJECTORY', chartX + 18, chartY + 28);

    const padX = 26;
    const padTop = 48;
    const padBot = 26;
    const plotW = chartW - padX * 2;
    const plotH = chartH - padTop - padBot;

    if (fullLineage.length >= 2) {
      ctx.strokeStyle = palette.curveOk;
      ctx.lineWidth = 3;
      ctx.beginPath();
      fullLineage.forEach((pt, idx) => {
        const px = chartX + padX + (idx / (fullLineage.length - 1)) * plotW;
        const clampedFit = Math.max(0, Math.min(100, pt.fitness));
        const py = chartY + padTop + (1 - clampedFit / 100) * plotH;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      fullLineage.forEach((pt, idx) => {
        const px = chartX + padX + (idx / (fullLineage.length - 1)) * plotW;
        const clampedFit = Math.max(0, Math.min(100, pt.fitness));
        const py = chartY + padTop + (1 - clampedFit / 100) * plotH;
        ctx.fillStyle = idx === fullLineage.length - 1 ? palette.accent : palette.curveOk;
        ctx.beginPath();
        ctx.arc(px, py, idx === fullLineage.length - 1 ? 6 : 3.5, 0, Math.PI * 2);
        ctx.fill();
      });
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = palette.inkMuted;
      ctx.font = '500 17px Inter, system-ui, sans-serif';
      ctx.fillText(
        `Founder baseline: ${fullLineage[0]!.fitness} fit — breed more generations to chart the climb.`,
        chartX + chartW / 2,
        chartY + chartH / 2 + 12,
      );
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = palette.inkSecondary;
    ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('BLIND MUTATION · CUMULATIVE SELECTION · biomorphs.arunsr.in', width / 2, 892, maxHeaderWidth);
  }

  ctx.restore();
}

/**
 * Exports a high-resolution PNG Blob of the framed poster (1x or 2x print scale).
 */
export async function exportPosterPngBlob(options: DrawPosterOptions): Promise<Blob> {
  const dims = POSTER_DIMENSIONS[options.template];
  const scale = options.scale === 2 ? 2 : 1;
  const canvas = document.createElement('canvas');
  canvas.width = dims.width * scale;
  canvas.height = dims.height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for poster export.');
  }
  ctx.scale(scale, scale);
  drawPoster(ctx, options);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to encode poster canvas to PNG blob.'));
      }
    }, 'image/png');
  });
}
