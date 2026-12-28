import { useEffect, useRef } from 'react';
import type { BiomorphGenome, EcosystemConfig } from '../domain';
import { drawBiomorph } from './canvas/biomorphRenderer';

export interface TerrariumSpecimen {
  id: string;
  name: string;
  genome: BiomorphGenome;
}

export interface TerrariumCanvasProps {
  specimens: readonly TerrariumSpecimen[];
  ecosystem: EcosystemConfig;
  paused?: boolean;
  width?: number;
  height?: number;
}

interface Actor {
  id: string;
  name: string;
  genome: BiomorphGenome;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  size: number;
  angle: number;
  phase: number;
  retargetIn: number;
}

interface Mote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
}

const TERRAIN_PALETTE: Readonly<Record<EcosystemConfig['terrain'], [string, string, string]>> = {
  'murky-swamp': ['#0c1c1a', '#132a24', 'rgba(74, 222, 128, 0.22)'],
  'basalt-crags': ['#12141c', '#1e2130', 'rgba(148, 163, 184, 0.24)'],
  'cloud-canopy': ['#0c1b2c', '#132a42', 'rgba(125, 211, 252, 0.28)'],
  'glass-desert': ['#1c1813', '#2d241b', 'rgba(251, 191, 36, 0.24)'],
  'abyssal-trench': ['#060d18', '#0a1930', 'rgba(56, 189, 248, 0.28)'],
  'crystalline-caverns': ['#141026', '#21183d', 'rgba(192, 132, 252, 0.28)'],
};

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getEffectiveDpr(): number {
  if (typeof window === 'undefined' || !Number.isFinite(window.devicePixelRatio)) {
    return 1;
  }
  return Math.max(1, Math.min(2, window.devicePixelRatio));
}

/**
 * Calm ambient Canvas 2D terrarium where saved Cryo-Vault species drift, graze
 * ambient motes, and coexist peacefully against the chosen biome backdrop.
 */
export function TerrariumCanvas({
  specimens,
  ecosystem,
  paused = false,
  width = 816,
  height = 340,
}: TerrariumCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const dpr = getEffectiveDpr();
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const [topColor, bottomColor, moteColor] = TERRAIN_PALETTE[ecosystem.terrain];
    const visibleSpecimens = specimens.slice(0, 16);

    const actors: Actor[] = visibleSpecimens.map((spec, idx) => {
      const h = hashString(`${spec.id}:${idx}`);
      const angle = ((h % 360) * Math.PI) / 180;
      const spreadX = 64 + ((h % 1000) / 1000) * Math.max(40, width - 128);
      const spreadY = 58 + (((h >>> 10) % 1000) / 1000) * Math.max(40, height - 116);
      return {
        id: spec.id,
        name: spec.name,
        genome: spec.genome,
        x: spreadX,
        y: spreadY,
        vx: Math.cos(angle) * 14,
        vy: Math.sin(angle) * 10,
        targetX: width * (0.18 + (((h >>> 6) % 64) / 100)),
        targetY: height * (0.2 + (((h >>> 14) % 60) / 100)),
        size: visibleSpecimens.length > 8 ? 58 : 74,
        angle,
        phase: (h % 628) / 100,
        retargetIn: 2.5 + (idx % 4) * 1.1,
      };
    });

    const motes: Mote[] = Array.from({ length: 28 }, (_, i) => {
      const h = hashString(`mote:${ecosystem.terrain}:${i}`);
      return {
        x: ((h % 1000) / 1000) * width,
        y: (((h >>> 8) % 1000) / 1000) * height,
        r: 1.2 + (i % 3) * 0.9,
        vx: ((i % 2 === 0 ? 1 : -1) * (4 + (i % 5))) * 0.9,
        vy: -3 - (i % 4) * 1.1,
        alpha: 0.25 + ((i % 5) * 0.1),
      };
    });

    const drawFrame = (clockSec: number, animatePose: boolean) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Layered ambient backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, topColor);
      bg.addColorStop(1, bottomColor);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Soft horizon vignette glow
      const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.35,
        18,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      glow.addColorStop(0, moteColor);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Floating nutrient motes
      for (const mote of motes) {
        ctx.fillStyle = moteColor;
        ctx.globalAlpha = mote.alpha;
        ctx.beginPath();
        ctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Draw each saved species with gentle swimming/bobbing
      for (const actor of actors) {
        const bob = animatePose ? Math.sin(clockSec * 1.4 + actor.phase) * 3 : 0;
        ctx.save();
        ctx.translate(actor.x - actor.size / 2, actor.y - actor.size / 2 + bob);
        drawBiomorph(ctx, actor.genome, actor.size, actor.size, {
          time: clockSec + actor.phase,
          animated: animatePose,
          detail: 'thumbnail',
          background: 'transparent',
          clearBeforeDraw: false,
          paddingRatio: 0.14,
          facingAngle: actor.angle + Math.PI / 2,
          showGlowAura: true,
        });
        ctx.restore();

        // Subtle nameplate underneath
        ctx.font = '500 10.5px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
        const label = actor.name.length > 18 ? `${actor.name.slice(0, 17)}…` : actor.name;
        ctx.fillText(label, actor.x, actor.y + actor.size * 0.52 + bob);
      }
    };

    const stepActors = (dt: number) => {
      for (const mote of motes) {
        mote.x += mote.vx * dt;
        mote.y += mote.vy * dt;
        if (mote.x < -6) mote.x = width + 6;
        if (mote.x > width + 6) mote.x = -6;
        if (mote.y < -6) mote.y = height + 6;
        if (mote.y > height + 6) mote.y = -6;
      }

      for (const actor of actors) {
        actor.retargetIn -= dt;
        const dx = actor.targetX - actor.x;
        const dy = actor.targetY - actor.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 24 || actor.retargetIn <= 0) {
          const pad = 54;
          const nextHash = hashString(`${actor.id}:${Math.round(actor.x)}:${Math.round(actor.retargetIn * 100)}`);
          actor.targetX = pad + ((nextHash % 1000) / 1000) * Math.max(20, width - pad * 2);
          actor.targetY = pad + (((nextHash >>> 11) % 1000) / 1000) * Math.max(20, height - pad * 2);
          actor.retargetIn = 3.2 + ((nextHash % 35) / 10);
        }

        const speed = 22;
        const desiredVx = dist > 1 ? (dx / dist) * speed : 0;
        const desiredVy = dist > 1 ? (dy / dist) * speed : 0;
        actor.vx += (desiredVx - actor.vx) * Math.min(1, dt * 1.4);
        actor.vy += (desiredVy - actor.vy) * Math.min(1, dt * 1.4);
        actor.x = Math.max(38, Math.min(width - 38, actor.x + actor.vx * dt));
        actor.y = Math.max(36, Math.min(height - 42, actor.y + actor.vy * dt));
        if (Math.hypot(actor.vx, actor.vy) > 1.5) {
          actor.angle = Math.atan2(actor.vy, actor.vx);
        }
      }
    };

    const reduced = prefersReducedMotion();
    drawFrame(0, !reduced && !pausedRef.current);
    if (reduced) {
      return;
    }

    let rafId = 0;
    let lastMs = performance.now();
    let elapsed = 0;

    const tick = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      if (!pausedRef.current) {
        elapsed += dt;
        stepActors(dt);
        drawFrame(elapsed, true);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [specimens, ecosystem.terrain, width, height]);

  return (
    <canvas
      ref={canvasRef}
      className="terrarium-canvas"
      role="img"
      aria-label={`Ambient terrarium displaying ${Math.min(16, specimens.length)} coexistence species`}
      style={{ width: '100%', height: 'auto', aspectRatio: `${width} / ${height}` }}
    />
  );
}
