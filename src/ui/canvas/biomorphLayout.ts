import type { BiomorphGenome, LimbTipType } from '../../domain';

export interface Point2D {
  x: number;
  y: number;
}

export interface ComputedSegment {
  index: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  allometricScale: number;
}

export interface ComputedLimb {
  pairIndex: number;
  side: -1 | 1;
  attach: Point2D;
  joint: Point2D;
  tip: Point2D;
  thickness: number;
  tipType: LimbTipType;
  angle1: number;
  angle2: number;
  length1: number;
  length2: number;
}

export interface ComputedAntenna {
  index: number;
  side: -1 | 1;
  base: Point2D;
  control: Point2D;
  tip: Point2D;
  length: number;
}

export interface ComputedEye {
  x: number;
  y: number;
  radius: number;
}

export interface BoundingBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface BiomorphLayout {
  segments: ComputedSegment[];
  limbs: ComputedLimb[];
  antennae: ComputedAntenna[];
  eyes: ComputedEye[];
  head: ComputedSegment;
  bounds: BoundingBox;
  breathPhase: number;
}

export interface LayoutOptions {
  /** Animation clock in seconds. */
  time?: number;
  /** Whether to apply subtle breathing pulse and appendage sway. */
  animated?: boolean;
}

/**
 * Computes the developmental scale factor for segment or limb index `i`
 * using the Arthromorph allometric gradient gene.
 * Index 0 (head) stays anchored near 1.0; posterior parts scale smoothly.
 */
export function computeAllometricScale(index: number, gradient: number): number {
  const safeGrad = Number.isFinite(gradient) ? gradient : 0;
  const raw = 1 + index * safeGrad * 0.65;
  return Math.max(0.45, Math.min(1.65, raw));
}

function expandBounds(bounds: BoundingBox, x: number, y: number, padX = 0, padY = padX): void {
  if (x - padX < bounds.minX) bounds.minX = x - padX;
  if (x + padX > bounds.maxX) bounds.maxX = x + padX;
  if (y - padY < bounds.minY) bounds.minY = y - padY;
  if (y + padY > bounds.maxY) bounds.maxY = y + padY;
}

/**
 * Pure geometry pass for a biomorph in local creature coordinates (head oriented toward -Y).
 * Contains zero DOM, Canvas, or React dependencies so it can be unit-tested directly.
 */
export function computeBiomorphLayout(
  genome: BiomorphGenome,
  options: LayoutOptions = {},
): BiomorphLayout {
  const animated = options.animated ?? true;
  const time = animated && Number.isFinite(options.time) ? (options.time as number) : 0;
  const breath = animated ? Math.sin(time * 2.4) : 0;
  const sway = animated ? Math.sin(time * 1.9 + 0.6) : 0;
  const flutter = animated ? Math.sin(time * 7.2) : 0;

  const segCount = genome.segments.length;
  const scaledSegments: ComputedSegment[] = [];

  // Stack segments vertically from head (0) toward abdomen (segCount - 1)
  let cursorY = 0;
  for (let i = 0; i < segCount; i += 1) {
    const seg = genome.segments[i];
    const allo = computeAllometricScale(i, genome.allometricGradient);
    const segPulse = 1 + breath * (i === 0 ? 0.018 : 0.032 + i * 0.005);
    const rx = (seg.width * allo * segPulse) / 2;
    const ry = (seg.height * allo * segPulse) / 2;

    if (i === 0) {
      cursorY = 0;
    } else {
      const prev = scaledSegments[i - 1];
      // Overlap slightly so chitin segments interlock organically
      const step = (prev.ry + ry) * 0.72 + seg.yOffset * 0.35;
      cursorY = prev.cy + Math.max(prev.ry * 0.45, step);
    }

    const asymShift = i > 0 ? genome.asymmetry * 3.5 * (i % 2 === 0 ? 1 : -1) : 0;
    scaledSegments.push({
      index: i,
      cx: asymShift,
      cy: cursorY,
      rx,
      ry,
      allometricScale: allo,
    });
  }

  // Re-center vertically around the body's geometric midpoint
  const firstY = scaledSegments[0].cy;
  const lastY = scaledSegments[scaledSegments.length - 1].cy;
  const bodyShiftY = (firstY + lastY) / 2;
  for (const seg of scaledSegments) {
    seg.cy -= bodyShiftY;
  }

  const head = scaledSegments[0];

  const bounds: BoundingBox = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    width: 0,
    height: 0,
    centerX: 0,
    centerY: 0,
  };

  for (const seg of scaledSegments) {
    const spinePad = genome.serrations ? Math.max(4, seg.rx * 0.34) + 1 : 0;
    expandBounds(bounds, seg.cx, seg.cy, seg.rx + spinePad, seg.ry + 2);
  }

  // Articulated symmetrical limb pairs (with gentle asymmetry & allometric scaling)
  const limbs: ComputedLimb[] = [];
  const limbCount = genome.limbPairs.length;
  const bodyStartIdx = segCount > 2 ? 1 : 0;
  const bodyEndIdx = Math.max(bodyStartIdx, segCount - 1);

  for (let p = 0; p < limbCount; p += 1) {
    const pair = genome.limbPairs[p];
    const t = limbCount === 1 ? 0.25 : p / (limbCount - 1);
    const segFloat = bodyStartIdx + t * (bodyEndIdx - bodyStartIdx);
    const segIdx = Math.min(segCount - 1, Math.max(0, Math.round(segFloat)));
    const hostSeg = scaledSegments[segIdx];

    const allo = computeAllometricScale(p + 1, genome.allometricGradient);
    const isWing = pair.tipType === 'wing';
    const pairMotion = isWing
      ? flutter * (0.09 + p * 0.015)
      : sway * 0.055 * (p % 2 === 0 ? 1 : -1);

    for (const side of [-1, 1] as const) {
      // Asymmetry subtly biases the right side length & angles
      const asymFactor = side === 1 ? 1 + genome.asymmetry * 0.14 : 1 - genome.asymmetry * 0.06;
      const asymAngle = side === 1 ? genome.asymmetry * 0.16 : 0;

      const length1 = pair.length1 * allo * asymFactor;
      const length2 = pair.length2 * allo * asymFactor;
      const thickness = Math.max(1.5, pair.thickness * Math.pow(allo, 0.45));

      const spreadY = limbCount === 1 ? 0 : (t - 0.5) * hostSeg.ry * 0.55;
      const attach: Point2D = {
        x: hostSeg.cx + side * hostSeg.rx * 0.78,
        y: hostSeg.cy + spreadY,
      };

      const angle1 = pair.angle1 + pairMotion + asymAngle;
      const angle2 = pair.angle2 + pairMotion * 0.65 - asymAngle * 0.5;

      // Upper limb angles outward from the body axis (0 = straight out horizontally)
      const dx1 = Math.cos(angle1) * length1;
      const dy1 = Math.sin(angle1) * length1;
      const joint: Point2D = {
        x: attach.x + side * dx1,
        y: attach.y + dy1,
      };

      const totalAngle = angle1 + angle2;
      const tip: Point2D = {
        x: joint.x + side * Math.cos(totalAngle) * length2,
        y: joint.y + Math.sin(totalAngle) * length2,
      };

      limbs.push({
        pairIndex: p,
        side,
        attach,
        joint,
        tip,
        thickness,
        tipType: pair.tipType,
        angle1,
        angle2,
        length1,
        length2,
      });

      const tipPad =
        pair.tipType === 'wing'
          ? Math.max(18, length2 * 0.85)
          : pair.tipType === 'glow-orb'
            ? Math.max(4.2, thickness * 1.15) * (1.8 + genome.glowIntensity * 0.6)
            : pair.tipType === 'claw'
              ? Math.max(6, thickness * 1.9)
              : pair.tipType === 'pad'
                ? Math.max(3.8, thickness * 1.05) * 1.5
                : 4;
      expandBounds(bounds, attach.x, attach.y, thickness);
      expandBounds(bounds, joint.x, joint.y, thickness);
      expandBounds(bounds, tip.x, tip.y, tipPad, tipPad);
    }
  }

  // Sensory antennae fanning from the crown of the head (-Y)
  const antennae: ComputedAntenna[] = [];
  const antCount = Math.max(0, Math.round(genome.antennaCount));
  for (let a = 0; a < antCount; a += 1) {
    const spread = antCount === 1 ? 0 : (a / (antCount - 1)) * 2 - 1;
    const side: -1 | 1 = spread < 0 ? -1 : 1;
    const fanAngle = -Math.PI / 2 + spread * 0.62 + (antCount === 2 ? side * 0.08 : 0);
    const antMotion = sway * 0.08 * (a % 2 === 0 ? 1 : -1);
    const dir = fanAngle + antMotion;
    const length = genome.antennaLength * (1 + genome.asymmetry * 0.08 * side);

    const base: Point2D = {
      x: head.cx + spread * head.rx * 0.5,
      y: head.cy - head.ry * 0.82,
    };

    const curveOffset = genome.antennaCurve * length * 0.55 * (spread === 0 ? 1 : side);
    const normalX = -Math.sin(dir);
    const normalY = Math.cos(dir);

    const control: Point2D = {
      x: base.x + Math.cos(dir) * length * 0.55 + normalX * curveOffset,
      y: base.y + Math.sin(dir) * length * 0.55 + normalY * curveOffset,
    };

    const tip: Point2D = {
      x: base.x + Math.cos(dir) * length + normalX * curveOffset * 0.35,
      y: base.y + Math.sin(dir) * length + normalY * curveOffset * 0.35,
    };

    antennae.push({ index: a, side, base, control, tip, length });
    const tipPad = genome.antennaTip === 'feather' ? 10 : genome.antennaTip === 'bulb' ? 7 : 5;
    expandBounds(bounds, control.x, control.y, 4);
    expandBounds(bounds, tip.x, tip.y, tipPad);
  }

  // Head apparatus bounds estimate (extends forward/upward toward -Y from the head)
  if (genome.headApparatus !== 'none') {
    const appLen =
      genome.headApparatus === 'proboscis'
        ? Math.max(20, head.ry * 1.45)
        : genome.headApparatus === 'serrated-jaws'
          ? Math.max(16, head.ry * 1.05)
          : Math.max(14, head.ry * 0.95);
    const appWidth = genome.headApparatus === 'proboscis' ? 8 : head.rx * 0.9;
    expandBounds(bounds, head.cx, head.cy - head.ry - appLen * 0.85, appWidth, appLen * 0.3);
  }

  // Eyes placed across the anterior face of the head
  const eyes: ComputedEye[] = [];
  const eyeRadius = Math.min(genome.eyeSize, head.rx * 0.42, head.ry * 0.46);
  const eyeCount = genome.eyeCount;
  const maxSpan = head.rx * 0.68 * genome.eyeSpacing;
  const baseEyeY = head.cy - head.ry * 0.22;

  if (eyeCount === 1) {
    eyes.push({ x: head.cx, y: baseEyeY - head.ry * 0.08, radius: eyeRadius * 1.2 });
  } else if (eyeCount === 2) {
    eyes.push({ x: head.cx - maxSpan, y: baseEyeY, radius: eyeRadius });
    eyes.push({ x: head.cx + maxSpan, y: baseEyeY, radius: eyeRadius });
  } else if (eyeCount === 4) {
    eyes.push({ x: head.cx - maxSpan, y: baseEyeY + eyeRadius * 0.3, radius: eyeRadius * 0.92 });
    eyes.push({ x: head.cx + maxSpan, y: baseEyeY + eyeRadius * 0.3, radius: eyeRadius * 0.92 });
    eyes.push({
      x: head.cx - maxSpan * 0.48,
      y: baseEyeY - eyeRadius * 1.05,
      radius: eyeRadius * 0.66,
    });
    eyes.push({
      x: head.cx + maxSpan * 0.48,
      y: baseEyeY - eyeRadius * 1.05,
      radius: eyeRadius * 0.66,
    });
  } else {
    // 6-eye compound-style cluster
    const offsets = [
      { dx: -1, dy: 0.35, r: 0.88 },
      { dx: 1, dy: 0.35, r: 0.88 },
      { dx: -0.62, dy: -0.85, r: 0.66 },
      { dx: 0.62, dy: -0.85, r: 0.66 },
      { dx: -0.24, dy: -1.4, r: 0.5 },
      { dx: 0.24, dy: -1.4, r: 0.5 },
    ];
    for (const o of offsets) {
      eyes.push({
        x: head.cx + o.dx * maxSpan,
        y: baseEyeY + o.dy * eyeRadius,
        radius: eyeRadius * o.r,
      });
    }
  }

  // Fallback safeguard for degenerate bounds
  if (!Number.isFinite(bounds.minX) || !Number.isFinite(bounds.maxX) || bounds.maxX <= bounds.minX) {
    bounds.minX = -40;
    bounds.maxX = 40;
  }
  if (!Number.isFinite(bounds.minY) || !Number.isFinite(bounds.maxY) || bounds.maxY <= bounds.minY) {
    bounds.minY = -40;
    bounds.maxY = 40;
  }

  bounds.width = bounds.maxX - bounds.minX;
  bounds.height = bounds.maxY - bounds.minY;
  bounds.centerX = (bounds.minX + bounds.maxX) / 2;
  bounds.centerY = (bounds.minY + bounds.maxY) / 2;

  return {
    segments: scaledSegments,
    limbs,
    antennae,
    eyes,
    head,
    bounds,
    breathPhase: breath,
  };
}

/**
 * Computes uniform scale to fit a bounding box inside a target rectangle with padding.
 */
export function computeFitScale(
  bounds: BoundingBox,
  canvasWidth: number,
  canvasHeight: number,
  paddingRatio = 0.14,
): number {
  const safePadInput = Number.isFinite(paddingRatio) ? paddingRatio : 0.14;
  const safePad = Math.max(0, Math.min(0.4, safePadInput));
  const availW = Math.max(1, canvasWidth * (1 - safePad * 2));
  const availH = Math.max(1, canvasHeight * (1 - safePad * 2));
  const scaleX = availW / Math.max(1, bounds.width);
  const scaleY = availH / Math.max(1, bounds.height);
  return Math.min(scaleX, scaleY);
}
