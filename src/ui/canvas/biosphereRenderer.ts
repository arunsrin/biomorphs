import type {
  AmbientParticle,
  BiosphereBounds,
  BiosphereState,
  FloraProp,
  PredatorEntity,
  PreyEntity,
  RivalEntity,
  Vec2,
} from '../../domain';
import { getClimateMeta, getTerrainMeta } from '../../domain';
import { drawBiomorph } from './biomorphRenderer';

export interface ArenaTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  drawWidth: number;
  drawHeight: number;
}

/**
 * Computes a contain-fit transform mapping virtual world coordinates into viewport CSS pixels
 * while leaving full-bleed backdrop visible around any aspect-ratio margin.
 */
export function computeArenaTransform(
  viewportWidth: number,
  viewportHeight: number,
  bounds: BiosphereBounds,
): ArenaTransform {
  const safeVw = Math.max(1, viewportWidth);
  const safeVh = Math.max(1, viewportHeight);
  const safeBw = Math.max(1, bounds.width);
  const safeBh = Math.max(1, bounds.height);
  const scale = Math.min(safeVw / safeBw, safeVh / safeBh);
  const drawWidth = safeBw * scale;
  const drawHeight = safeBh * scale;
  return {
    scale,
    offsetX: (safeVw - drawWidth) * 0.5,
    offsetY: (safeVh - drawHeight) * 0.5,
    drawWidth,
    drawHeight,
  };
}

/**
 * Converts client pointer coordinates into clamped virtual biosphere world coordinates.
 */
export function screenToWorld(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  bounds: BiosphereBounds,
): Vec2 {
  const transform = computeArenaTransform(rect.width, rect.height, bounds);
  const localX = clientX - rect.left;
  const localY = clientY - rect.top;
  const rawX = (localX - transform.offsetX) / transform.scale;
  const rawY = (localY - transform.offsetY) / transform.scale;
  return {
    x: Math.min(bounds.width, Math.max(0, rawX)),
    y: Math.min(bounds.height, Math.max(0, rawY)),
  };
}

function hsl(h: number, s: number, l: number, a = 1): string {
  const hue = ((h % 360) + 360) % 360;
  return a >= 1
    ? `hsl(${hue.toFixed(1)}, ${s}%, ${l}%)`
    : `hsla(${hue.toFixed(1)}, ${s}%, ${l}%, ${a.toFixed(3)})`;
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  state: BiosphereState,
): void {
  const terrain = getTerrainMeta(state.ecosystem.terrain);
  const climate = getClimateMeta(state.ecosystem.climate);

  const grad = ctx.createRadialGradient(
    vw * 0.5,
    vh * 0.45,
    Math.min(vw, vh) * 0.06,
    vw * 0.5,
    vh * 0.5,
    Math.max(vw, vh) * 0.78,
  );
  const isDark = state.ecosystem.climate === 'pitch-darkness';
  grad.addColorStop(0, hsl(terrain.accentHue, isDark ? 24 : 34, isDark ? 10 : 16));
  grad.addColorStop(0.6, hsl(terrain.accentHue, 26, isDark ? 6 : 10));
  grad.addColorStop(1, '#050811');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, vw, vh);

  // Subtle atmospheric climate wash
  const haze = ctx.createLinearGradient(0, 0, vw, vh);
  haze.addColorStop(0, hsl(climate.accentHue, 65, 50, isDark ? 0.03 : 0.08));
  haze.addColorStop(1, hsl(climate.accentHue, 55, 38, isDark ? 0.02 : 0.05));
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, vw, vh);
}

function drawArenaFrame(
  ctx: CanvasRenderingContext2D,
  state: BiosphereState,
): void {
  const { width, height } = state.bounds;
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  // Faint coordinate grid for spatial motion feel
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 120; x < width; x += 120) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = 120; y < height; y += 120) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawFlora(ctx: CanvasRenderingContext2D, flora: readonly FloraProp[], time: number): void {
  for (const prop of flora) {
    const sway = Math.sin(time * 1.15 + prop.swayPhase) * 3.5;
    ctx.save();
    ctx.translate(prop.x, prop.y);
    ctx.fillStyle = hsl(prop.hue, 42, 32, 0.24);
    ctx.strokeStyle = hsl(prop.hue, 55, 52, 0.32);
    ctx.lineWidth = 1.5;

    if (prop.kind === 'crystal' || prop.kind === 'basalt-spire') {
      ctx.beginPath();
      ctx.moveTo(-prop.size * 0.38, prop.size * 0.45);
      ctx.lineTo(sway * 0.25, -prop.size * 0.65);
      ctx.lineTo(prop.size * 0.38, prop.size * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (prop.kind === 'coral' || prop.kind === 'fungus') {
      ctx.beginPath();
      ctx.arc(sway * 0.3, -prop.size * 0.15, prop.size * 0.42, Math.PI, 0);
      ctx.lineTo(prop.size * 0.14, prop.size * 0.4);
      ctx.lineTo(-prop.size * 0.14, prop.size * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // reed / vent blades
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(i * 6, prop.size * 0.4);
        ctx.quadraticCurveTo(
          i * 8 + sway,
          0,
          i * 11 + sway * 1.4,
          -prop.size * (0.5 + (i === 0 ? 0.2 : 0)),
        );
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  particles: readonly AmbientParticle[],
): void {
  for (const pt of particles) {
    const lifeRatio = Math.min(1, Math.max(0, pt.life / Math.max(0.01, pt.maxLife)));
    const fade = Math.sin(lifeRatio * Math.PI);
    ctx.fillStyle = hsl(pt.hue, 78, 72, pt.alpha * fade);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPrey(ctx: CanvasRenderingContext2D, prey: readonly PreyEntity[], time: number): void {
  for (const p of prey) {
    const pulse = 1 + Math.sin(time * 5 + p.phase) * 0.12;
    const angle = Math.atan2(p.vy, p.vx);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);

    // Subtle soft glow halo for readability
    ctx.fillStyle = hsl(p.hue, 90, 62, 0.2);
    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 1.9 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hsl(p.hue, 84, 64, 0.95);
    ctx.strokeStyle = hsl(p.hue, 95, 86, 0.7);
    ctx.lineWidth = 1;

    if (p.archetype === 'chitin-beetle') {
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 1.15, p.radius * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.archetype === 'spore-drifter') {
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-p.radius * 0.5, -p.radius * 0.9);
      ctx.lineTo(-p.radius * 1.6, -p.radius * 1.3 * pulse);
      ctx.moveTo(-p.radius * 0.5, p.radius * 0.9);
      ctx.lineTo(-p.radius * 1.6, p.radius * 1.3 * pulse);
      ctx.stroke();
    } else if (p.archetype === 'lumen-shrimp') {
      ctx.beginPath();
      ctx.moveTo(p.radius * 1.3, 0);
      ctx.lineTo(-p.radius * 0.9, -p.radius * 0.7);
      ctx.lineTo(-p.radius * 1.3, 0);
      ctx.lineTo(-p.radius * 0.9, p.radius * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // nectar-mite diamond
      ctx.beginPath();
      ctx.moveTo(p.radius * 1.1, 0);
      ctx.lineTo(0, -p.radius * 0.9);
      ctx.lineTo(-p.radius * 1.1, 0);
      ctx.lineTo(0, p.radius * 0.9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawMiniHpBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  ratio: number,
  color: string,
): void {
  const clamped = Math.min(1, Math.max(0, ratio));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fillRect(x - width * 0.5, y, width, 4);
  ctx.fillStyle = color;
  ctx.fillRect(x - width * 0.5, y, width * clamped, 4);
}

function drawPredators(
  ctx: CanvasRenderingContext2D,
  predators: readonly PredatorEntity[],
  time: number,
): void {
  for (const pred of predators) {
    const angle = Math.atan2(pred.vy, pred.vx);
    const pulse = 1 + Math.sin(time * 7 + pred.phase) * 0.08;
    const isChasing = pred.state === 'chase';

    ctx.save();
    ctx.translate(pred.x, pred.y);

    // Chase warning ring
    if (isChasing) {
      ctx.strokeStyle = hsl(pred.hue, 90, 62, 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, pred.radius * 1.45 * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(angle);
    ctx.fillStyle = hsl(pred.hue, 72, isChasing ? 46 : 36, 0.95);
    ctx.strokeStyle = hsl(pred.hue, 95, 72, 0.85);
    ctx.lineWidth = 1.8;

    if (pred.kind === 'parasite') {
      // Spiked mite cluster
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        const r = i % 2 === 0 ? pred.radius * 1.15 : pred.radius * 0.65;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (pred.kind === 'harrier') {
      // Swept predator chevron
      ctx.beginPath();
      ctx.moveTo(pred.radius * 1.25, 0);
      ctx.lineTo(-pred.radius * 0.9, -pred.radius * 1.1);
      ctx.lineTo(-pred.radius * 0.35, 0);
      ctx.lineTo(-pred.radius * 0.9, pred.radius * 1.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (pred.kind === 'crusher') {
      // Heavy octagonal boulder-hunter
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2 + time * 0.35;
        const r = pred.radius * (0.95 + (i % 2) * 0.12);
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Stalker / scavenger jawed diamond
      ctx.beginPath();
      ctx.moveTo(pred.radius * 1.35, 0);
      ctx.lineTo(pred.radius * 0.25, -pred.radius * 0.78);
      ctx.lineTo(-pred.radius * 1.1, -pred.radius * 0.45);
      ctx.lineTo(-pred.radius * 0.85, 0);
      ctx.lineTo(-pred.radius * 1.1, pred.radius * 0.45);
      ctx.lineTo(pred.radius * 0.25, pred.radius * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Glowing eyes
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(pred.radius * 0.45, -pred.radius * 0.24, Math.max(2, pred.radius * 0.13), 0, Math.PI * 2);
    ctx.arc(pred.radius * 0.45, pred.radius * 0.24, Math.max(2, pred.radius * 0.13), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (pred.hp < pred.maxHp) {
      drawMiniHpBar(ctx, pred.x, pred.y - pred.radius - 10, pred.radius * 1.8, pred.hp / pred.maxHp, '#f87171');
    }
  }
}

function drawRivals(
  ctx: CanvasRenderingContext2D,
  rivals: readonly RivalEntity[],
  time: number,
): void {
  for (const r of rivals) {
    const size = r.radius * 3.0;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, r.radius * 1.18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.translate(-size * 0.5, -size * 0.5);
    drawBiomorph(ctx, r.genome, size, size, {
      time: time + r.phase,
      animated: true,
      detail: 'thumbnail',
      background: 'transparent',
      facingAngle: r.heading + Math.PI * 0.5,
      showGlowAura: false,
      clearBeforeDraw: false,
    });
    ctx.restore();

    if (r.health < r.maxHealth) {
      drawMiniHpBar(ctx, r.x, r.y - r.radius - 10, r.radius * 1.8, r.health / r.maxHealth, '#fbbf24');
    }
  }
}

function drawTargetBeacon(
  ctx: CanvasRenderingContext2D,
  state: BiosphereState,
): void {
  const target = state.player.target;
  if (!target || !state.player.stats.alive) return;

  const pulse = 1 + Math.sin(state.time * 8) * 0.16;
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(state.player.x, state.player.y);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(target.x, target.y, 11 * pulse, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(target.x, target.y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx: CanvasRenderingContext2D, state: BiosphereState): void {
  const { player, status, time } = state;
  const r = player.stats.radius;
  const size = r * 3.5;

  ctx.save();
  ctx.translate(player.x, player.y);

  if (status === 'apex') {
    const aura = 1 + Math.sin(time * 4) * 0.08;
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.48 * aura, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (player.feedFlash > 0) {
    ctx.fillStyle = `rgba(52, 211, 153, ${(player.feedFlash * 0.35).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.fill();
  }

  if (player.hurtFlash > 0) {
    ctx.fillStyle = `rgba(248, 113, 113, ${(player.hurtFlash * 0.42).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (!player.stats.alive) {
    ctx.globalAlpha = 0.4;
  }

  ctx.translate(-size * 0.5, -size * 0.5);
  drawBiomorph(ctx, player.genome, size, size, {
    time,
    animated: player.stats.alive,
    detail: 'full',
    background: 'transparent',
    facingAngle: player.heading + Math.PI * 0.5,
    showGlowAura: true,
    clearBeforeDraw: false,
  });
  ctx.restore();
}

/**
 * Renders one complete frame of the Living Biosphere onto a 2D canvas context.
 */
export function drawBiosphereFrame(
  ctx: CanvasRenderingContext2D,
  viewportWidth: number,
  viewportHeight: number,
  state: BiosphereState,
): void {
  ctx.save();
  drawBackdrop(ctx, viewportWidth, viewportHeight, state);

  const transform = computeArenaTransform(viewportWidth, viewportHeight, state.bounds);
  ctx.translate(transform.offsetX, transform.offsetY);
  ctx.scale(transform.scale, transform.scale);

  drawArenaFrame(ctx, state);
  drawFlora(ctx, state.flora, state.time);
  drawParticles(ctx, state.particles);
  drawTargetBeacon(ctx, state);
  drawPrey(ctx, state.prey, state.time);
  drawRivals(ctx, state.rivals, state.time);
  drawPredators(ctx, state.predators, state.time);
  drawPlayer(ctx, state);
  ctx.restore();
}
