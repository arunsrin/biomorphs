import { useEffect, useRef } from 'react';
import { generateClassicTree, type ClassicGenome } from '../domain';

export interface ClassicBiomorphCanvasProps {
  genes: ClassicGenome;
  width: number;
  height: number;
  accent?: 'cyan' | 'amber';
  label?: string;
}

function getEffectiveDpr(): number {
  if (typeof window === 'undefined' || !Number.isFinite(window.devicePixelRatio)) {
    return 1;
  }
  return Math.max(1, Math.min(2, window.devicePixelRatio));
}

/**
 * Renders Dawkins's 1986 recursive line-segment biomorph on HiDPI Canvas 2D
 * with subtle CRT-crisp stroke tapering by recursion order.
 */
export function ClassicBiomorphCanvas({
  genes,
  width,
  height,
  accent = 'cyan',
  label,
}: ClassicBiomorphCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const dpr = getEffectiveDpr();
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tree = generateClassicTree(genes);
    const pad = Math.min(width, height) * 0.14;
    const availW = Math.max(1, width - pad * 2);
    const availH = Math.max(1, height - pad * 2);
    const scale = Math.min(availW / tree.bounds.width, availH / tree.bounds.height);
    const maxOrder = Math.max(1, genes[8]);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(scale, scale);
    ctx.translate(-tree.bounds.centerX, -tree.bounds.centerY);

    ctx.lineCap = 'round';
    const baseStroke = accent === 'amber' ? '#fbbf24' : '#38bdf8';
    const glowStroke = accent === 'amber' ? 'rgba(251, 191, 36, 0.25)' : 'rgba(56, 189, 248, 0.28)';

    // Subtle soft glow pass for authentic 1986 vector phosphor feel
    ctx.strokeStyle = glowStroke;
    ctx.lineWidth = 3.2 / Math.max(0.05, scale);
    ctx.beginPath();
    for (const seg of tree.segments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.stroke();

    // Crisp foreground segments slightly tapered from trunk to twig tips
    ctx.strokeStyle = baseStroke;
    for (const seg of tree.segments) {
      const ratio = seg.order / maxOrder;
      ctx.lineWidth = (0.85 + ratio * 1.15) / Math.max(0.05, scale);
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
    }

    ctx.restore();
  }, [genes, width, height, accent]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label ?? `Classic 9-gene recursive biomorph, order ${genes[8]}`}
      style={{ width, height, display: 'block' }}
    />
  );
}
