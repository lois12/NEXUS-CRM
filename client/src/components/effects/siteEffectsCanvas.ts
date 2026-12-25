import type { ActiveSiteEffectKind, SiteEffectsConfig } from '../../config/siteEffects';

interface SnowP {
  x: number; y: number; r: number; speedY: number;
  swayAmp: number; swayFreq: number; phase: number; alpha: number; crystal: boolean; soft: boolean;
}
interface LeafP {
  x: number; y: number; size: number; speedY: number;
  swayAmp: number; swayFreq: number; phase: number; rot: number; rotSpeed: number;
  flipPhase: number; flipSpeed: number; color: string; veinColor: string; alpha: number; isPetal?: boolean; isAutumn: boolean;
}
interface RainDrop {
  x: number; y: number; len: number; speedY: number; alpha: number;
}
interface RainRipple {
  x: number; y: number; r: number; maxR: number; alpha: number;
}
interface SakuraP {
  x: number; y: number; size: number; speedY: number;
  swayAmp: number; swayFreq: number; phase: number; rot: number; rotSpeed: number;
  flipPhase: number; flipSpeed: number; color: string; alpha: number;
}
interface FireflyP {
  x: number; y: number; r: number; vx: number; vy: number; phase: number; pulseSpeed: number; alpha: number; color: string;
}
interface GossamerP {
  x: number; y: number; len: number; angle: number; vx: number; vy: number; phase: number; alpha: number; curve: number;
}
interface BlizzardP {
  x: number; y: number; len: number; speedX: number; speedY: number; r: number; alpha: number; phase: number;
}
interface ConfettiP {
  x: number; y: number; w: number; h: number; speedY: number; swayAmp: number; swayFreq: number;
  phase: number; rot: number; rotSpeed: number; flipPhase: number; flipSpeed: number; color: string; alpha: number;
}
interface FwSpark {
  x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string; r: number;
}
interface RibbonP {
  x: number; y: number; len: number; speedY: number; swayAmp: number; phase: number; rot: number; alpha: number;
}
interface HolidaySpark {
  x: number; y: number; r: number; vx: number; vy: number; phase: number; alpha: number; color: string;
}
interface BatP {
  x: number; y: number; vx: number; phase: number; flapSpeed: number; scale: number; alpha: number;
}
interface MoteP {
  x: number; y: number; r: number; vx: number; vy: number; phase: number; shimmerSpeed: number; baseAlpha: number; color: string;
}
interface MatrixCol {
  x: number; y: number; speed: number; len: number; chars: string[];
}
interface TrailP {
  x: number; y: number; vx: number; vy: number; r: number; life: number; maxLife: number; color: string;
}
interface BurstP {
  x: number; y: number; vx: number; vy: number; gravity: number; r: number; rot: number; rotSpeed: number;
  life: number; maxLife: number; color: string; kind: 'spark' | 'confetti' | 'heart';
}

const AUTUMN_PALETTE = [
  { fill: '#f59e0b', vein: 'rgba(120,53,15,0.45)' },
  { fill: '#eab308', vein: 'rgba(113,63,18,0.42)' },
  { fill: '#d97706', vein: 'rgba(120,53,15,0.45)' },
  { fill: '#ea580c', vein: 'rgba(124,45,18,0.45)' },
  { fill: '#fbbf24', vein: 'rgba(146,64,14,0.38)' },
  { fill: '#dc2626', vein: 'rgba(127,29,29,0.45)' },
];

const SPRING_PALETTE: Array<{ fill: string; vein: string; petal?: boolean }> = [
  { fill: '#22c55e', vein: 'rgba(20,83,45,0.42)' },
  { fill: '#4ade80', vein: 'rgba(20,83,45,0.36)' },
  { fill: '#84cc16', vein: 'rgba(54,83,20,0.38)' },
  { fill: '#16a34a', vein: 'rgba(20,83,45,0.44)' },
  { fill: '#10b981', vein: 'rgba(6,78,59,0.38)' },
  { fill: '#86efac', vein: 'rgba(20,83,45,0.32)' },
  { fill: '#fbcfe8', vein: 'rgba(190,24,93,0.25)', petal: true },
];

const SAKURA_PALETTE = ['#fbcfe8', '#f9a8d4', '#f472b6', '#fda4af', '#fce7f3'];
const CONFETTI_PALETTE = ['#f43f5e', '#38bdf8', '#fbbf24', '#34d399', '#a78bfa', '#fb923c', '#f472b6'];
const NORILSK_PALETTE = ['#38bdf8', '#7dd3fc', '#fbbf24', '#fde68a', '#e0f2fe'];
const HALLOWEEN_COLORS = ['#f97316', '#fb923c', '#fbbf24', '#ea580c'];
const MATRIX_CHARS = '01АБВГДЕЁЖЗКЛМНПРСТФХЦЧШЩЭЮЯ<>/{}[]#$*+=';

export function readThemePrimaryColor(isLight: boolean): string {
  try {
    const val = getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim();
    if (val) return val;
  } catch { /* ignore */ }
  return isLight ? '#0f766e' : '#00ff88';
}

function drawSnowflakeCrystal(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.lineWidth = Math.max(0.7, r * 0.22);
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r * 1.9, Math.sin(a) * r * 1.9);
    ctx.stroke();
  }
  ctx.restore();
}

function drawLeafShape(ctx: CanvasRenderingContext2D, size: number, isPetal?: boolean) {
  ctx.beginPath();
  if (isPetal) {
    ctx.moveTo(0, -size * 0.9);
    ctx.bezierCurveTo(size * 0.85, -size * 0.45, size * 0.75, size * 0.65, 0, size * 0.95);
    ctx.bezierCurveTo(-size * 0.75, size * 0.65, -size * 0.85, -size * 0.45, 0, -size * 0.9);
  } else {
    ctx.moveTo(0, -size);
    ctx.bezierCurveTo(size * 0.88, -size * 0.45, size * 0.72, size * 0.52, 0, size);
    ctx.bezierCurveTo(-size * 0.72, size * 0.52, -size * 0.88, -size * 0.45, 0, -size);
  }
  ctx.closePath();
}

function drawSakuraPetal(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  ctx.moveTo(0, size * 0.85);
  ctx.bezierCurveTo(-size * 0.85, size * 0.35, -size * 0.92, -size * 0.55, -size * 0.22, -size * 0.82);
  ctx.lineTo(0, -size * 0.52); // characteristic cherry-blossom notch
  ctx.lineTo(size * 0.22, -size * 0.82);
  ctx.bezierCurveTo(size * 0.92, -size * 0.55, size * 0.85, size * 0.35, 0, size * 0.85);
  ctx.closePath();
}

function drawHeart(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  ctx.moveTo(0, size * 0.35);
  ctx.bezierCurveTo(-size, -size * 0.35, -size * 0.85, -size * 1.05, 0, -size * 0.45);
  ctx.bezierCurveTo(size * 0.85, -size * 1.05, size, -size * 0.35, 0, size * 0.35);
  ctx.closePath();
}

function drawBat(ctx: CanvasRenderingContext2D, s: number, flap: number) {
  const wingY = Math.sin(flap) * s * 0.45;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.2);
  // Left wing
  ctx.quadraticCurveTo(-s * 0.55, -s * 0.55 + wingY, -s * 1.35, -s * 0.1 + wingY * 1.2);
  ctx.quadraticCurveTo(-s * 0.9, s * 0.2 + wingY * 0.5, -s * 0.65, s * 0.05);
  ctx.quadraticCurveTo(-s * 0.35, s * 0.3, 0, s * 0.35);
  // Right wing
  ctx.quadraticCurveTo(s * 0.35, s * 0.3, s * 0.65, s * 0.05);
  ctx.quadraticCurveTo(s * 0.9, s * 0.2 + wingY * 0.5, s * 1.35, -s * 0.1 + wingY * 1.2);
  ctx.quadraticCurveTo(s * 0.55, -s * 0.55 + wingY, 0, -s * 0.2);
  ctx.closePath();
}

function drawStGeorgeRibbon(ctx: CanvasRenderingContext2D, len: number, wave: number) {
  const h = Math.max(3, len * 0.17);
  const stripes = [
    { c: '#f97316', y: 0 },
    { c: '#18181b', y: h * 0.5 },
    { c: '#f97316', y: h },
    { c: '#18181b', y: h * 1.5 },
  ];
  ctx.lineCap = 'butt';
  ctx.lineWidth = Math.max(1.5, h * 0.52);
  for (const st of stripes) {
    ctx.strokeStyle = st.c;
    ctx.beginPath();
    ctx.moveTo(-len * 0.5, wave + st.y);
    ctx.quadraticCurveTo(0, -wave * 1.1 + st.y, len * 0.5, wave * 0.4 + st.y);
    ctx.stroke();
  }
}

export interface CanvasEngineOptions {
  effects: ActiveSiteEffectKind[];
  config: SiteEffectsConfig;
  isLight: boolean;
  lowFx: boolean;
  reducedMotion: boolean;
  primaryColor: string;
}

export function mountEffectsCanvas(canvas: HTMLCanvasElement, opts: CanvasEngineOptions): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const {
    effects,
    config,
    isLight,
    lowFx,
    reducedMotion,
    primaryColor,
  } = opts;

  const enabled = new Set<ActiveSiteEffectKind>(effects);
  const hasSnow = enabled.has('snow') || (enabled.has('newyear') && config.newYear.snow && !enabled.has('snow'));
  const snowSoftOnly = !enabled.has('snow');
  const hasAutumn = enabled.has('autumn');
  const hasSpring = enabled.has('spring');
  const hasSummerMotes = enabled.has('summer') && config.sunMotes;
  const hasRain = enabled.has('rain');
  const hasSakura = enabled.has('sakura');
  const hasFireflies = enabled.has('fireflies');
  const hasIndianSummer = enabled.has('indian_summer');
  const hasBlizzard = enabled.has('blizzard');
  const hasConfetti = enabled.has('confetti');
  const hasFireworks = enabled.has('fireworks');
  const hasVictory = enabled.has('victory_day');
  const hasNorilskDay = enabled.has('norilsk_day');
  const hasHalloween = enabled.has('halloween');
  const hasMatrix = enabled.has('matrix');
  const hasCursorTrail = enabled.has('cursor_trail');
  const hasClickBurst = enabled.has('click_burst');

  const continuousSystemsCount = [
    hasSnow, hasAutumn, hasSpring, hasSummerMotes, hasRain, hasSakura,
    hasFireflies, hasIndianSummer, hasBlizzard, hasConfetti, hasVictory,
    hasNorilskDay, hasHalloween, hasMatrix,
  ].filter(Boolean).length;

  const perfFactor = lowFx ? 0.55 : reducedMotion ? 0.35 : 1;
  const intFactor = config.intensity === 'low' ? 0.6 : config.intensity === 'high' ? 1.4 : 1;
  const multiScale = continuousSystemsCount > 2 ? Math.max(0.45, 1 / Math.sqrt(continuousSystemsCount / 1.5)) : 1;
  const eff = perfFactor * intFactor * multiScale;
  const speedFactor = reducedMotion ? 0.25 : lowFx ? 0.85 : 1;

  let width = window.innerWidth;
  let height = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

  const resize = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  // Particle pools
  const snowList: SnowP[] = [];
  const autumnList: LeafP[] = [];
  const springList: LeafP[] = [];
  const rainList: RainDrop[] = [];
  const rippleList: RainRipple[] = [];
  const sakuraList: SakuraP[] = [];
  const fireflyList: FireflyP[] = [];
  const gossamerList: GossamerP[] = [];
  const blizzardList: BlizzardP[] = [];
  const confettiList: ConfettiP[] = [];
  const fwSparks: FwSpark[] = [];
  const ribbons: RibbonP[] = [];
  const victorySparks: HolidaySpark[] = [];
  const norilskSparks: HolidaySpark[] = [];
  const bats: BatP[] = [];
  const halloweenMotes: MoteP[] = [];
  const summerMotes: MoteP[] = [];
  const matrixCols: MatrixCol[] = [];
  const trailList: TrailP[] = [];
  const burstList: BurstP[] = [];

  let nextFwAt = performance.now() + 600;
  let lastTrailPt = { x: -100, y: -100 };
  let lastTrailTime = 0;

  if (hasSnow) {
    const count = Math.max(8, Math.round((snowSoftOnly ? 32 : 50) * eff));
    for (let i = 0; i < count; i++) {
      const r = 1.2 + Math.random() * 3.4;
      snowList.push({
        x: Math.random() * width, y: Math.random() * height, r,
        speedY: (0.45 + Math.random() * 1.15) * (r * 0.28 + 0.65),
        swayAmp: 10 + Math.random() * 24, swayFreq: 0.0008 + Math.random() * 0.0014,
        phase: Math.random() * Math.PI * 2, alpha: (snowSoftOnly ? 0.25 : 0.35) + Math.random() * 0.55,
        crystal: r >= 2.8 && Math.random() < 0.35, soft: snowSoftOnly,
      });
    }
  }

  if (hasAutumn) {
    const count = Math.max(5, Math.round(26 * eff));
    for (let i = 0; i < count; i++) {
      const p = AUTUMN_PALETTE[Math.floor(Math.random() * AUTUMN_PALETTE.length)];
      autumnList.push({
        x: Math.random() * width, y: Math.random() * height, size: 8.5 + Math.random() * 10,
        speedY: 0.72 + Math.random() * 1.25, swayAmp: 22 + Math.random() * 34, swayFreq: 0.0013 + Math.random() * 0.0017,
        phase: Math.random() * Math.PI * 2, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 0.032,
        flipPhase: Math.random() * Math.PI * 2, flipSpeed: 0.0014 + Math.random() * 0.002,
        color: p.fill, veinColor: p.vein, alpha: 0.68 + Math.random() * 0.28, isAutumn: true,
      });
    }
  }

  if (hasSpring) {
    const count = Math.max(5, Math.round(24 * eff));
    for (let i = 0; i < count; i++) {
      const p = SPRING_PALETTE[Math.floor(Math.random() * SPRING_PALETTE.length)];
      springList.push({
        x: Math.random() * width, y: Math.random() * height, size: 7.5 + Math.random() * 8.5,
        speedY: 0.5 + Math.random() * 0.9, swayAmp: 16 + Math.random() * 32, swayFreq: 0.0011 + Math.random() * 0.0018,
        phase: Math.random() * Math.PI * 2, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 0.022,
        flipPhase: Math.random() * Math.PI * 2, flipSpeed: 0.0012 + Math.random() * 0.002,
        color: p.fill, veinColor: p.vein, alpha: 0.65 + Math.random() * 0.3, isPetal: Boolean(p.petal), isAutumn: false,
      });
    }
  }

  if (hasRain) {
    const count = Math.max(18, Math.round(85 * eff));
    for (let i = 0; i < count; i++) {
      rainList.push({
        x: Math.random() * (width + 120), y: Math.random() * height,
        len: 11 + Math.random() * 16, speedY: 10 + Math.random() * 9, alpha: 0.22 + Math.random() * 0.35,
      });
    }
  }

  if (hasSakura) {
    const count = Math.max(6, Math.round(26 * eff));
    for (let i = 0; i < count; i++) {
      sakuraList.push({
        x: Math.random() * width, y: Math.random() * height, size: 6 + Math.random() * 6.5,
        speedY: 0.55 + Math.random() * 0.95, swayAmp: 20 + Math.random() * 35, swayFreq: 0.0012 + Math.random() * 0.0016,
        phase: Math.random() * Math.PI * 2, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 0.025,
        flipPhase: Math.random() * Math.PI * 2, flipSpeed: 0.0015 + Math.random() * 0.0018,
        color: SAKURA_PALETTE[Math.floor(Math.random() * SAKURA_PALETTE.length)], alpha: 0.68 + Math.random() * 0.28,
      });
    }
  }

  if (hasFireflies) {
    const count = Math.max(8, Math.round(30 * eff));
    const colors = isLight ? ['#ca8a04', '#65a30d', '#16a34a'] : ['#fef08a', '#fde047', '#d9f99d', '#bef264'];
    for (let i = 0; i < count; i++) {
      fireflyList.push({
        x: Math.random() * width, y: height * (0.2 + Math.random() * 0.85), r: 1.6 + Math.random() * 2.4,
        vx: (Math.random() - 0.5) * 0.35, vy: -0.22 - Math.random() * 0.42,
        phase: Math.random() * Math.PI * 2, pulseSpeed: 0.0016 + Math.random() * 0.0026,
        alpha: 0.45 + Math.random() * 0.5, color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  }

  if (hasIndianSummer) {
    const count = Math.max(4, Math.round(14 * eff));
    for (let i = 0; i < count; i++) {
      gossamerList.push({
        x: Math.random() * width, y: Math.random() * height, len: 26 + Math.random() * 42,
        angle: -0.35 + (Math.random() - 0.5) * 0.35, vx: 0.45 + Math.random() * 0.65, vy: 0.15 + Math.random() * 0.25,
        phase: Math.random() * Math.PI * 2, alpha: 0.28 + Math.random() * 0.38, curve: (Math.random() - 0.5) * 14,
      });
    }
  }

  if (hasBlizzard) {
    const count = Math.max(16, Math.round(65 * eff));
    for (let i = 0; i < count; i++) {
      blizzardList.push({
        x: Math.random() * width, y: height * (0.62 + Math.random() * 0.4),
        len: 18 + Math.random() * 34, speedX: 4.5 + Math.random() * 6.5, speedY: (Math.random() - 0.5) * 0.4,
        r: 1 + Math.random() * 1.8, alpha: 0.25 + Math.random() * 0.5, phase: Math.random() * Math.PI * 2,
      });
    }
  }

  if (hasConfetti) {
    const count = Math.max(10, Math.round(42 * eff));
    for (let i = 0; i < count; i++) {
      confettiList.push({
        x: Math.random() * width, y: Math.random() * height, w: 5 + Math.random() * 5, h: 2.8 + Math.random() * 2.5,
        speedY: 1.0 + Math.random() * 1.9, swayAmp: 14 + Math.random() * 26, swayFreq: 0.0015 + Math.random() * 0.002,
        phase: Math.random() * Math.PI * 2, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 0.06,
        flipPhase: Math.random() * Math.PI * 2, flipSpeed: 0.0025 + Math.random() * 0.003,
        color: CONFETTI_PALETTE[Math.floor(Math.random() * CONFETTI_PALETTE.length)], alpha: 0.78 + Math.random() * 0.2,
      });
    }
  }

  if (hasVictory) {
    const rCount = Math.max(3, Math.round(9 * eff));
    for (let i = 0; i < rCount; i++) {
      ribbons.push({
        x: Math.random() * width, y: Math.random() * height, len: 18 + Math.random() * 12,
        speedY: 0.45 + Math.random() * 0.7, swayAmp: 18 + Math.random() * 24,
        phase: Math.random() * Math.PI * 2, rot: (Math.random() - 0.5) * 0.6, alpha: 0.78 + Math.random() * 0.2,
      });
    }
    const sCount = Math.max(8, Math.round(24 * eff));
    for (let i = 0; i < sCount; i++) {
      victorySparks.push({
        x: Math.random() * width, y: Math.random() * height, r: 1.4 + Math.random() * 2.4,
        vx: (Math.random() - 0.5) * 0.25, vy: -0.25 - Math.random() * 0.4,
        phase: Math.random() * Math.PI * 2, alpha: 0.4 + Math.random() * 0.45,
        color: Math.random() < 0.65 ? '#ef4444' : '#fbbf24',
      });
    }
  }

  if (hasNorilskDay) {
    const count = Math.max(10, Math.round(34 * eff));
    for (let i = 0; i < count; i++) {
      norilskSparks.push({
        x: Math.random() * width, y: Math.random() * height, r: 1.5 + Math.random() * 2.8,
        vx: (Math.random() - 0.5) * 0.35, vy: -0.35 - Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2, alpha: 0.45 + Math.random() * 0.45,
        color: NORILSK_PALETTE[Math.floor(Math.random() * NORILSK_PALETTE.length)],
      });
    }
  }

  if (hasHalloween) {
    const batCount = Math.max(3, Math.round(7 * eff));
    for (let i = 0; i < batCount; i++) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      bats.push({
        x: Math.random() * width, y: height * (0.08 + Math.random() * 0.36),
        vx: dir * (0.65 + Math.random() * 0.95), phase: Math.random() * Math.PI * 2,
        flapSpeed: 0.008 + Math.random() * 0.006, scale: 8 + Math.random() * 5, alpha: 0.45 + Math.random() * 0.4,
      });
    }
    const mCount = Math.max(6, Math.round(18 * eff));
    for (let i = 0; i < mCount; i++) {
      halloweenMotes.push({
        x: Math.random() * width, y: height * (0.55 + Math.random() * 0.45), r: 1.8 + Math.random() * 2.8,
        vx: (Math.random() - 0.5) * 0.3, vy: -0.25 - Math.random() * 0.45, phase: Math.random() * Math.PI * 2,
        shimmerSpeed: 0.002 + Math.random() * 0.002, baseAlpha: 0.45 + Math.random() * 0.4,
        color: HALLOWEEN_COLORS[Math.floor(Math.random() * HALLOWEEN_COLORS.length)],
      });
    }
  }

  if (hasSummerMotes) {
    const count = Math.max(5, Math.round(22 * eff));
    const fromLeft = config.sunCorner === 'left';
    for (let i = 0; i < count; i++) {
      summerMotes.push({
        x: fromLeft ? Math.random() * width * 0.85 : width * (0.15 + Math.random() * 0.85),
        y: Math.random() * height, r: 1.4 + Math.random() * 3.6, vx: (Math.random() - 0.35) * 0.25,
        vy: -0.18 - Math.random() * 0.38, phase: Math.random() * Math.PI * 2,
        shimmerSpeed: 0.0014 + Math.random() * 0.0022, baseAlpha: 0.25 + Math.random() * 0.45,
        color: '#fbbf24',
      });
    }
  }

  if (hasMatrix) {
    const colStep = lowFx ? 38 : 28;
    const count = Math.max(8, Math.floor((width / colStep) * (0.5 + 0.5 * eff)));
    for (let i = 0; i < count; i++) {
      const len = 6 + Math.floor(Math.random() * 10);
      matrixCols.push({
        x: i * colStep + Math.random() * 8, y: Math.random() * (height + 200),
        speed: 1.8 + Math.random() * 2.8, len,
        chars: Array.from({ length: len }, () => MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)]),
      });
    }
  }

  // Interactive listeners: cursor trail & click burst
  const onPointerMove = (e: PointerEvent) => {
    if (!hasCursorTrail || e.pointerType === 'touch') return;
    const now = performance.now();
    const dist = Math.hypot(e.clientX - lastTrailPt.x, e.clientY - lastTrailPt.y);
    if (dist < 8 && now - lastTrailTime < 24) return;
    lastTrailPt = { x: e.clientX, y: e.clientY };
    lastTrailTime = now;

    const style = config.cursorTrailStyle;
    const color =
      style === 'gold'
        ? (Math.random() < 0.5 ? '#fbbf24' : '#fde68a')
        : style === 'snow'
          ? '#e0f2fe'
          : primaryColor;
    trailList.push({
      x: e.clientX + (Math.random() - 0.5) * 4,
      y: e.clientY + (Math.random() - 0.5) * 4,
      vx: (Math.random() - 0.5) * 1.1,
      vy: (Math.random() - 0.5) * 1.1 + (style === 'snow' ? 0.3 : 0),
      r: style === 'snow' ? 2 + Math.random() * 2.4 : 2.2 + Math.random() * 2.5,
      life: 1,
      maxLife: 24 + Math.random() * 14,
      color,
    });
    if (trailList.length > 80) trailList.shift();
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!hasClickBurst) return;
    const style = config.clickBurstStyle;
    const count = style === 'confetti' ? 18 : 12;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 1.8 + Math.random() * 3.4;
      if (style === 'hearts') {
        burstList.push({
          x: e.clientX, y: e.clientY,
          vx: (Math.random() - 0.5) * 2.6, vy: -1.6 - Math.random() * 2.4, gravity: -0.02,
          r: 5 + Math.random() * 4.5, rot: (Math.random() - 0.5) * 0.5, rotSpeed: (Math.random() - 0.5) * 0.04,
          life: 1, maxLife: 45 + Math.random() * 20,
          color: ['#f43f5e', '#fb7185', '#f472b6', '#fda4af'][Math.floor(Math.random() * 4)],
          kind: 'heart',
        });
      } else if (style === 'confetti') {
        burstList.push({
          x: e.clientX, y: e.clientY,
          vx: Math.cos(a) * spd * 1.25, vy: Math.sin(a) * spd * 1.25 - 1.4, gravity: 0.14,
          r: 4 + Math.random() * 4, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 0.18,
          life: 1, maxLife: 42 + Math.random() * 18,
          color: CONFETTI_PALETTE[Math.floor(Math.random() * CONFETTI_PALETTE.length)],
          kind: 'confetti',
        });
      } else {
        burstList.push({
          x: e.clientX, y: e.clientY,
          vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, gravity: 0.04,
          r: 2.2 + Math.random() * 2.8, rot: 0, rotSpeed: 0,
          life: 1, maxLife: 28 + Math.random() * 14,
          color: Math.random() < 0.7 ? primaryColor : '#ffffff',
          kind: 'spark',
        });
      }
    }
    if (burstList.length > 120) burstList.splice(0, burstList.length - 120);
  };

  if (hasCursorTrail) window.addEventListener('pointermove', onPointerMove, { passive: true });
  if (hasClickBurst) window.addEventListener('pointerdown', onPointerDown, { passive: true });

  let rafId = 0;
  let lastTime = performance.now();
  let lastDraw = lastTime;
  let frameCount = 0;

  const renderLeaves = (list: LeafP[], now: number, dt: number) => {
    for (const l of list) {
      l.y += l.speedY * speedFactor * dt;
      l.x += Math.sin(now * l.swayFreq + l.phase) * (l.isAutumn ? 0.85 : 0.65) * dt;
      l.rot += l.rotSpeed * speedFactor * dt;
      l.flipPhase += l.flipSpeed * speedFactor * dt;
      if (l.y > height + 26) { l.y = -24; l.x = Math.random() * width; }
      if (l.x < -28) l.x = width + 20;
      if (l.x > width + 28) l.x = -20;
      const squashY = reducedMotion ? 1 : Math.cos(l.flipPhase) * 0.65 + 0.35;
      const alpha = isLight ? l.alpha * 0.85 : l.alpha;
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.rot);
      ctx.scale(1, squashY);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = l.color;
      if (!lowFx && !isLight) { ctx.shadowBlur = l.isAutumn ? 8 : 6; ctx.shadowColor = l.color; }
      drawLeafShape(ctx!, l.size, l.isPetal);
      ctx.fill();
      ctx!.shadowBlur = 0;
      ctx.strokeStyle = l.veinColor;
      ctx.lineWidth = Math.max(0.8, l.size * 0.09);
      ctx.beginPath();
      ctx.moveTo(0, -l.size * 0.78);
      ctx.lineTo(0, l.size * 0.78);
      ctx.stroke();
      ctx.restore();
    }
  };

  const render = (now: number) => {
    rafId = requestAnimationFrame(render);
    if (lowFx && now - lastDraw < 30) return;
    const dt = Math.min(2.2, Math.max(0.3, (now - lastTime) / 16.67));
    lastTime = now;
    lastDraw = now;
    frameCount++;

    ctx.clearRect(0, 0, width, height);

    // 1. Snow
    if (snowList.length > 0) {
      for (const f of snowList) {
        f.y += f.speedY * speedFactor * dt;
        f.x += Math.sin(now * f.swayFreq + f.phase) * 0.35 * dt;
        if (f.y > height + 12) { f.y = -10; f.x = Math.random() * width; }
        if (f.x < -14) f.x = width + 10;
        if (f.x > width + 14) f.x = -10;
        if (isLight) {
          ctx.fillStyle = `rgba(125, 175, 215, ${f.alpha * 0.72})`;
          ctx.strokeStyle = `rgba(100, 155, 200, ${f.alpha * 0.65})`;
        } else {
          ctx.fillStyle = `rgba(240, 248, 255, ${f.alpha * (f.soft ? 0.85 : 1)})`;
          ctx.strokeStyle = `rgba(224, 242, 254, ${f.alpha * 0.9})`;
          if (!lowFx && f.r > 2.4) { ctx.shadowBlur = 6; ctx.shadowColor = 'rgba(186, 230, 253, 0.45)'; }
        }
        if (f.crystal) drawSnowflakeCrystal(ctx, f.x, f.y, f.r, now * 0.0003 + f.phase);
        else { ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill(); }
        if (!lowFx && !isLight) ctx.shadowBlur = 0;
      }
    }

    // 2. Autumn & Spring leaves
    if (autumnList.length > 0) renderLeaves(autumnList, now, dt);
    if (springList.length > 0) renderLeaves(springList, now, dt);

    // 3. Rain + ripples
    if (rainList.length > 0) {
      ctx.lineWidth = 1.15;
      ctx.lineCap = 'round';
      ctx.strokeStyle = isLight ? 'rgba(71, 114, 168, 0.45)' : 'rgba(147, 197, 253, 0.5)';
      for (const d of rainList) {
        d.y += d.speedY * speedFactor * dt;
        d.x -= d.speedY * 0.22 * speedFactor * dt;
        if (d.y > height || d.x < -40) {
          if (!lowFx && Math.random() < 0.06 && rippleList.length < 26) {
            rippleList.push({ x: Math.max(12, d.x), y: height * (0.78 + Math.random() * 0.2), r: 1, maxR: 6 + Math.random() * 9, alpha: 0.45 });
          }
          d.y = -20;
          d.x = Math.random() * (width + 100);
        }
        ctx.globalAlpha = d.alpha;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.22, d.y + d.len);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (let i = rippleList.length - 1; i >= 0; i--) {
        const rp = rippleList[i];
        rp.r += 0.28 * dt;
        rp.alpha -= 0.018 * dt;
        if (rp.alpha <= 0 || rp.r >= rp.maxR) { rippleList.splice(i, 1); continue; }
        ctx.save();
        ctx.globalAlpha = rp.alpha;
        ctx.strokeStyle = isLight ? 'rgba(71, 114, 168, 0.65)' : 'rgba(147, 197, 253, 0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 4. Sakura petals
    if (sakuraList.length > 0) {
      for (const s of sakuraList) {
        s.y += s.speedY * speedFactor * dt;
        s.x += Math.sin(now * s.swayFreq + s.phase) * 0.75 * dt - 0.25 * dt;
        s.rot += s.rotSpeed * speedFactor * dt;
        s.flipPhase += s.flipSpeed * speedFactor * dt;
        if (s.y > height + 20) { s.y = -18; s.x = Math.random() * width; }
        if (s.x < -20) s.x = width + 14;
        const sq = reducedMotion ? 1 : Math.cos(s.flipPhase) * 0.6 + 0.4;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.scale(1, sq);
        ctx.globalAlpha = isLight ? s.alpha * 0.88 : s.alpha;
        ctx.fillStyle = s.color;
        drawSakuraPetal(ctx, s.size);
        ctx.fill();
        ctx.restore();
      }
    }

    // 5. Fireflies
    if (fireflyList.length > 0) {
      for (const ff of fireflyList) {
        ff.x += (ff.vx + Math.sin(now * 0.001 + ff.phase) * 0.25) * dt;
        ff.y += ff.vy * speedFactor * dt;
        if (ff.y < -16) { ff.y = height + 12; ff.x = Math.random() * width; }
        if (ff.x < -16) ff.x = width + 10;
        if (ff.x > width + 16) ff.x = -10;
        const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now * ff.pulseSpeed + ff.phase));
        ctx.save();
        ctx.globalAlpha = ff.alpha * pulse * (isLight ? 0.75 : 1);
        const g = ctx.createRadialGradient(ff.x, ff.y, 0, ff.x, ff.y, ff.r * 3.8);
        g.addColorStop(0, ff.color);
        g.addColorStop(0.4, isLight ? 'rgba(202,138,4,0.3)' : 'rgba(253,224,71,0.35)');
        g.addColorStop(1, 'rgba(253,224,71,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ff.x, ff.y, ff.r * 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 6. Indian summer gossamer threads
    if (gossamerList.length > 0) {
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.05;
      for (const g of gossamerList) {
        g.x += g.vx * speedFactor * dt;
        g.y += (g.vy + Math.sin(now * 0.0012 + g.phase) * 0.25) * dt;
        if (g.x > width + 60) { g.x = -60; g.y = Math.random() * height; }
        if (g.y > height + 40) g.y = -20;
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.rotate(g.angle + Math.sin(now * 0.0009 + g.phase) * 0.1);
        ctx.globalAlpha = g.alpha;
        ctx.strokeStyle = isLight ? 'rgba(180, 138, 72, 0.65)' : 'rgba(241, 245, 249, 0.8)';
        ctx.beginPath();
        ctx.moveTo(-g.len * 0.5, 0);
        ctx.quadraticCurveTo(0, g.curve, g.len * 0.5, 0);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7. Polar blizzard (low ground snow streams)
    if (blizzardList.length > 0) {
      ctx.lineCap = 'round';
      for (const b of blizzardList) {
        b.x += b.speedX * speedFactor * dt;
        b.y += (b.speedY + Math.sin(now * 0.004 + b.phase) * 0.25) * dt;
        if (b.x > width + 50) {
          b.x = -50;
          b.y = height * (0.62 + Math.random() * 0.4);
        }
        ctx.save();
        ctx.globalAlpha = b.alpha * (isLight ? 0.55 : 0.82);
        ctx.strokeStyle = isLight ? 'rgba(120, 165, 208, 0.8)' : 'rgba(224, 242, 254, 0.85)';
        ctx.lineWidth = b.r;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x + b.len, b.y - b.len * 0.08);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. Summer motes
    if (summerMotes.length > 0) {
      for (const m of summerMotes) {
        m.x += m.vx * speedFactor * dt + Math.sin(now * 0.0008 + m.phase) * 0.18 * dt;
        m.y += m.vy * speedFactor * dt;
        if (m.y < -14) { m.y = height + 10; m.x = Math.random() * width; }
        if (m.x < -14) m.x = width + 10;
        if (m.x > width + 14) m.x = -10;
        const shimmer = 0.55 + 0.45 * Math.sin(now * m.shimmerSpeed + m.phase);
        ctx.save();
        ctx.globalAlpha = m.baseAlpha * shimmer * (isLight ? 0.78 : 1);
        const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 2.4);
        grad.addColorStop(0, m.color);
        grad.addColorStop(0.5, isLight ? 'rgba(245,158,11,0.28)' : 'rgba(251,191,36,0.28)');
        grad.addColorStop(1, 'rgba(251,191,36,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 9. Confetti
    if (confettiList.length > 0) {
      for (const c of confettiList) {
        c.y += c.speedY * speedFactor * dt;
        c.x += Math.sin(now * c.swayFreq + c.phase) * 0.85 * dt;
        c.rot += c.rotSpeed * speedFactor * dt;
        c.flipPhase += c.flipSpeed * speedFactor * dt;
        if (c.y > height + 16) { c.y = -14; c.x = Math.random() * width; }
        if (c.x < -16) c.x = width + 10;
        if (c.x > width + 16) c.x = -10;
        const sq = reducedMotion ? 1 : Math.cos(c.flipPhase);
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.scale(1, Math.max(0.15, Math.abs(sq)));
        ctx.globalAlpha = c.alpha * (isLight ? 0.85 : 1);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        ctx.restore();
      }
    }

    // 10. Fireworks in upper sky
    if (hasFireworks) {
      if (!reducedMotion && now >= nextFwAt) {
        const cx = width * (0.15 + Math.random() * 0.7);
        const cy = height * (0.1 + Math.random() * 0.28);
        const baseColor = CONFETTI_PALETTE[Math.floor(Math.random() * CONFETTI_PALETTE.length)];
        const n = lowFx ? 18 : 28;
        for (let i = 0; i < n; i++) {
          const a = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.18;
          const spd = 1.4 + Math.random() * 2.6;
          fwSparks.push({
            x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            life: 1, maxLife: 42 + Math.random() * 22,
            color: Math.random() < 0.75 ? baseColor : '#ffffff', r: 1.4 + Math.random() * 1.8,
          });
        }
        nextFwAt = now + (lowFx ? 3200 : 1800 + Math.random() * 2400);
      }
      for (let i = fwSparks.length - 1; i >= 0; i--) {
        const sp = fwSparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= 0.975;
        sp.vy = sp.vy * 0.975 + 0.032 * dt;
        sp.life -= dt / sp.maxLife;
        if (sp.life <= 0) { fwSparks.splice(i, 1); continue; }
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life) * (isLight ? 0.85 : 1);
        ctx.fillStyle = sp.color;
        if (!lowFx && !isLight) { ctx.shadowBlur = 8; ctx.shadowColor = sp.color; }
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r * Math.max(0.4, sp.life), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 11. Victory Day (St. George ribbons + red/gold sparks)
    if (ribbons.length > 0) {
      for (const rb of ribbons) {
        rb.y += rb.speedY * speedFactor * dt;
        rb.x += Math.sin(now * 0.0014 + rb.phase) * 0.55 * dt;
        if (rb.y > height + 26) { rb.y = -24; rb.x = Math.random() * width; }
        const wave = Math.sin(now * 0.004 + rb.phase) * 3.5;
        ctx.save();
        ctx.translate(rb.x, rb.y);
        ctx.rotate(rb.rot + Math.sin(now * 0.0016 + rb.phase) * 0.15);
        ctx.globalAlpha = rb.alpha;
        drawStGeorgeRibbon(ctx, rb.len, wave);
        ctx.restore();
      }
      for (const sp of victorySparks) {
        sp.x += sp.vx * dt;
        sp.y += sp.vy * speedFactor * dt;
        if (sp.y < -12) { sp.y = height + 10; sp.x = Math.random() * width; }
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.0025 + sp.phase);
        ctx.save();
        ctx.globalAlpha = sp.alpha * pulse;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 12. Norilsk City Day sparks
    if (norilskSparks.length > 0) {
      for (const sp of norilskSparks) {
        sp.x += (sp.vx + Math.sin(now * 0.0012 + sp.phase) * 0.2) * dt;
        sp.y += sp.vy * speedFactor * dt;
        if (sp.y < -12) { sp.y = height + 10; sp.x = Math.random() * width; }
        const pulse = 0.45 + 0.55 * Math.sin(now * 0.0022 + sp.phase);
        ctx.save();
        ctx.globalAlpha = sp.alpha * pulse * (isLight ? 0.78 : 1);
        ctx.fillStyle = sp.color;
        if (!lowFx && !isLight) { ctx.shadowBlur = 6; ctx.shadowColor = sp.color; }
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 13. Halloween bats & warm orange embers
    if (bats.length > 0) {
      for (const b of bats) {
        b.x += b.vx * speedFactor * dt;
        b.y += Math.sin(now * 0.003 + b.phase) * 0.45 * dt;
        b.phase += b.flapSpeed * speedFactor * dt;
        if (b.x > width + 35) { b.x = -30; b.y = height * (0.08 + Math.random() * 0.36); }
        if (b.x < -35) { b.x = width + 30; b.y = height * (0.08 + Math.random() * 0.36); }
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.scale(b.vx >= 0 ? 1 : -1, 1);
        ctx.globalAlpha = b.alpha * (isLight ? 0.65 : 1);
        ctx.fillStyle = isLight ? '#27272a' : '#18141f';
        drawBat(ctx, b.scale, b.phase);
        ctx.fill();
        ctx.restore();
      }
      for (const m of halloweenMotes) {
        m.x += m.vx * dt;
        m.y += m.vy * speedFactor * dt;
        if (m.y < height * 0.35) { m.y = height + 10; m.x = Math.random() * width; }
        const sh = 0.45 + 0.55 * Math.sin(now * m.shimmerSpeed + m.phase);
        ctx.save();
        ctx.globalAlpha = m.baseAlpha * sh;
        const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 3.2);
        g.addColorStop(0, m.color);
        g.addColorStop(1, 'rgba(249,115,22,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 14. Matrix digital rain
    if (matrixCols.length > 0) {
      ctx.font = '13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (const col of matrixCols) {
        col.y += col.speed * speedFactor * dt;
        if (col.y - col.len * 16 > height) {
          col.y = -Math.random() * 120;
          if (frameCount % 6 === 0) {
            for (let k = 0; k < col.chars.length; k++) {
              if (Math.random() < 0.25) col.chars[k] = MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)];
            }
          }
        }
        for (let k = 0; k < col.len; k++) {
          const cy = col.y - k * 16;
          if (cy < -12 || cy > height + 12) continue;
          const fade = 1 - k / col.len;
          ctx.globalAlpha = fade * (k === 0 ? 0.52 : 0.26) * (isLight ? 0.65 : 1);
          ctx.fillStyle = k === 0 ? (isLight ? '#0f766e' : '#ffffff') : primaryColor;
          ctx.fillText(col.chars[k], col.x, cy);
        }
      }
      ctx.globalAlpha = 1;
    }

    // 15. Cursor trail particles
    if (trailList.length > 0) {
      for (let i = trailList.length - 1; i >= 0; i--) {
        const p = trailList[i];
        p.life -= dt / p.maxLife;
        if (p.life <= 0) { trailList.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life) * 0.78;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.6, p.r * p.life), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 16. Click burst particles
    if (burstList.length > 0) {
      for (let i = burstList.length - 1; i >= 0; i--) {
        const p = burstList[i];
        p.life -= dt / p.maxLife;
        if (p.life <= 0) { burstList.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.vx *= 0.98;
        p.rot += p.rotSpeed * dt;
        const a = Math.max(0, p.life);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = a * (isLight ? 0.88 : 1);
        ctx.fillStyle = p.color;
        if (p.kind === 'heart') {
          drawHeart(ctx, p.r * (0.7 + 0.4 * a));
          ctx.fill();
        } else if (p.kind === 'confetti') {
          ctx.fillRect(-p.r * 0.5, -p.r * 0.3, p.r, p.r * 0.6);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(0.8, p.r * a), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  };

  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!rafId) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(render);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  rafId = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    if (hasCursorTrail) window.removeEventListener('pointermove', onPointerMove);
    if (hasClickBurst) window.removeEventListener('pointerdown', onPointerDown);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
