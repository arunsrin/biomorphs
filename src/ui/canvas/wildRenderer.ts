import type { EcosystemConfig, WildSimulationState } from '../../domain';
import { drawBiomorph } from './biomorphRenderer';

const TERRAIN_PALETTE: Readonly<Record<EcosystemConfig['terrain'], [string, string, string]>> = {
  'murky-swamp': ['#081512', '#102420', 'rgba(74, 222, 128, 0.22)'],
  'basalt-crags': ['#0f121a', '#1b2030', 'rgba(148, 163, 184, 0.22)'],
  'cloud-canopy': ['#081524', '#10273e', 'rgba(125, 211, 252, 0.26)'],
  'glass-desert': ['#18130e', '#282017', 'rgba(251, 191, 36, 0.22)'],
  'abyssal-trench': ['#050b16', '#0a1830', 'rgba(56, 189, 248, 0.26)'],
  'crystalline-caverns': ['#100c20', '#1d1538', 'rgba(192, 132, 252, 0.26)'],
};

export function drawWildFrame(
  ctx: CanvasRenderingContext2D,
  state: WildSimulationState,
  canvasWidth: number,
  canvasHeight: number,
): void {
  const [darkBg, midBg, glowColor] = TERRAIN_PALETTE[state.ecosystem.terrain];
  const { width: worldW, height: worldH } = state.bounds;
  const scaleX = canvasWidth / Math.max(1, worldW);
  const scaleY = canvasHeight / Math.max(1, worldH);

  ctx.save();
  // Backdrop gradient
  const bgGrad = ctx.createRadialGradient(
    canvasWidth * 0.5,
    canvasHeight * 0.45,
    Math.min(canvasWidth, canvasHeight) * 0.08,
    canvasWidth * 0.5,
    canvasHeight * 0.5,
    Math.max(canvasWidth, canvasHeight) * 0.72,
  );
  bgGrad.addColorStop(0, midBg);
  bgGrad.addColorStop(1, darkBg);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Subtle habitat grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 1;
  const gridStepX = 76 * scaleX;
  const gridStepY = 76 * scaleY;
  ctx.beginPath();
  for (let gx = gridStepX; gx < canvasWidth; gx += gridStepX) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, canvasHeight);
  }
  for (let gy = gridStepY; gy < canvasHeight; gy += gridStepY) {
    ctx.moveTo(0, gy);
    ctx.lineTo(canvasWidth, gy);
  }
  ctx.stroke();

  // Food motes
  for (const food of state.food) {
    const fx = food.x * scaleX;
    const fy = food.y * scaleY;
    const r = Math.max(3, food.radius * Math.min(scaleX, scaleY));
    ctx.fillStyle = glowColor;
    ctx.beginPath();
    ctx.arc(fx, fy, r * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#86efac';
    ctx.beginPath();
    ctx.arc(fx, fy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Roaming predators / hazards
  for (const hz of state.hazards) {
    const hx = hz.x * scaleX;
    const hy = hz.y * scaleY;
    const hr = Math.max(8, hz.radius * Math.min(scaleX, scaleY));
    const dr = hz.detectRadius * Math.min(scaleX, scaleY) * 0.45;
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(hx, hy, dr, 0, Math.PI * 2);
    ctx.stroke();

    const angle = Math.atan2(hz.vy, hz.vx);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
    ctx.strokeStyle = 'rgba(254, 202, 202, 0.75)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(hr * 1.15, 0);
    ctx.lineTo(-hr * 0.85, -hr * 0.72);
    ctx.lineTo(-hr * 0.42, 0);
    ctx.lineTo(-hr * 0.85, hr * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Living Biomorph population
  for (const org of state.organisms) {
    const ox = org.x * scaleX;
    const oy = org.y * scaleY;
    const drawSize = Math.max(34, org.sizeRadius * 2.65 * Math.min(scaleX, scaleY));

    // Lineage dot & subtle energy ring
    const ringR = org.sizeRadius * Math.min(scaleX, scaleY) * 0.95;
    const energyFrac = Math.max(0, Math.min(1, org.energy / org.maxEnergy));
    ctx.strokeStyle = `hsla(${org.lineageHue}, 82%, 64%, 0.45)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ox, oy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * energyFrac);
    ctx.stroke();

    ctx.save();
    ctx.translate(ox - drawSize * 0.5, oy - drawSize * 0.5);
    drawBiomorph(ctx, org.genome, drawSize, drawSize, {
      time: state.timeSec + org.id * 0.37,
      animated: true,
      detail: 'thumbnail',
      background: 'transparent',
      clearBeforeDraw: false,
      facingAngle: org.angle + Math.PI / 2,
      showGlowAura: org.fitness >= 85,
    });
    ctx.restore();
  }

  if (state.status === 'extinct') {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.58)';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  }

  ctx.restore();
}
