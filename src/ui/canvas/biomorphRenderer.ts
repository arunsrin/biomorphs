import type { BiomorphGenome, CosmeticStyleId, StudioBackdropId } from '../../domain';
import {
  computeBiomorphLayout,
  computeFitScale,
  type ComputedAntenna,
  type ComputedEye,
  type ComputedLimb,
  type ComputedSegment,
} from './biomorphLayout';
import { drawCosmeticOverlay, drawCosmeticUnderlay, drawStudioBackdrop } from './cosmeticLayers';

export type BiomorphDetailLevel = 'full' | 'thumbnail';

export interface RenderBiomorphOptions {
  /** Animation clock in seconds (drives breathing, limb sway, wing flutter, glow pulse). */
  time?: number;
  /** Disable sinusoidal animation offsets for static canonical poses. */
  animated?: boolean;
  /** 'thumbnail' trims micro-specular details for crisp fast rendering at small sizes. */
  detail?: BiomorphDetailLevel;
  /** Canvas backdrop: 'transparent' (default), 'studio', or any valid CSS color string. */
  background?: 'transparent' | 'studio' | string;
  /** Optional collector studio backdrop (used when background === 'studio'). Zero fitness impact. */
  studioBackdrop?: StudioBackdropId;
  /** Optional cosmetic visual overlay (zero fitness or survival impact). */
  cosmeticStyle?: CosmeticStyleId;
  /** Fractional padding margin around the fitted creature bounds (default 0.14). */
  paddingRatio?: number;
  /** Optional rotation in radians (0 = head pointing up / -Y). */
  facingAngle?: number;
  /** Optional explicit scale override (bypasses auto-fit; useful for Biosphere arena sizing). */
  scaleOverride?: number;
  /** Whether to draw the bioluminescent ambient halo behind the organism (default true). */
  showGlowAura?: boolean;
  /** Clear the canvas rect before drawing (default true; set false when compositing onto a shared arena). */
  clearBeforeDraw?: boolean;
}

export interface ExportBiomorphPngOptions extends Omit<RenderBiomorphOptions, 'background'> {
  /** Output pixel width/height (default 1024x1024). */
  size?: number;
  /** Backdrop style for exported card (default 'studio'). */
  background?: 'transparent' | 'studio' | string;
  /** Optional specimen display name printed near the bottom edge. */
  title?: string;
  /** Optional secondary caption (e.g., generation or fitness summary). */
  subtitle?: string;
}

function hsl(h: number, s: number, l: number, a = 1): string {
  const safeH = Number.isFinite(h) ? h : 0;
  const hue = ((safeH % 360) + 360) % 360;
  return a >= 1
    ? `hsl(${hue.toFixed(1)}, ${s}%, ${l}%)`
    : `hsla(${hue.toFixed(1)}, ${s}%, ${l}%, ${a.toFixed(3)})`;
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  background: RenderBiomorphOptions['background'],
  glowHue: number,
  studioBackdrop: StudioBackdropId = 'studio',
): void {
  if (!background || background === 'transparent') return;

  if (background === 'studio') {
    drawStudioBackdrop(ctx, width, height, studioBackdrop, glowHue);
    return;
  }

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
}

function drawGlowAura(
  ctx: CanvasRenderingContext2D,
  genome: BiomorphGenome,
  cx: number,
  cy: number,
  radius: number,
  breathPhase: number,
): void {
  if (genome.glowIntensity <= 0.02) return;
  const pulse = 1 + breathPhase * 0.06;
  const alpha = Math.min(0.45, genome.glowIntensity * (0.34 + breathPhase * 0.06));
  const auraGrad = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius * 1.15 * pulse);
  auraGrad.addColorStop(0, hsl(genome.glowHue, 92, 62, alpha));
  auraGrad.addColorStop(0.5, hsl(genome.glowHue, 86, 52, alpha * 0.35));
  auraGrad.addColorStop(1, hsl(genome.glowHue, 80, 45, 0));
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.15 * pulse, 0, Math.PI * 2);
  ctx.fill();
}

function drawWingMembrane(
  ctx: CanvasRenderingContext2D,
  limb: ComputedLimb,
  genome: BiomorphGenome,
  fullDetail: boolean,
): void {
  const { side, attach, joint, tip, length2 } = limb;
  const span = Math.max(18, length2 * 0.92);
  const trailX = tip.x - side * span * 0.18;
  const trailY = tip.y + span * 0.62;
  const rootX = attach.x;
  const rootY = attach.y + span * 0.32;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(attach.x, attach.y);
  ctx.quadraticCurveTo(joint.x, joint.y - span * 0.35, tip.x, tip.y);
  ctx.quadraticCurveTo(trailX + side * span * 0.12, trailY - span * 0.08, trailX, trailY);
  ctx.quadraticCurveTo(
    (rootX + trailX) * 0.5,
    rootY + span * 0.25,
    rootX,
    rootY,
  );
  ctx.closePath();

  const wingGrad = ctx.createLinearGradient(attach.x, attach.y, tip.x, trailY);
  wingGrad.addColorStop(0, hsl(genome.secondaryHue, 75, 60, 0.36));
  wingGrad.addColorStop(0.55, hsl(genome.glowHue, 85, 68, 0.26));
  wingGrad.addColorStop(1, hsl(genome.primaryHue, 70, 54, 0.16));
  ctx.fillStyle = wingGrad;
  ctx.fill();

  ctx.strokeStyle = hsl(genome.glowHue, 80, 74, 0.52);
  ctx.lineWidth = Math.max(0.8, limb.thickness * 0.24);
  ctx.stroke();

  if (fullDetail) {
    ctx.strokeStyle = hsl(genome.glowHue, 85, 82, 0.35);
    ctx.lineWidth = Math.max(0.6, limb.thickness * 0.16);
    for (const frac of [0.35, 0.62, 0.84]) {
      ctx.beginPath();
      ctx.moveTo(
        attach.x + (joint.x - attach.x) * frac * 0.7,
        attach.y + (joint.y - attach.y) * frac * 0.7,
      );
      ctx.quadraticCurveTo(
        joint.x + side * span * 0.05,
        joint.y + span * 0.16 * frac,
        rootX + (trailX - rootX) * frac,
        rootY + (trailY - rootY) * frac,
      );
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawLimbTip(
  ctx: CanvasRenderingContext2D,
  limb: ComputedLimb,
  genome: BiomorphGenome,
): void {
  const { tip, joint, thickness, tipType } = limb;
  const dir = Math.atan2(tip.y - joint.y, tip.x - joint.x);

  if (tipType === 'taper' || tipType === 'wing') return;

  ctx.save();
  ctx.translate(tip.x, tip.y);
  ctx.rotate(dir);

  if (tipType === 'claw') {
    const clawLen = Math.max(6, thickness * 1.9);
    ctx.strokeStyle = hsl(genome.secondaryHue, 45, 76, 0.95);
    ctx.lineWidth = Math.max(1.2, thickness * 0.42);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -thickness * 0.15);
    ctx.quadraticCurveTo(clawLen * 0.65, -clawLen * 0.7, clawLen, -clawLen * 0.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, thickness * 0.15);
    ctx.quadraticCurveTo(clawLen * 0.65, clawLen * 0.7, clawLen, clawLen * 0.12);
    ctx.stroke();
  } else if (tipType === 'pad') {
    const padR = Math.max(3.8, thickness * 1.05);
    const padGrad = ctx.createRadialGradient(-padR * 0.25, -padR * 0.25, 0.5, 0, 0, padR);
    padGrad.addColorStop(0, hsl(genome.secondaryHue, 65, 72));
    padGrad.addColorStop(1, hsl(genome.primaryHue, 55, 34));
    ctx.fillStyle = padGrad;
    ctx.beginPath();
    ctx.ellipse(padR * 0.25, 0, padR * 1.15, padR * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hsl(genome.primaryHue, 60, 22, 0.85);
    ctx.lineWidth = Math.max(0.8, thickness * 0.22);
    ctx.stroke();
  } else if (tipType === 'glow-orb') {
    const orbR = Math.max(4.2, thickness * 1.15);
    const glowR = orbR * (2.1 + genome.glowIntensity * 0.9);
    const halo = ctx.createRadialGradient(0, 0, orbR * 0.2, 0, 0, glowR);
    halo.addColorStop(0, hsl(genome.glowHue, 100, 86, 0.9));
    halo.addColorStop(0.35, hsl(genome.glowHue, 95, 62, 0.55));
    halo.addColorStop(1, hsl(genome.glowHue, 90, 50, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hsl(genome.glowHue, 100, 88);
    ctx.beginPath();
    ctx.arc(0, 0, orbR * 0.72, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawLimb(
  ctx: CanvasRenderingContext2D,
  limb: ComputedLimb,
  genome: BiomorphGenome,
  fullDetail: boolean,
): void {
  const { attach, joint, tip, thickness, tipType } = limb;

  if (tipType === 'wing') {
    drawWingMembrane(ctx, limb, genome, fullDetail);
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Dark outline pass for crisp contrast against dark & bright backgrounds
  ctx.strokeStyle = hsl(genome.primaryHue, 45, 14, 0.85);
  ctx.lineWidth = thickness + 1.6;
  ctx.beginPath();
  ctx.moveTo(attach.x, attach.y);
  ctx.lineTo(joint.x, joint.y);
  ctx.stroke();

  ctx.lineWidth = Math.max(1.8, thickness * 0.78) + 1.4;
  ctx.beginPath();
  ctx.moveTo(joint.x, joint.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.stroke();

  // Inner shaded chitin pass
  const segGrad = ctx.createLinearGradient(attach.x, attach.y, tip.x, tip.y);
  segGrad.addColorStop(0, hsl(genome.primaryHue, 62, 42));
  segGrad.addColorStop(0.55, hsl(genome.secondaryHue, 66, 50));
  segGrad.addColorStop(1, hsl(genome.secondaryHue, 58, 36));
  ctx.strokeStyle = segGrad;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(attach.x, attach.y);
  ctx.lineTo(joint.x, joint.y);
  ctx.stroke();

  ctx.lineWidth = Math.max(1.2, thickness * 0.72);
  ctx.beginPath();
  ctx.moveTo(joint.x, joint.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.stroke();

  // Joint articulation knuckle
  ctx.fillStyle = hsl(genome.secondaryHue, 70, 62, 0.9);
  ctx.beginPath();
  ctx.arc(joint.x, joint.y, Math.max(1.4, thickness * 0.45), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  drawLimbTip(ctx, limb, genome);
}

function drawDorsalSerrations(
  ctx: CanvasRenderingContext2D,
  seg: ComputedSegment,
  genome: BiomorphGenome,
): void {
  const spineCount = Math.max(2, Math.min(4, Math.round(seg.ry / 5.5)));
  ctx.save();
  ctx.fillStyle = hsl(genome.secondaryHue, 52, 66, 0.92);
  ctx.strokeStyle = hsl(genome.primaryHue, 48, 18, 0.85);
  ctx.lineWidth = 0.9;

  for (const side of [-1, 1] as const) {
    for (let s = 0; s < spineCount; s += 1) {
      const frac = spineCount === 1 ? 0 : (s / (spineCount - 1)) * 1.1 - 0.55;
      const baseY = seg.cy + frac * seg.ry;
      const edgeX = seg.cx + side * seg.rx * Math.sqrt(Math.max(0.15, 1 - frac * frac * 0.65));
      const spineLen = Math.max(4, seg.rx * 0.34);

      ctx.beginPath();
      ctx.moveTo(edgeX - side * 1.5, baseY - 2.6);
      ctx.lineTo(edgeX + side * spineLen, baseY + 0.8);
      ctx.lineTo(edgeX - side * 1.5, baseY + 2.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawMarkings(
  ctx: CanvasRenderingContext2D,
  seg: ComputedSegment,
  genome: BiomorphGenome,
): void {
  if (genome.markingsCount <= 0) return;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(seg.cx, seg.cy, seg.rx * 0.96, seg.ry * 0.96, 0, 0, Math.PI * 2);
  ctx.clip();

  const count = Math.min(6, Math.max(1, Math.round(genome.markingsCount * 0.75)));
  ctx.fillStyle = hsl(genome.secondaryHue, 82, 70, 0.42);
  ctx.strokeStyle = hsl(genome.secondaryHue, 88, 72, 0.55);

  if (genome.markingsStyle === 'stripes') {
    ctx.lineWidth = Math.max(1.5, seg.ry * 0.14);
    ctx.lineCap = 'round';
    for (let m = 0; m < count; m += 1) {
      const t = count === 1 ? 0 : (m / (count - 1)) * 1.2 - 0.6;
      const y = seg.cy + t * seg.ry;
      ctx.beginPath();
      ctx.moveTo(seg.cx - seg.rx, y + seg.ry * 0.08);
      ctx.quadraticCurveTo(seg.cx, y - seg.ry * 0.16, seg.cx + seg.rx, y + seg.ry * 0.08);
      ctx.stroke();
    }
  } else if (genome.markingsStyle === 'dots') {
    const dotR = Math.max(1.6, Math.min(seg.rx, seg.ry) * 0.16);
    for (let m = 0; m < count; m += 1) {
      const t = count === 1 ? 0 : (m / (count - 1)) * 1.05 - 0.525;
      const y = seg.cy + t * seg.ry;
      const spreadX = seg.rx * (0.36 + (m % 2) * 0.14);
      ctx.beginPath();
      ctx.arc(seg.cx - spreadX, y, dotR, 0, Math.PI * 2);
      ctx.arc(seg.cx + spreadX, y, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // chevrons
    ctx.lineWidth = Math.max(1.4, seg.ry * 0.12);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let m = 0; m < count; m += 1) {
      const t = count === 1 ? 0 : (m / (count - 1)) * 1.05 - 0.5;
      const y = seg.cy + t * seg.ry;
      const w = seg.rx * 0.72;
      const h = seg.ry * 0.24;
      ctx.beginPath();
      ctx.moveTo(seg.cx - w, y + h);
      ctx.lineTo(seg.cx, y - h * 0.65);
      ctx.lineTo(seg.cx + w, y + h);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawSegment(
  ctx: CanvasRenderingContext2D,
  seg: ComputedSegment,
  genome: BiomorphGenome,
  fullDetail: boolean,
): void {
  if (genome.serrations) {
    drawDorsalSerrations(ctx, seg, genome);
  }

  ctx.save();
  const bodyGrad = ctx.createRadialGradient(
    seg.cx - seg.rx * 0.28,
    seg.cy - seg.ry * 0.3,
    seg.rx * 0.12,
    seg.cx,
    seg.cy,
    Math.max(seg.rx, seg.ry) * 1.15,
  );
  bodyGrad.addColorStop(0, hsl(genome.primaryHue, 74, 62));
  bodyGrad.addColorStop(0.55, hsl(genome.primaryHue, 68, 40));
  bodyGrad.addColorStop(1, hsl(genome.primaryHue, 58, 20));

  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(seg.cx, seg.cy, seg.rx, seg.ry, 0, 0, Math.PI * 2);
  ctx.fill();

  if (fullDetail && genome.markingsCount > 0) {
    drawMarkings(ctx, seg, genome);
  }

  // Rim stroke for silhouette clarity
  ctx.strokeStyle = hsl(genome.glowHue, 68, 72, 0.28 + genome.glowIntensity * 0.38);
  ctx.lineWidth = Math.max(1, Math.min(2.2, seg.rx * 0.08));
  ctx.beginPath();
  ctx.ellipse(seg.cx, seg.cy, seg.rx, seg.ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle dorsal chitin sheen
  if (fullDetail) {
    ctx.fillStyle = hsl(genome.primaryHue, 75, 86, 0.18);
    ctx.beginPath();
    ctx.ellipse(
      seg.cx - seg.rx * 0.24,
      seg.cy - seg.ry * 0.32,
      seg.rx * 0.36,
      seg.ry * 0.2,
      -0.35,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  ctx.restore();
}

function drawAntenna(
  ctx: CanvasRenderingContext2D,
  ant: ComputedAntenna,
  genome: BiomorphGenome,
  fullDetail: boolean,
): void {
  const { base, control, tip, side, length } = ant;
  ctx.save();
  ctx.strokeStyle = hsl(genome.secondaryHue, 62, 66, 0.92);
  ctx.lineWidth = Math.max(1.1, Math.min(2.8, length * 0.065));
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.quadraticCurveTo(control.x, control.y, tip.x, tip.y);
  ctx.stroke();

  if (genome.antennaTip === 'beaded') {
    const beads = 4;
    ctx.fillStyle = hsl(genome.glowHue, 82, 72, 0.95);
    for (let b = 1; b <= beads; b += 1) {
      const t = b / beads;
      const omt = 1 - t;
      const bx = omt * omt * base.x + 2 * omt * t * control.x + t * t * tip.x;
      const by = omt * omt * base.y + 2 * omt * t * control.y + t * t * tip.y;
      ctx.beginPath();
      ctx.arc(bx, by, 1.4 + t * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (genome.antennaTip === 'bulb') {
    const r = Math.max(2.6, length * 0.11);
    const bulbGrad = ctx.createRadialGradient(tip.x - r * 0.25, tip.y - r * 0.25, 0.4, tip.x, tip.y, r * 1.5);
    bulbGrad.addColorStop(0, hsl(genome.glowHue, 100, 88, 0.95));
    bulbGrad.addColorStop(0.6, hsl(genome.glowHue, 90, 62, 0.8));
    bulbGrad.addColorStop(1, hsl(genome.glowHue, 85, 50, 0));
    ctx.fillStyle = bulbGrad;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, r * 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (genome.antennaTip === 'feather') {
    const plumes = fullDetail ? 6 : 3;
    ctx.strokeStyle = hsl(genome.glowHue, 75, 76, 0.72);
    ctx.lineWidth = 0.85;
    for (let p = 1; p <= plumes; p += 1) {
      const t = 0.35 + (p / plumes) * 0.62;
      const omt = 1 - t;
      const px = omt * omt * base.x + 2 * omt * t * control.x + t * t * tip.x;
      const py = omt * omt * base.y + 2 * omt * t * control.y + t * t * tip.y;
      const plumeLen = (4 + (1 - Math.abs(t - 0.7)) * 5) * Math.max(0.7, length / 30);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + side * plumeLen, py - plumeLen * 0.45);
      ctx.moveTo(px, py);
      ctx.lineTo(px - side * plumeLen * 0.7, py - plumeLen * 0.45);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawHeadApparatus(
  ctx: CanvasRenderingContext2D,
  head: ComputedSegment,
  genome: BiomorphGenome,
): void {
  const kind = genome.headApparatus;
  if (kind === 'none') return;

  const mouthX = head.cx;
  const mouthY = head.cy - head.ry * 0.86;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'proboscis') {
    const len = Math.max(18, head.ry * 1.38);
    ctx.strokeStyle = hsl(genome.primaryHue, 48, 16, 0.85);
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(mouthX, mouthY + 2);
    ctx.bezierCurveTo(
      mouthX + head.rx * 0.16,
      mouthY - len * 0.45,
      mouthX - head.rx * 0.32,
      mouthY - len * 0.8,
      mouthX + head.rx * 0.18,
      mouthY - len,
    );
    ctx.stroke();

    ctx.strokeStyle = hsl(genome.secondaryHue, 68, 62);
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.fillStyle = hsl(genome.glowHue, 90, 76);
    ctx.beginPath();
    ctx.arc(mouthX + head.rx * 0.18, mouthY - len, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'mandibles') {
    const len = Math.max(13, head.ry * 0.88);
    const spread = head.rx * 0.42;
    for (const side of [-1, 1] as const) {
      ctx.fillStyle = hsl(genome.secondaryHue, 42, 68);
      ctx.strokeStyle = hsl(genome.primaryHue, 45, 18, 0.9);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(mouthX + side * spread, mouthY + 2);
      ctx.quadraticCurveTo(
        mouthX + side * (spread + 7),
        mouthY - len * 0.6,
        mouthX + side * 2.2,
        mouthY - len,
      );
      ctx.quadraticCurveTo(
        mouthX + side * (spread * 0.55),
        mouthY - len * 0.45,
        mouthX + side * spread * 0.55,
        mouthY + 1,
      );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (kind === 'fangs') {
    const len = Math.max(12, head.ry * 0.82);
    const spread = head.rx * 0.32;
    for (const side of [-1, 1] as const) {
      ctx.fillStyle = hsl(genome.glowHue, 25, 92);
      ctx.strokeStyle = hsl(genome.primaryHue, 42, 18, 0.85);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(mouthX + side * (spread + 2.8), mouthY + 3);
      ctx.quadraticCurveTo(
        mouthX + side * (spread + 4),
        mouthY - len * 0.5,
        mouthX + side * (spread - 2.5),
        mouthY - len,
      );
      ctx.quadraticCurveTo(mouthX + side * spread * 0.5, mouthY - len * 0.35, mouthX + side * (spread - 2.4), mouthY + 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (kind === 'serrated-jaws') {
    const len = Math.max(15, head.ry * 0.98);
    const spread = head.rx * 0.52;
    for (const side of [-1, 1] as const) {
      ctx.fillStyle = hsl(genome.secondaryHue, 48, 56);
      ctx.strokeStyle = hsl(genome.primaryHue, 48, 16, 0.9);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(mouthX + side * spread, mouthY + 3);
      ctx.lineTo(mouthX + side * (spread + 5), mouthY - len * 0.45);
      ctx.lineTo(mouthX + side * 2.5, mouthY - len);
      // Inner serrated teeth
      ctx.lineTo(mouthX + side * (spread * 0.38), mouthY - len * 0.72);
      ctx.lineTo(mouthX + side * (spread * 0.16), mouthY - len * 0.56);
      ctx.lineTo(mouthX + side * (spread * 0.48), mouthY - len * 0.38);
      ctx.lineTo(mouthX + side * (spread * 0.24), mouthY - len * 0.18);
      ctx.lineTo(mouthX + side * (spread * 0.55), mouthY + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawEye(
  ctx: CanvasRenderingContext2D,
  eye: ComputedEye,
  genome: BiomorphGenome,
  fullDetail: boolean,
): void {
  const { x, y, radius } = eye;
  ctx.save();

  // Dark socket rim
  ctx.fillStyle = hsl(genome.primaryHue, 50, 12, 0.95);
  ctx.beginPath();
  ctx.arc(x, y, radius * 1.18, 0, Math.PI * 2);
  ctx.fill();

  // Glossy iris tinted by glow hue
  const irisGrad = ctx.createRadialGradient(
    x - radius * 0.22,
    y - radius * 0.25,
    radius * 0.1,
    x,
    y,
    radius,
  );
  irisGrad.addColorStop(0, hsl(genome.glowHue, 92, 78));
  irisGrad.addColorStop(0.65, hsl(genome.glowHue, 82, 48));
  irisGrad.addColorStop(1, hsl(genome.primaryHue, 68, 24));
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  // Pupil
  ctx.fillStyle = '#070a12';
  ctx.beginPath();
  ctx.arc(x, y - radius * 0.08, radius * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Specular glint
  if (fullDetail) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.arc(x - radius * 0.3, y - radius * 0.32, Math.max(0.8, radius * 0.26), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws a procedural biomorph onto any HTML5 Canvas 2D context.
 * Reusable across Breeding Lab cards, lineage thumbnails, Biosphere sprites, and 1024x1024 PNG exports.
 */
export function drawBiomorph(
  ctx: CanvasRenderingContext2D,
  genome: BiomorphGenome,
  width: number,
  height: number,
  options: RenderBiomorphOptions = {},
): void {
  if (width <= 0 || height <= 0) return;

  const fullDetail = (options.detail ?? 'full') === 'full';
  const showGlowAura = options.showGlowAura ?? true;
  const layout = computeBiomorphLayout(genome, {
    time: options.time,
    animated: options.animated ?? true,
  });

  ctx.save();
  if (options.clearBeforeDraw ?? true) {
    ctx.clearRect(0, 0, width, height);
  }
  drawBackground(
    ctx,
    width,
    height,
    options.background ?? 'transparent',
    genome.glowHue,
    options.studioBackdrop ?? 'studio',
  );

  const scale =
    options.scaleOverride !== undefined &&
    Number.isFinite(options.scaleOverride) &&
    options.scaleOverride > 0
      ? options.scaleOverride
      : computeFitScale(layout.bounds, width, height, options.paddingRatio ?? 0.14);

  ctx.translate(width / 2, height / 2);
  if (
    options.facingAngle !== undefined &&
    Number.isFinite(options.facingAngle) &&
    options.facingAngle !== 0
  ) {
    ctx.rotate(options.facingAngle);
  }
  ctx.scale(scale, scale);
  ctx.translate(-layout.bounds.centerX, -layout.bounds.centerY);

  const cosmeticStyle = options.cosmeticStyle ?? 'none';
  const cosmeticTime = options.time ?? 0;

  // Layer 1: Bioluminescent ambient halo behind creature
  if (showGlowAura) {
    const auraR = Math.max(layout.bounds.width, layout.bounds.height) * 0.45;
    drawGlowAura(ctx, genome, layout.bounds.centerX, layout.bounds.centerY, auraR, layout.breathPhase);
  }

  // Optional cosmetic underlay (e.g. aurora trail wake)
  if (cosmeticStyle !== 'none') {
    drawCosmeticUnderlay(ctx, layout, genome, cosmeticStyle, cosmeticTime);
  }

  // Layer 2: Articulated limbs & wing membranes behind the body segments
  for (const limb of layout.limbs) {
    drawLimb(ctx, limb, genome, fullDetail);
  }

  // Layer 3: Antennae anchored behind the crown of the head
  for (const ant of layout.antennae) {
    drawAntenna(ctx, ant, genome, fullDetail);
  }

  // Layer 4: Head apparatus (mouthparts) protruding forward
  drawHeadApparatus(ctx, layout.head, genome);

  // Layer 5: Body segments back-to-front so head overlaps thorax cleanly
  for (let i = layout.segments.length - 1; i >= 0; i -= 1) {
    drawSegment(ctx, layout.segments[i], genome, fullDetail);
  }

  // Layer 6: Eyes rendered cleanly atop the head segment
  for (const eye of layout.eyes) {
    drawEye(ctx, eye, genome, fullDetail);
  }

  // Optional cosmetic overlay (e.g. iridescent sheen, crystalline facets)
  if (cosmeticStyle !== 'none') {
    drawCosmeticOverlay(ctx, layout, genome, cosmeticStyle, cosmeticTime);
  }

  ctx.restore();
}

function renderSpecimenExportCanvas(
  genome: BiomorphGenome,
  options: ExportBiomorphPngOptions = {},
): HTMLCanvasElement {
  const rawSize = options.size !== undefined && Number.isFinite(options.size) ? options.size : 1024;
  const size = Math.max(64, Math.min(4096, Math.round(rawSize)));
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for PNG export.');
  }

  const hasCaption = Boolean(options.title || options.subtitle);
  const paddingRatio = options.paddingRatio ?? (hasCaption ? 0.17 : 0.13);

  drawBiomorph(ctx, genome, size, size, {
    ...options,
    animated: options.animated ?? false,
    detail: 'full',
    background: options.background ?? 'studio',
    paddingRatio,
  });

  if (hasCaption) {
    const isLightPlate =
      (options.background ?? 'studio') === 'studio' &&
      options.studioBackdrop === 'parchment-atlas';
    ctx.save();
    ctx.textAlign = 'center';
    if (options.title) {
      ctx.fillStyle = isLightPlate ? '#2d241b' : 'rgba(241, 245, 249, 0.94)';
      ctx.font = `600 ${Math.round(size * 0.036)}px Inter, system-ui, sans-serif`;
      ctx.fillText(options.title, size / 2, size * 0.905);
    }
    if (options.subtitle) {
      ctx.fillStyle = isLightPlate ? '#5c4b37' : 'rgba(148, 163, 184, 0.88)';
      ctx.font = `500 ${Math.round(size * 0.022)}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.fillText(options.subtitle, size / 2, size * 0.945);
    }
    ctx.restore();
  }

  return canvas;
}

/**
 * Exports a high-resolution PNG Blob (default 1024x1024) of a biomorph specimen.
 */
export async function exportBiomorphPngBlob(
  genome: BiomorphGenome,
  options: ExportBiomorphPngOptions = {},
): Promise<Blob> {
  const canvas = renderSpecimenExportCanvas(genome, options);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to encode biomorph canvas to PNG blob.'));
      }
    }, 'image/png');
  });
}

/**
 * Exports a high-resolution PNG data URL (default 1024x1024) of a biomorph specimen.
 */
export function exportBiomorphPngDataUrl(
  genome: BiomorphGenome,
  options: ExportBiomorphPngOptions = {},
): string {
  const canvas = renderSpecimenExportCanvas(genome, options);
  return canvas.toDataURL('image/png');
}
