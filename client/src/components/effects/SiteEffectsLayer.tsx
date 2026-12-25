import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { dashboardApi } from '../../services/api';
import { getSocket } from '../../services/socket';
import {
  SITE_EFFECTS_PREVIEW_EVENT,
  getActiveEffects,
  isPublicRoute,
  normalizeSiteEffects,
  readCachedSiteEffects,
  writeCachedSiteEffects,
  type SiteEffectsConfig,
} from '../../config/siteEffects';

interface SnowParticle {
  x: number;
  y: number;
  r: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alpha: number;
  crystal: boolean;
  soft?: boolean;
}

interface LeafParticle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  rot: number;
  rotSpeed: number;
  flipPhase: number;
  flipSpeed: number;
  color: string;
  veinColor: string;
  alpha: number;
  isPetal?: boolean;
  isAutumn: boolean;
}

interface SunMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  shimmerSpeed: number;
  baseAlpha: number;
  color: string;
}

interface NyFloater {
  id: number;
  src: string;
  xFrac: number;
  yFrac: number;
  size: number;
  ampX: number;
  ampY: number;
  dur: number;
  rot: number;
  delay: number;
  ice: boolean;
}

const AUTUMN_PALETTE: Array<{ fill: string; vein: string }> = [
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
  { fill: '#fdf2f8', vein: 'rgba(190,24,93,0.2)', petal: true },
];

const SUMBER_MOTE_COLORS = ['#fde68a', '#fbbf24', '#fef3c7', '#fdba74'];

function intensityScale(intensity: SiteEffectsConfig['intensity']): number {
  if (intensity === 'low') return 0.6;
  if (intensity === 'high') return 1.45;
  return 1;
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

export default function SiteEffectsLayer() {
  const location = useLocation();
  const [serverConfig, setServerConfig] = useState<SiteEffectsConfig>(() => readCachedSiteEffects());
  const [previewConfig, setPreviewConfig] = useState<SiteEffectsConfig | null>(null);
  const [isLight, setIsLight] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('theme-light')
  );
  const [lowFx, setLowFx] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('low-fx')
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeConfig = previewConfig ?? serverConfig;

  // ── Fetch saved global effects & listen for realtime updates ──
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await dashboardApi.getEffects();
        if (alive && res?.success && res.data) {
          const next = normalizeSiteEffects(res.data);
          setServerConfig(next);
          writeCachedSiteEffects(next);
        }
      } catch { /* offline — keep cached */ }
    };
    load();
    const poll = window.setInterval(load, 60000);
    return () => {
      alive = false;
      window.clearInterval(poll);
    };
  }, []);

  // Realtime Socket.IO broadcast when admin saves effects
  useEffect(() => {
    const socket = getSocket();
    const onEffects = (payload: unknown) => {
      const next = normalizeSiteEffects(payload);
      setServerConfig(next);
      writeCachedSiteEffects(next);
    };
    socket.on('site:effects', onEffects);
    return () => {
      socket.off('site:effects', onEffects);
    };
  }, []);

  // Live preview from Admin → Эффекты tab + instant local save sync
  useEffect(() => {
    const onPreview = (e: Event) => {
      const detail = (e as CustomEvent<SiteEffectsConfig | null>).detail;
      setPreviewConfig(detail ? normalizeSiteEffects(detail) : null);
    };
    const onSaved = (e: Event) => {
      const detail = (e as CustomEvent<SiteEffectsConfig | null>).detail;
      if (detail) {
        const next = normalizeSiteEffects(detail);
        setServerConfig(next);
        setPreviewConfig(null);
        writeCachedSiteEffects(next);
      }
    };
    window.addEventListener(SITE_EFFECTS_PREVIEW_EVENT, onPreview as EventListener);
    window.addEventListener('nexus:effects-saved', onSaved as EventListener);
    return () => {
      window.removeEventListener(SITE_EFFECTS_PREVIEW_EVENT, onPreview as EventListener);
      window.removeEventListener('nexus:effects-saved', onSaved as EventListener);
    };
  }, []);

  // Observe theme (office-light) & LITE mode (low-fx) class toggles on <html>
  useEffect(() => {
    const syncClasses = () => {
      setIsLight(document.documentElement.classList.contains('theme-light'));
      setLowFx(document.documentElement.classList.contains('low-fx'));
    };
    syncClasses();
    const mo = new MutationObserver(syncClasses);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMq = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onMq);
    return () => {
      mo.disconnect();
      mq.removeEventListener('change', onMq);
    };
  }, []);

  const hiddenOnRoute = !activeConfig.showOnPublic && isPublicRoute(location.pathname);
  const activeEffects = useMemo(
    () => (hiddenOnRoute ? [] : getActiveEffects(activeConfig)),
    [hiddenOnRoute, activeConfig]
  );

  const hasSnow = activeEffects.includes('snow');
  const hasAutumn = activeEffects.includes('autumn');
  const hasSpring = activeEffects.includes('spring');
  const hasSummer = activeEffects.includes('summer');
  const hasNewYear = activeEffects.includes('newyear');

  // Avoid double-rendering snow when both 'snow' and 'newyear.snow' are active
  const needSnow = hasSnow || (hasNewYear && activeConfig.newYear.snow && !hasSnow);
  const snowIsSoftOnly = !hasSnow;
  const needAutumn = hasAutumn;
  const needSpring = hasSpring;
  const needSummerMotes = hasSummer && activeConfig.sunMotes;
  const hasCanvasLayer = needSnow || needAutumn || needSpring || needSummerMotes;

  // ── Single shared 2D Canvas Engine — renders any combination of effects simultaneously ──
  useEffect(() => {
    if (!hasCanvasLayer) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const perfFactor = lowFx ? 0.55 : reducedMotion ? 0.35 : 1;
    const intFactor = intensityScale(activeConfig.intensity);
    const activeSystemsCount =
      (needSnow ? 1 : 0) + (needAutumn ? 1 : 0) + (needSpring ? 1 : 0) + (needSummerMotes ? 1 : 0);
    const multiScale = activeSystemsCount > 1 ? 1 / Math.sqrt(activeSystemsCount) : 1;
    const eff = perfFactor * intFactor * multiScale;
    const speedFactor = reducedMotion ? 0.25 : lowFx ? 0.85 : 1;

    const snowList: SnowParticle[] = [];
    const autumnList: LeafParticle[] = [];
    const springList: LeafParticle[] = [];
    const moteList: SunMote[] = [];

    if (needSnow) {
      const baseCount = snowIsSoftOnly ? 32 : 52;
      const count = Math.max(8, Math.round(baseCount * eff));
      for (let i = 0; i < count; i++) {
        const r = 1.2 + Math.random() * 3.4;
        snowList.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r,
          speedY: (0.45 + Math.random() * 1.15) * (r * 0.28 + 0.65),
          swayAmp: 10 + Math.random() * 24,
          swayFreq: 0.0008 + Math.random() * 0.0014,
          phase: Math.random() * Math.PI * 2,
          alpha: (snowIsSoftOnly ? 0.25 : 0.35) + Math.random() * 0.55,
          crystal: r >= 2.8 && Math.random() < 0.35,
          soft: snowIsSoftOnly,
        });
      }
    }

    if (needAutumn) {
      const count = Math.max(5, Math.round(28 * eff));
      for (let i = 0; i < count; i++) {
        const p = AUTUMN_PALETTE[Math.floor(Math.random() * AUTUMN_PALETTE.length)];
        autumnList.push({
          x: Math.random() * width,
          y: Math.random() * height,
          size: 8.5 + Math.random() * 10,
          speedY: 0.72 + Math.random() * 1.25,
          swayAmp: 22 + Math.random() * 34,
          swayFreq: 0.0013 + Math.random() * 0.0017,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 0.032,
          flipPhase: Math.random() * Math.PI * 2,
          flipSpeed: 0.0014 + Math.random() * 0.002,
          color: p.fill,
          veinColor: p.vein,
          alpha: 0.68 + Math.random() * 0.28,
          isAutumn: true,
        });
      }
    }

    if (needSpring) {
      const count = Math.max(5, Math.round(26 * eff));
      for (let i = 0; i < count; i++) {
        const p = SPRING_PALETTE[Math.floor(Math.random() * SPRING_PALETTE.length)];
        springList.push({
          x: Math.random() * width,
          y: Math.random() * height,
          size: 7.5 + Math.random() * 8.5,
          speedY: 0.5 + Math.random() * 0.9,
          swayAmp: 16 + Math.random() * 32,
          swayFreq: 0.0011 + Math.random() * 0.0018,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 0.022,
          flipPhase: Math.random() * Math.PI * 2,
          flipSpeed: 0.0012 + Math.random() * 0.002,
          color: p.fill,
          veinColor: p.vein,
          alpha: 0.65 + Math.random() * 0.3,
          isPetal: Boolean(p.petal),
          isAutumn: false,
        });
      }
    }

    if (needSummerMotes) {
      const count = Math.max(5, Math.round(22 * eff));
      const fromLeft = activeConfig.sunCorner === 'left';
      for (let i = 0; i < count; i++) {
        moteList.push({
          x: fromLeft ? Math.random() * width * 0.85 : width * (0.15 + Math.random() * 0.85),
          y: Math.random() * height,
          r: 1.4 + Math.random() * 3.6,
          vx: (Math.random() - 0.35) * 0.25,
          vy: -0.18 - Math.random() * 0.38,
          phase: Math.random() * Math.PI * 2,
          shimmerSpeed: 0.0014 + Math.random() * 0.0022,
          baseAlpha: 0.25 + Math.random() * 0.45,
          color: SUMBER_MOTE_COLORS[Math.floor(Math.random() * SUMBER_MOTE_COLORS.length)],
        });
      }
    }

    let rafId = 0;
    let lastTime = performance.now();
    let lastDraw = lastTime;

    const renderLeaves = (list: LeafParticle[], now: number, dt: number) => {
      for (const l of list) {
        l.y += l.speedY * speedFactor * dt;
        l.x += Math.sin(now * l.swayFreq + l.phase) * (l.isAutumn ? 0.85 : 0.65) * dt;
        l.rot += l.rotSpeed * speedFactor * dt;
        l.flipPhase += l.flipSpeed * speedFactor * dt;

        if (l.y > height + 26) {
          l.y = -24;
          l.x = Math.random() * width;
        }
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
        if (!lowFx && !isLight) {
          ctx.shadowBlur = l.isAutumn ? 8 : 6;
          ctx.shadowColor = l.color;
        }
        drawLeafShape(ctx, l.size, l.isPetal);
        ctx.fill();
        ctx.shadowBlur = 0;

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

      ctx.clearRect(0, 0, width, height);

      if (snowList.length > 0) {
        for (const f of snowList) {
          f.y += f.speedY * speedFactor * dt;
          f.x += Math.sin(now * f.swayFreq + f.phase) * 0.35 * dt;
          if (f.y > height + 12) {
            f.y = -10;
            f.x = Math.random() * width;
          }
          if (f.x < -14) f.x = width + 10;
          if (f.x > width + 14) f.x = -10;

          if (isLight) {
            ctx.fillStyle = `rgba(125, 175, 215, ${f.alpha * 0.72})`;
            ctx.strokeStyle = `rgba(100, 155, 200, ${f.alpha * 0.65})`;
          } else {
            ctx.fillStyle = `rgba(240, 248, 255, ${f.alpha * (f.soft ? 0.85 : 1)})`;
            ctx.strokeStyle = `rgba(224, 242, 254, ${f.alpha * 0.9})`;
            if (!lowFx && f.r > 2.4) {
              ctx.shadowBlur = 6;
              ctx.shadowColor = 'rgba(186, 230, 253, 0.45)';
            }
          }

          if (f.crystal) {
            drawSnowflakeCrystal(ctx, f.x, f.y, f.r, now * 0.0003 + f.phase);
          } else {
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            ctx.fill();
          }
          if (!lowFx && !isLight) ctx.shadowBlur = 0;
        }
      }

      if (autumnList.length > 0) renderLeaves(autumnList, now, dt);
      if (springList.length > 0) renderLeaves(springList, now, dt);

      if (moteList.length > 0) {
        for (const m of moteList) {
          m.x += m.vx * speedFactor * dt + Math.sin(now * 0.0008 + m.phase) * 0.18 * dt;
          m.y += m.vy * speedFactor * dt;
          if (m.y < -14) {
            m.y = height + 10;
            m.x = Math.random() * width;
          }
          if (m.x < -14) m.x = width + 10;
          if (m.x > width + 14) m.x = -10;

          const shimmer = 0.55 + 0.45 * Math.sin(now * m.shimmerSpeed + m.phase);
          const a = m.baseAlpha * shimmer * (isLight ? 0.78 : 1);
          ctx.save();
          ctx.globalAlpha = a;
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
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    hasCanvasLayer,
    needSnow,
    snowIsSoftOnly,
    needAutumn,
    needSpring,
    needSummerMotes,
    activeConfig.intensity,
    activeConfig.sunCorner,
    isLight,
    lowFx,
    reducedMotion,
  ]);

  // Deterministic floating glowing items for New Year decor
  const nyFloaters = useMemo<NyFloater[]>(() => {
    const ny = activeConfig.newYear;
    const scale = intensityScale(activeConfig.intensity);
    const giftCount = ny.gifts ? Math.max(2, Math.round(4 * scale)) : 0;
    const bellCount = ny.bells ? Math.max(2, Math.round(3 * scale)) : 0;
    const starCount = ny.stars ? Math.max(2, Math.round(3 * scale)) : 0;

    const list: NyFloater[] = [];
    let id = 1;
    const addGroup = (src: string, count: number, minSz: number, maxSz: number, ice: boolean, phaseOffset: number) => {
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / Math.max(1, count);
        const xFrac = ((i * 0.29 + phaseOffset * 0.17) % 0.86) + 0.05;
        const yFrac = ((t * 0.74 + phaseOffset * 0.11) % 0.76) + 0.12;
        list.push({
          id: id++,
          src,
          xFrac,
          yFrac,
          size: Math.round(minSz + ((i * 19 + phaseOffset * 7) % 100) / 100 * (maxSz - minSz)),
          ampX: 24 + ((i * 13 + phaseOffset * 5) % 32),
          ampY: 18 + ((i * 17 + phaseOffset * 3) % 28),
          dur: 11 + ((i * 3 + phaseOffset * 2) % 8),
          rot: (i % 2 === 0 ? 1 : -1) * (5 + (i * 2) % 5),
          delay: -(i * 1.7 + phaseOffset * 1.1),
          ice,
        });
      }
    };
    addGroup('/glow-gift.png', giftCount, 30, 46, false, 1);
    addGroup('/glow-bell.png', bellCount, 26, 40, false, 2);
    addGroup('/glow-snow.png', starCount, 24, 38, true, 3);
    return list;
  }, [activeConfig.newYear, activeConfig.intensity]);

  if (activeEffects.length === 0) return null;

  return (
    <div
      className={`site-effects-layer ${isLight ? 'is-light' : 'is-dark'} ${lowFx ? 'is-low-fx' : ''}`}
      aria-hidden="true"
    >
      {/* 1. Summer sunbeams (pure CSS warm rays + ambient corner glow) */}
      {hasSummer && (
        <div
          className={`site-sun-wrap corner-${activeConfig.sunCorner} intensity-${activeConfig.intensity} ${reducedMotion ? 'is-reduced' : ''}`}
        >
          <div className="site-sun-aura" />
          <div className="site-sun-beams">
            <span className="site-sun-beam beam-1" />
            <span className="site-sun-beam beam-2" />
            <span className="site-sun-beam beam-3" />
            <span className="site-sun-beam beam-4" />
          </div>
        </div>
      )}

      {/* 2. Shared 2D Canvas layer (any combination of snow / autumn / spring / summer motes) */}
      {hasCanvasLayer && (
        <canvas ref={canvasRef} className="site-effects-canvas" />
      )}

      {/* 3. New Year glowing decor (using uploaded /glow-*.png assets) */}
      {hasNewYear && (
        <div className="site-ny-decor">
          {activeConfig.newYear.balls && (
            <div className="site-ny-garland">
              {[10, 29, 50, 71, 90].map((leftPct, i) => (
                <img
                  key={leftPct}
                  src="/glow-ball.png"
                  alt=""
                  draggable={false}
                  className="site-ny-ball site-ny-ice"
                  style={{
                    left: `${leftPct}%`,
                    width: `${42 + (i % 3) * 9}px`,
                    animationDelay: `${-(i * 1.15 + 0.4)}s`,
                  }}
                />
              ))}
            </div>
          )}

          {nyFloaters.map((item) => (
            <img
              key={item.id}
              src={item.src}
              alt=""
              draggable={false}
              className={`site-ny-floater ${item.ice ? 'site-ny-ice' : ''}`}
              style={
                {
                  left: `${Math.round(item.xFrac * 100)}%`,
                  top: `${Math.round(item.yFrac * 100)}%`,
                  width: `${item.size}px`,
                  animationDelay: `${item.delay}s`,
                  animationDuration: `${item.dur}s`,
                  '--ny-rot': `${item.rot}deg`,
                  '--ny-rot-neg': `${-item.rot}deg`,
                  '--ny-amp-x': `${item.ampX}px`,
                  '--ny-amp-y': `${item.ampY}px`,
                } as React.CSSProperties
              }
            />
          ))}

          {activeConfig.newYear.tree && (
            <div className="site-ny-tree-wrap">
              <img
                src="/glow-tree.png"
                alt=""
                draggable={false}
                className="site-ny-tree"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
