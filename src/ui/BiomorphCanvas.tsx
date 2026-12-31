import { useEffect, useRef } from 'react';
import type { BiomorphGenome, CosmeticStyleId, StudioBackdropId } from '../domain';
import {
  drawBiomorph,
  type BiomorphDetailLevel,
  type RenderBiomorphOptions,
} from './canvas/biomorphRenderer';

export interface BiomorphCanvasProps {
  genome: BiomorphGenome;
  width: number;
  height: number;
  animated?: boolean;
  detail?: BiomorphDetailLevel;
  background?: RenderBiomorphOptions['background'];
  studioBackdrop?: StudioBackdropId;
  cosmeticStyle?: CosmeticStyleId;
  paddingRatio?: number;
  facingAngle?: number;
  showGlowAura?: boolean;
  time?: number;
  className?: string;
  label?: string;
}

function getEffectiveDpr(): number {
  if (typeof window === 'undefined' || !Number.isFinite(window.devicePixelRatio)) {
    return 1;
  }
  return Math.max(1, Math.min(3, window.devicePixelRatio));
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Reusable HiDPI HTML5 Canvas 2D component for displaying a procedural Biomorph.
 * Runs a requestAnimationFrame loop only when `animated` is true and reduced motion is not preferred.
 */
export function BiomorphCanvas({
  genome,
  width,
  height,
  animated = false,
  detail = 'full',
  background = 'transparent',
  studioBackdrop,
  cosmeticStyle,
  paddingRatio = 0.14,
  facingAngle = 0,
  showGlowAura = true,
  time = 0,
  className,
  label,
}: BiomorphCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const dpr = getEffectiveDpr();
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderFrame = (clockSeconds: number, animatePose: boolean) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawBiomorph(ctx, genome, width, height, {
        time: clockSeconds,
        animated: animatePose,
        detail,
        background,
        studioBackdrop,
        cosmeticStyle,
        paddingRatio,
        facingAngle,
        showGlowAura,
      });
    };

    const shouldLoop = animated && !prefersReducedMotion();
    if (!shouldLoop) {
      renderFrame(time, false);
      return;
    }

    let rafId = 0;
    const startMs = performance.now();
    renderFrame(time, true);
    const tick = (nowMs: number) => {
      renderFrame(time + (nowMs - startMs) / 1000, true);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [genome, width, height, animated, detail, background, studioBackdrop, cosmeticStyle, paddingRatio, facingAngle, showGlowAura, time]);

  const ariaLabel =
    label ??
    `Biomorph specimen with ${genome.segments.length} segments, ${genome.limbPairs.length} limb pairs, and ${genome.eyeCount} eyes`;

  return (
    <canvas
      ref={canvasRef}
      className={className}
      role="img"
      aria-label={ariaLabel}
      style={{ width, height, display: 'block' }}
    />
  );
}
