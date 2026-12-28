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
import { mountEffectsCanvas, readThemePrimaryColor } from './siteEffectsCanvas';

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

const CANVAS_EFFECTS = new Set([
  'snow',
  'autumn',
  'spring',
  'summer',
  'rain',
  'sakura',
  'fireflies',
  'indian_summer',
  'blizzard',
  'confetti',
  'fireworks',
  'victory_day',
  'norilsk_day',
  'halloween',
  'matrix',
  'cursor_trail',
  'click_burst',
]);

function intensityScale(intensity: SiteEffectsConfig['intensity']): number {
  if (intensity === 'low') return 0.6;
  if (intensity === 'high') return 1.45;
  return 1;
}

// Deterministic distant star coordinates for Polar Night
const POLAR_STARS = Array.from({ length: 28 }, (_, i) => ({
  left: ((i * 37 + 11) % 96) + 2,
  top: ((i * 19 + 7) % 38) + 1,
  size: 1.4 + ((i * 7) % 5) * 0.55,
  delay: -((i * 0.7) % 4.5),
  dur: 2.6 + ((i * 3) % 5) * 0.7,
}));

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
  const [primaryColor, setPrimaryColor] = useState<string>(() =>
    readThemePrimaryColor(
      typeof document !== 'undefined' && document.documentElement.classList.contains('theme-light')
    )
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

  // Observe theme (office-light / color CSS vars) & LITE mode (low-fx) on <html>
  useEffect(() => {
    const syncClasses = () => {
      const light = document.documentElement.classList.contains('theme-light');
      setIsLight(light);
      setLowFx(document.documentElement.classList.contains('low-fx'));
      setPrimaryColor(readThemePrimaryColor(light));
    };
    syncClasses();
    const mo = new MutationObserver(syncClasses);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMq = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onMq);
    return () => {
      mo.disconnect();
      mq.removeEventListener('change', onMq);
    };
  }, []);

  const isEmbeddedReg =
    location.pathname.startsWith('/reg/') ||
    location.pathname.startsWith('/embed/reg/') ||
    (typeof window !== 'undefined' && (() => {
      try { return window.self !== window.top; } catch { return true; }
    })());
  const hiddenOnRoute = isEmbeddedReg || (!activeConfig.showOnPublic && isPublicRoute(location.pathname));
  const activeEffects = useMemo(
    () => (hiddenOnRoute ? [] : getActiveEffects(activeConfig)),
    [hiddenOnRoute, activeConfig]
  );

  const has = useMemo(() => new Set(activeEffects), [activeEffects]);

  const hasSummer = has.has('summer');
  const hasNewYear = has.has('newyear');
  const hasStorm = has.has('storm');
  const hasFog = has.has('fog');
  const hasFrost = has.has('frost');
  const hasAurora = has.has('aurora');
  const hasPolarNight = has.has('polar_night');
  const hasNorilskDay = has.has('norilsk_day');
  const hasCyberScan = has.has('cyber_scan');
  const hasGlitchPulse = has.has('glitch_pulse');

  // Determine if 2D canvas is needed for any active effect
  const canvasNeeded = useMemo(() => {
    if (activeEffects.some((id) => CANVAS_EFFECTS.has(id))) return true;
    if (hasNewYear && activeConfig.newYear.snow && !has.has('snow')) return true;
    return false;
  }, [activeEffects, hasNewYear, activeConfig.newYear.snow, has]);

  // ── Mount shared 2D Canvas Engine ──
  useEffect(() => {
    if (!canvasNeeded) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    return mountEffectsCanvas(canvas, {
      effects: activeEffects,
      config: activeConfig,
      isLight,
      lowFx,
      reducedMotion,
      primaryColor,
    });
  }, [canvasNeeded, activeEffects, activeConfig, isLight, lowFx, reducedMotion, primaryColor]);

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
      {/* Atmospheric under-layers */}
      {hasPolarNight && (
        <div className={`site-polar-night intensity-${activeConfig.intensity}`}>
          {POLAR_STARS.map((s, i) => (
            <span
              key={i}
              className="site-polar-star"
              style={{
                left: `${s.left}%`,
                top: `${s.top}%`,
                width: `${s.size}px`,
                height: `${s.size}px`,
                animationDelay: `${s.delay}s`,
                animationDuration: `${s.dur}s`,
              }}
            />
          ))}
        </div>
      )}

      {hasAurora && (
        <div className={`site-aurora-wrap intensity-${activeConfig.intensity} ${reducedMotion ? 'is-reduced' : ''}`}>
          <span className="site-aurora-band band-1" />
          <span className="site-aurora-band band-2" />
          <span className="site-aurora-band band-3" />
        </div>
      )}

      {hasFog && (
        <div className={`site-fog-wrap intensity-${activeConfig.intensity} ${reducedMotion ? 'is-reduced' : ''}`}>
          <span className="site-fog-cloud fog-1" />
          <span className="site-fog-cloud fog-2" />
          <span className="site-fog-cloud fog-3" />
        </div>
      )}

      {hasStorm && !reducedMotion && (
        <div className={`site-storm-flash intensity-${activeConfig.intensity}`} />
      )}

      {hasNorilskDay && (
        <div className={`site-norilsk-glow intensity-${activeConfig.intensity}`} />
      )}

      {/* Summer sunbeams */}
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

      {/* Shared 2D Canvas layer (all particle & interactive effects) */}
      {canvasNeeded && (
        <canvas ref={canvasRef} className="site-effects-canvas" />
      )}

      {/* Frost / icy corners */}
      {hasFrost && (
        <div className={`site-frost-frame intensity-${activeConfig.intensity}`} />
      )}

      {/* New Year glowing decor */}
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

      {/* NEXUS HUD overlays */}
      {hasCyberScan && (
        <div className={`site-cyber-scan intensity-${activeConfig.intensity} ${reducedMotion ? 'is-reduced' : ''}`}>
          <div className="site-scan-line" />
          <div className="site-scan-vignette" />
        </div>
      )}

      {hasGlitchPulse && (
        <div className={`site-glitch-pulse intensity-${activeConfig.intensity} ${reducedMotion ? 'is-reduced' : ''}`} />
      )}
    </div>
  );
}
