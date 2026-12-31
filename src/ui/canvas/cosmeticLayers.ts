import type { BiomorphGenome, CosmeticStyleId, StudioBackdropId } from '../../domain';
import type { BiomorphLayout } from './biomorphLayout';

function hsl(h: number, s: number, l: number, a = 1): string {
  const safeH = Number.isFinite(h) ? h : 0;
  const hue = ((safeH % 360) + 360) % 360;
  return a >= 1
    ? `hsl(${hue.toFixed(1)}, ${s}%, ${l}%)`
    : `hsla(${hue.toFixed(1)}, ${s}%, ${l}%, ${a.toFixed(3)})`;
}

/**
 * Draws collector-grade studio backdrops behind a specimen without altering creature anatomy.
 */
export function drawStudioBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  backdrop: StudioBackdropId,
  glowHue: number,
): void {
  if (backdrop === 'obsidian-grid') {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      Math.min(width, height) * 0.05,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78,
    );
    grad.addColorStop(0, '#0f1c2e');
    grad.addColorStop(0.6, '#09111d');
    grad.addColorStop(1, '#04070d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const step = Math.max(16, Math.round(Math.min(width, height) / 10));
    ctx.save();
    ctx.strokeStyle = hsl(glowHue, 70, 62, 0.14);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; x < width; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
    }
    for (let y = step; y < height; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();

    // Subtle specimen crosshair ticks
    ctx.strokeStyle = hsl(glowHue, 80, 68, 0.28);
    ctx.strokeRect(10.5, 10.5, width - 21, height - 21);
    ctx.restore();
    return;
  }

  if (backdrop === 'parchment-atlas') {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.46,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78,
    );
    grad.addColorStop(0, '#f5ecd7');
    grad.addColorStop(0.68, '#e8dac0');
    grad.addColorStop(1, '#d3be98');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Archival naturalist plate border & corner ticks
    ctx.save();
    const inset = Math.max(8, Math.round(Math.min(width, height) * 0.04));
    ctx.strokeStyle = 'rgba(72, 56, 38, 0.35)';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
    ctx.strokeStyle = 'rgba(72, 56, 38, 0.18)';
    ctx.strokeRect(inset + 4, inset + 4, width - (inset + 4) * 2, height - (inset + 4) * 2);
    ctx.restore();
    return;
  }

  if (backdrop === 'nebula-glass') {
    const grad = ctx.createRadialGradient(
      width * 0.35,
      height * 0.3,
      Math.min(width, height) * 0.04,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.85,
    );
    grad.addColorStop(0, '#2a1b4a');
    grad.addColorStop(0.5, '#121933');
    grad.addColorStop(1, '#050814');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    const pools: readonly [number, number, number, number][] = [
      [0.24, 0.32, 0.36, glowHue + 40],
      [0.76, 0.68, 0.4, glowHue - 50],
      [0.7, 0.25, 0.26, glowHue + 140],
    ];
    for (const [px, py, pr, hue] of pools) {
      const r = Math.min(width, height) * pr;
      const g = ctx.createRadialGradient(width * px, height * py, 0, width * px, height * py, r);
      g.addColorStop(0, hsl(hue, 88, 65, 0.2));
      g.addColorStop(1, hsl(hue, 88, 55, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
    return;
  }

  // Default 'studio' dark watchmaker backdrop
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    Math.min(width, height) * 0.05,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72,
  );
  grad.addColorStop(0, '#16243d');
  grad.addColorStop(0.55, '#0f172a');
  grad.addColorStop(1, '#070b14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const tint = ctx.createRadialGradient(
    width * 0.5,
    height * 0.46,
    0,
    width * 0.5,
    height * 0.46,
    Math.min(width, height) * 0.46,
  );
  tint.addColorStop(0, hsl(glowHue, 85, 60, 0.14));
  tint.addColorStop(1, hsl(glowHue, 85, 50, 0));
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Draws behind-body cosmetic layers (particle wakes / aurora trails).
 */
export function drawCosmeticUnderlay(
  ctx: CanvasRenderingContext2D,
  layout: BiomorphLayout,
  genome: BiomorphGenome,
  style: CosmeticStyleId,
  time: number,
): void {
  if (style !== 'aurora-trail') return;
  const cx = layout.bounds.centerX;
  const bottomY = layout.bounds.centerY + layout.bounds.height * 0.22;
  const span = Math.max(24, layout.bounds.height * 0.42);

  ctx.save();
  for (let i = 0; i < 3; i += 1) {
    const phase = time * 1.9 + i * 1.25;
    const hue = genome.glowHue + i * 38;
    ctx.strokeStyle = hsl(hue, 92, 70, 0.32 - i * 0.06);
    ctx.lineWidth = Math.max(2.2, layout.bounds.width * 0.032 - i * 0.6);
    ctx.lineCap = 'round';
    ctx.beginPath();
    const xBase = cx + (i - 1) * layout.bounds.width * 0.11;
    ctx.moveTo(xBase, bottomY);
    ctx.bezierCurveTo(
      xBase + Math.sin(phase) * 14,
      bottomY + span * 0.36,
      xBase - Math.cos(phase * 0.85) * 18,
      bottomY + span * 0.7,
      xBase + Math.sin(phase * 1.15) * 12,
      bottomY + span,
    );
    ctx.stroke();
  }

  for (let m = 0; m < 8; m += 1) {
    const p = time * 1.4 + m * 0.9;
    const mx = cx + Math.sin(p * 1.3 + m) * layout.bounds.width * 0.34;
    const my = bottomY + ((m / 8) * 0.95 + 0.05) * span;
    const mr = 1.6 + ((m * 3) % 3) * 0.7;
    ctx.fillStyle = hsl(genome.glowHue + m * 24, 96, 78, 0.55);
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws above-body cosmetic overlays (iridescent sheen or crystalline facets).
 */
export function drawCosmeticOverlay(
  ctx: CanvasRenderingContext2D,
  layout: BiomorphLayout,
  genome: BiomorphGenome,
  style: CosmeticStyleId,
  time: number,
): void {
  if (style === 'iridescent') {
    const shift = Math.sin(time * 1.6) * 12;
    ctx.save();
    for (const seg of layout.segments) {
      const rx = seg.rx;
      const ry = seg.ry;
      const sheen = ctx.createLinearGradient(
        seg.cx - rx + shift * 0.4,
        seg.cy - ry,
        seg.cx + rx + shift * 0.4,
        seg.cy + ry,
      );
      sheen.addColorStop(0, hsl(genome.primaryHue + 50, 95, 76, 0.42));
      sheen.addColorStop(0.5, hsl(genome.glowHue + 130, 95, 80, 0.3));
      sheen.addColorStop(1, hsl(genome.secondaryHue + 220, 92, 72, 0.38));

      ctx.fillStyle = sheen;
      ctx.beginPath();
      ctx.ellipse(seg.cx, seg.cy, rx * 0.96, ry * 0.96, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (style === 'crystalline') {
    ctx.save();
    for (const seg of layout.segments) {
      const rx = seg.rx * 0.84;
      const ry = seg.ry * 0.84;
      ctx.fillStyle = hsl(genome.glowHue + 15, 92, 86, 0.28);
      ctx.strokeStyle = hsl(genome.glowHue + 35, 98, 92, 0.72);
      ctx.lineWidth = 1.1;

      ctx.beginPath();
      ctx.moveTo(seg.cx, seg.cy - ry);
      ctx.lineTo(seg.cx + rx * 0.85, seg.cy - ry * 0.15);
      ctx.lineTo(seg.cx, seg.cy + ry * 0.82);
      ctx.lineTo(seg.cx - rx * 0.85, seg.cy - ry * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner facet ridge
      ctx.beginPath();
      ctx.moveTo(seg.cx, seg.cy - ry);
      ctx.lineTo(seg.cx, seg.cy + ry * 0.82);
      ctx.moveTo(seg.cx - rx * 0.85, seg.cy - ry * 0.15);
      ctx.lineTo(seg.cx + rx * 0.85, seg.cy - ry * 0.15);
      ctx.stroke();
    }

    // Orbiting prismatic glint sparks
    const sparkCount = 4;
    for (let i = 0; i < sparkCount; i += 1) {
      const angle = time * 0.9 + (i * Math.PI * 2) / sparkCount;
      const dist = Math.max(layout.bounds.width, layout.bounds.height) * 0.38;
      const sx = layout.bounds.centerX + Math.cos(angle) * dist * 0.75;
      const sy = layout.bounds.centerY + Math.sin(angle) * dist * 0.75;
      const r = 3.2;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r * 0.55, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r * 0.55, sy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
