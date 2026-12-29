import { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Calendar, QrCode, Wifi, CalendarClock, Sparkles, Shuffle,
  BookOpen, CheckSquare, Users, CloudSun, Package, PartyPopper,
  Rocket, FolderOpen, BarChart3, LucideIcon,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import MyDay from '../components/dashboard/MyDay';
import SystemUpdatesWindow from '../components/dashboard/SystemUpdatesWindow';
import { preloadRoute } from '../utils/routePreload';

let hasSeenDashboardIntro = false;

// Inject badge CSS once
const glitchCSS = `
@keyframes badge-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}
.badge-float { animation: badge-float 5s ease-in-out infinite; }
@keyframes badge-in {
  from { opacity: 0; transform: translateY(10px) scale(0.92); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
.badge-enter { animation: badge-in 0.55s cubic-bezier(0.23, 1, 0.32, 1) forwards; }
`;
if (typeof document !== 'undefined' && !document.getElementById('glitch-styles')) {
  const style = document.createElement('style');
  style.id = 'glitch-styles';
  style.textContent = glitchCSS;
  document.head.appendChild(style);
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

const ALL_BADGES: { label: string; icon: LucideIcon }[] = [
  { label: 'Контент-план', icon: Calendar },
  { label: 'QR генератор', icon: QrCode },
  { label: 'IP Ping', icon: Wifi },
  { label: 'Планирование', icon: CalendarClock },
  { label: 'ИИ генерация', icon: Sparkles },
  { label: 'Рандомайзер', icon: Shuffle },
  { label: 'База знаний', icon: BookOpen },
  { label: 'Задачи', icon: CheckSquare },
  { label: 'Партнёры', icon: Users },
  { label: 'Погода', icon: CloudSun },
  { label: 'Оборудование', icon: Package },
  { label: 'Мероприятия', icon: PartyPopper },
  { label: 'Проекты', icon: Rocket },
  { label: 'Материалы', icon: FolderOpen },
  { label: 'Аналитика', icon: BarChart3 },
];

const POSITIONS = [
  { x: '5%', y: '22%' }, { x: '70%', y: '14%' }, { x: '78%', y: '50%' },
  { x: '3%', y: '55%' }, { x: '65%', y: '72%' }, { x: '10%', y: '38%' },
  { x: '75%', y: '32%' }, { x: '8%', y: '75%' }, { x: '60%', y: '85%' },
  { x: '85%', y: '65%' }, { x: '12%', y: '15%' }, { x: '52%', y: '8%' },
];

function randomFrom(arr: typeof ALL_BADGES, exclude: string): typeof ALL_BADGES[0] {
  const filtered = arr.filter(a => a.label !== exclude);
  return filtered[Math.floor(Math.random() * filtered.length)];
}

function FloatingBadges() {
  const [visible, setVisible] = useState<{ id: number; label: string; icon: LucideIcon; pos: typeof POSITIONS[0] }[]>([]);
  const nextId = useRef(0);

  const addBadge = useCallback(() => {
    const id = nextId.current++;
    const currentLabels = visible.map(v => v.label);
    const badge = randomFrom(ALL_BADGES, currentLabels[currentLabels.length - 1] || '');
    const pos = POSITIONS[id % POSITIONS.length];
    setVisible(prev => [...prev.slice(-4), { id, label: badge.label, icon: badge.icon, pos }]);
  }, [visible]);

  useEffect(() => {
    const init = setTimeout(() => {
      for (let i = 0; i < 3; i++) {
        setTimeout(() => addBadge(), i * 400);
      }
    }, 2000);

    // не гоняем React каждые 3.5с на слабых машинах
    const lowFx = typeof document !== 'undefined' && document.documentElement.classList.contains('low-fx');
    const interval = lowFx ? 0 : setInterval(() => {
      if (Math.random() > 0.4) addBadge();
      if (visible.length > 3) setVisible(prev => prev.slice(1));
    }, 3500);

    return () => { clearTimeout(init); clearInterval(interval); };
  }, [addBadge, visible.length]);

  return (
    <AnimatePresence>
      {visible.map((badge) => (
        <motion.div
          key={badge.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute z-10 pointer-events-none"
          style={{ left: badge.pos.x, top: badge.pos.y }}
        >
          <div className="badge-float">
            <div className="badge-enter">
              <div
                className="flex items-center gap-2 px-3 py-1.5 lg:px-4 lg:py-2 rounded whitespace-nowrap"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--color-primary) 5%, transparent)',
                  color: 'var(--color-primary)',
                  border: '1px solid color-mix(in srgb, var(--color-primary) 15%, transparent)',
                  borderBottom: '2px solid color-mix(in srgb, var(--color-primary) 30%, transparent)',
                  boxShadow: '0 0 12px var(--color-glow)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '10px',
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  textShadow: '0 0 6px var(--color-glow)',
                }}
              >
                <badge.icon className="w-3 h-3" />
                {badge.label}
              </div>
            </div>
          </div>
        </motion.div>
      ))}
    </AnimatePresence>
  );
}

const CONSOLE_LINES = [
  '> initializing neural link... done',
  '> connecting to nexus core... ok',
  '> loading modules [22/22] ████████ 100%',
  '> system status: OPERATIONAL',
  '> root@nexus:~$ _',
];

function TypingLine() {
  const [lineIdx, setLineIdx] = useState(0);
  const [charIdx, setCharIdx] = useState(0);
  const [show, setShow] = useState(true);

  useEffect(() => {
    const line = CONSOLE_LINES[lineIdx];
    if (charIdx < line.length) {
      const timer = setTimeout(() => setCharIdx(c => c + 1), 30 + Math.random() * 40);
      return () => clearTimeout(timer);
    }

    // Line complete — pause then next or fade out
    const pause = setTimeout(() => {
      if (lineIdx < CONSOLE_LINES.length - 1) {
        setLineIdx(i => i + 1);
        setCharIdx(0);
      } else {
        // Last line — blink cursor a few times then fade
        setTimeout(() => setShow(false), 2000);
      }
    }, lineIdx === CONSOLE_LINES.length - 1 ? 0 : 600);

    return () => clearTimeout(pause);
  }, [charIdx, lineIdx]);

  if (!show) return null;

  const line = CONSOLE_LINES[lineIdx];
  const isLastLine = lineIdx === CONSOLE_LINES.length - 1;
  const cursorVisible = charIdx >= line.length && isLastLine;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: show ? 1 : 0 }}
      transition={{ duration: 0.5 }}
      className="font-mono text-[10px] sm:text-xs h-4"
      style={{ color: 'color-mix(in srgb, var(--color-primary) 50%, transparent)' }}
    >
      {line.substring(0, charIdx)}
      {cursorVisible && (
        <motion.span
          animate={{ opacity: [1, 0, 1] }}
          transition={{ duration: 0.8, repeat: Infinity }}
          style={{ color: 'var(--color-primary)' }}
        >
          _
        </motion.span>
      )}
    </motion.div>
  );
}

/** Unified hero backdrop — pure CSS nebula core with floating glass globes. No WebGL, no three.js. */
function HeroScene({ isLight }: { isLight: boolean }) {
  const globes: Array<{
    key: string;
    size: string;
    pos: React.CSSProperties;
    c: string;
    a: number;
    d: number;
  }> = [
    {
      key: 'tl',
      size: 'clamp(108px, 15vw, 200px)',
      pos: { left: '4%', top: '12%' },
      c: 'var(--color-primary)',
      a: isLight ? 16 : 20,
      d: 0,
    },
    {
      key: 'tr',
      size: 'clamp(92px, 12vw, 172px)',
      pos: { right: '4.5%', top: '15%' },
      c: 'var(--color-accent)',
      a: isLight ? 14 : 18,
      d: 1.3,
    },
    {
      key: 'bl',
      size: 'clamp(84px, 11vw, 156px)',
      pos: { left: '5.5%', bottom: '8%' },
      c: 'var(--color-accent)',
      a: isLight ? 14 : 17,
      d: 2.1,
    },
    {
      key: 'br',
      size: 'clamp(124px, 17vw, 236px)',
      pos: { right: '3.5%', bottom: '6%' },
      c: 'var(--color-primary)',
      a: isLight ? 15 : 18,
      d: 0.7,
    },
  ];

  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* deep gradient base */}
      <div
        className="absolute inset-0"
        style={{
          background: isLight
            ? 'radial-gradient(ellipse at 24% 20%, color-mix(in srgb, var(--color-primary) 12%, transparent) 0%, transparent 55%), radial-gradient(ellipse at 78% 76%, color-mix(in srgb, var(--color-accent) 10%, transparent) 0%, transparent 52%), linear-gradient(180deg, #f8fafb 0%, var(--color-bg) 100%)'
            : 'radial-gradient(ellipse at 22% 18%, color-mix(in srgb, var(--color-primary) 16%, transparent) 0%, transparent 54%), radial-gradient(ellipse at 78% 76%, color-mix(in srgb, var(--color-accent) 14%, transparent) 0%, transparent 50%), linear-gradient(180deg, color-mix(in srgb, var(--color-bg) 92%, var(--color-primary)) 0%, var(--color-bg) 100%)',
        }}
      />
      {/* perspective grid */}
      <div
        className="absolute inset-0 opacity-50"
        style={{
          backgroundImage:
            'linear-gradient(color-mix(in srgb, var(--color-primary) 7%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--color-primary) 7%, transparent) 1px, transparent 1px)',
          backgroundSize: '52px 52px',
          maskImage: 'radial-gradient(ellipse at 50% 46%, black 15%, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 50% 46%, black 15%, transparent 80%)',
        }}
      />
      {/* starfield (two tiled layers) */}
      <div
        className="absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            'radial-gradient(0.8px 0.8px at 24px 18px, color-mix(in srgb, var(--color-text-primary) 70%, transparent), transparent 100%)',
          backgroundSize: '56px 48px',
        }}
      />
      <div
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            'radial-gradient(1.1px 1.1px at 30px 24px, color-mix(in srgb, var(--color-primary) 65%, transparent), transparent 100%)',
          backgroundSize: '104px 88px',
        }}
      />
      {/* energy core behind the overlaid glass updates window */}
      <div
        className="absolute left-1/2 top-[54%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          width: 'min(54vw, 460px)',
          height: 'min(54vw, 460px)',
          background:
            'radial-gradient(circle at 40% 34%, color-mix(in srgb, var(--color-primary) 32%, transparent), color-mix(in srgb, var(--color-primary) 10%, transparent) 54%, transparent 72%)',
          boxShadow: '0 0 130px color-mix(in srgb, var(--color-primary) 28%, transparent)',
        }}
      />
      {/* orbital rings */}
      {[1.45, 1.75, 2.1].map((scale, i) => (
        <motion.div
          key={scale}
          className="absolute left-1/2 top-[54%] rounded-full"
          style={{
            width: 'min(54vw, 460px)',
            height: 'min(54vw, 460px)',
            marginLeft: 'calc(min(54vw, 460px) / -2)',
            marginTop: 'calc(min(54vw, 460px) / -2)',
            transform: `scale(${scale}) rotateX(72deg)`,
            border: `1px solid color-mix(in srgb, var(--color-primary) ${18 - i * 4}%, transparent)`,
            boxShadow: `0 0 24px color-mix(in srgb, var(--color-primary) ${12 - i * 3}%, transparent)`,
          }}
          animate={{ rotate: [0, 360] }}
          transition={{ duration: 26 + i * 14, repeat: Infinity, ease: 'linear' }}
        />
      ))}
      {/* floating glass globes (orbs) — luminous, framing and shining through the overlaid updates window */}
      {globes.map((o) => (
        <motion.div
          key={o.key}
          className="absolute rounded-full overflow-hidden"
          style={{
            width: o.size,
            height: o.size,
            ...o.pos,
            background: isLight
              ? `radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.96), color-mix(in srgb, ${o.c} ${o.a}%, rgba(255, 255, 255, 0.72)) 62%, color-mix(in srgb, ${o.c} ${o.a * 2}%, transparent) 100%)`
              : `radial-gradient(circle at 32% 26%, color-mix(in srgb, var(--color-card) 78%, rgba(255,255,255,0.18)), color-mix(in srgb, ${o.c} ${o.a}%, transparent) 58%, color-mix(in srgb, ${o.c} ${o.a * 0.7}%, transparent) 100%)`,
            border: `1px solid color-mix(in srgb, ${o.c} ${isLight ? '28%' : '26%'}, transparent)`,
            boxShadow: isLight
              ? `inset 0 2px 18px rgba(255,255,255,0.9), inset 0 -10px 24px color-mix(in srgb, ${o.c} 18%, transparent), 0 16px 40px -12px color-mix(in srgb, ${o.c} 22%, transparent)`
              : `inset 0 2px 22px rgba(255,255,255,0.16), inset 0 -14px 32px color-mix(in srgb, ${o.c} 22%, transparent), 0 0 42px -8px color-mix(in srgb, ${o.c} 28%, transparent)`,
          }}
          animate={{ y: [0, -14, 0], opacity: [0.78, 1, 0.78] }}
          transition={{ duration: 8 + o.d, repeat: Infinity, ease: 'easeInOut' }}
        >
          {/* specular glass highlight */}
          <div
            className="absolute rounded-full pointer-events-none"
            style={{
              top: '12%',
              left: '16%',
              width: '42%',
              height: '26%',
              background: 'radial-gradient(ellipse at center, rgba(255,255,255,0.38), transparent 72%)',
              transform: 'rotate(-24deg)',
            }}
          />
        </motion.div>
      ))}
      {/* light rays */}
      <div
        className="absolute left-1/2 top-[52%] -translate-x-1/2 -translate-y-1/2"
        style={{
          width: 'min(120vw, 1100px)',
          height: 'min(120vw, 1100px)',
          background:
            'conic-gradient(from 200deg at 50% 50%, transparent 0deg, color-mix(in srgb, var(--color-primary) 8%, transparent) 28deg, transparent 62deg, transparent 178deg, color-mix(in srgb, var(--color-accent) 7%, transparent) 210deg, transparent 250deg)',
          maskImage: 'radial-gradient(circle at 50% 50%, transparent 28%, black 55%, transparent 78%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 50%, transparent 28%, black 55%, transparent 78%)',
        }}
      />
      {/* horizon glow */}
      <div
        className="absolute inset-x-0 bottom-0 h-1/2"
        style={{
          background: 'linear-gradient(180deg, transparent, color-mix(in srgb, var(--color-primary) 8%, transparent))',
        }}
      />
    </div>
  );
}

const ALL_ROLES = ['super_admin', 'руководитель', 'информационный', 'туризм', 'редактор', 'smm', 'документовед', 'мол'];
const INVENTORY_ROLES = ['super_admin', 'руководитель', 'туризм', 'мол'];

/** Quick-launch routes — same paths as Sidebar. */
const LAUNCH: { label: string; to: string; icon: LucideIcon; roles: string[] }[] = [
  { label: 'Контент-план', to: '/content', icon: Calendar, roles: ALL_ROLES },
  { label: 'Задачи', to: '/kanban', icon: CheckSquare, roles: ALL_ROLES },
  { label: 'QR генератор', to: '/qr', icon: QrCode, roles: ALL_ROLES },
  { label: 'Мероприятия', to: '/events', icon: PartyPopper, roles: ALL_ROLES },
  { label: 'Проекты', to: '/projects', icon: Rocket, roles: ALL_ROLES },
  { label: 'Погода', to: '/weather', icon: CloudSun, roles: ALL_ROLES },
  { label: 'Аналитика', to: '/analytics', icon: BarChart3, roles: ALL_ROLES },
  { label: 'База знаний', to: '/knowledge', icon: BookOpen, roles: ALL_ROLES },
  { label: 'Материалы', to: '/materials', icon: FolderOpen, roles: ALL_ROLES },
  { label: 'Оборудование', to: '/inventory', icon: Package, roles: INVENTORY_ROLES },
  { label: 'IP Ping', to: '/ping', icon: Wifi, roles: ALL_ROLES },
  { label: 'Рандомайзер', to: '/random', icon: Shuffle, roles: ALL_ROLES },
];

function SectionHead({ title, hint }: { title: string; hint?: string }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h2 className="nx-eyebrow">{title}</h2>
        {hint && (
          <span
            className="font-mono text-[9px] tracking-[0.18em] uppercase"
            style={{ color: 'var(--color-text-tertiary)' }}
          >
            {hint}
          </span>
        )}
      </div>
      <div className="nx-divider mt-2" />
    </div>
  );
}

export default function Dashboard() {
  const { themeName } = useTheme();
  const { hasRole } = useAuth();
  const isLight = themeName === 'office-light';
  const reducedMotion = usePrefersReducedMotion();
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 0 : 0;
  const [sessionTime] = useState(() => new Date());
  const visibleLaunch = useMemo(() => LAUNCH.filter((item) => hasRole(item.roles)), [hasRole]);
  // При первом входе в сессию проигрываем полную заставку, при возврате на главную — быстрый мягкий вход
  const [playIntro] = useState(() => {
    if (hasSeenDashboardIntro) return false;
    hasSeenDashboardIntro = true;
    return true;
  });

  const bootLog = useMemo(() => {
    const t = sessionTime.toLocaleTimeString('ru-RU', { hour12: false });
    return [
      `[${t}] ядро — инициализация завершена`,
      `[${t}] графика — постер-сцена активна`,
      `[${t}] потоков — ${cores || 'н/д'} · быстрый доступ — ${visibleLaunch.length}`,
      `[${t}] статус — OPERATIONAL`,
    ];
  }, [cores, sessionTime, visibleLaunch.length]);

  return (
    <div className="mx-auto w-full max-w-[1400px] pb-10">
      {/* ============ HERO BAND (with System Updates Window overlaid on the floating globes) ============ */}
      <section className="nx-bezel min-h-[530px] md:h-[calc(100vh-10.5rem)] md:min-h-[540px]">
        <div
          className="nx-core relative w-full h-full overflow-hidden flex flex-col"
          style={isLight ? { background: 'var(--color-bg)' } : undefined}
        >
          {/* CSS nebula scene with floating glass globes */}
          <motion.div
            initial={{ opacity: playIntro ? 0 : 0.85 }}
            animate={{ opacity: 1 }}
            transition={{ duration: playIntro ? 0.5 : 0.2 }}
            className="absolute inset-0"
          >
            <HeroScene isLight={isLight} />
          </motion.div>

          {/* scan line */}
          {playIntro && !reducedMotion && (
            <motion.div
              initial={{ top: '-2px' }}
              animate={{ top: '100%' }}
              transition={{ duration: 1.5, ease: 'easeOut' }}
              className="absolute left-0 right-0 h-[2px] z-10 pointer-events-none"
              style={{
                background: 'linear-gradient(90deg, transparent, var(--color-primary), transparent)',
                boxShadow: '0 0 20px var(--color-primary), 0 0 40px var(--color-glow)',
              }}
            />
          )}

          {/* Desktop peripheral floating badges (kept out of the centered updates window) */}
          {!reducedMotion && (
            <div className="hidden lg:block">
              <FloatingBadges />
            </div>
          )}

          {/* Foreground layer: NEXUS CRM title + System Updates glass window directly over the globes */}
          <div className="relative z-20 flex-1 flex flex-col items-center justify-between px-3 sm:px-5 md:px-8 pt-4 md:pt-5 pb-4 md:pb-6 min-h-0 pointer-events-none">
            <motion.div
              initial={playIntro ? { opacity: 0, scale: 0.8, filter: 'blur(10px)' } : { opacity: 0.7, scale: 0.99 }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              transition={playIntro ? { duration: 1, delay: 0.25, ease: [0.16, 1, 0.3, 1] } : { duration: 0.22, ease: 'easeOut' }}
              className="text-center flex-shrink-0"
            >
              <div className="nx-eyebrow nx-rise mb-2 md:mb-2.5">SYSTEM · ONLINE</div>
              <div className="relative">
                <motion.h1
                  initial={{ opacity: playIntro ? 0 : 1 }}
                  animate={playIntro ? { opacity: [0, 1, 0, 1, 0, 1] } : { opacity: 1 }}
                  transition={playIntro ? { duration: 0.8, delay: 0.45, times: [0, 0.1, 0.15, 0.2, 0.25, 1] } : { duration: 0.18 }}
                  className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold font-mono tracking-[0.2em] md:tracking-[0.28em] relative"
                  style={{
                    color: 'var(--color-primary)',
                    textShadow: isLight
                      ? 'none'
                      : '0 0 30px var(--color-glow), 0 0 60px var(--color-glow), 0 0 100px var(--color-glow)',
                  }}
                >
                  NEXUS CRM
                  {playIntro && !reducedMotion && !isLight && (
                    <>
                      <motion.span
                        initial={{ opacity: 0 }}
                        animate={{ opacity: [0, 0.7, 0] }}
                        transition={{ duration: 0.3, delay: 0.6 }}
                        className="absolute inset-0"
                        style={{ color: 'var(--color-danger)', clipPath: 'inset(20% 0 60% 0)', transform: 'translate(-3px, 0)' }}
                      >
                        NEXUS CRM
                      </motion.span>
                      <motion.span
                        initial={{ opacity: 0 }}
                        animate={{ opacity: [0, 0.7, 0] }}
                        transition={{ duration: 0.3, delay: 0.65 }}
                        className="absolute inset-0"
                        style={{ color: 'var(--color-info)', clipPath: 'inset(50% 0 20% 0)', transform: 'translate(3px, 0)' }}
                      >
                        NEXUS CRM
                      </motion.span>
                    </>
                  )}
                </motion.h1>
              </div>
              <motion.div
                initial={playIntro ? { width: 0 } : { width: '100%' }}
                animate={{ width: '100%' }}
                transition={playIntro ? { duration: 0.8, delay: 0.75, ease: 'easeOut' } : { duration: 0.2 }}
                className="nx-divider mx-auto mt-1.5 mb-2 md:mt-2.5 md:mb-2.5"
                style={{ maxWidth: '300px' }}
              />
              <TypingLine />
            </motion.div>

            {/* System Updates Window — overlaid directly onto the floating globes */}
            <div className="w-full flex-1 min-h-0 flex flex-col items-center justify-center mt-3 md:mt-4">
              <SystemUpdatesWindow playIntro={playIntro} />
            </div>
          </div>
        </div>
      </section>

      <div className="nx-divider my-6" />

      {/* ============ BENTO GRID ============ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* MyDay HUD — full width (виталы убраны по правке: процессор/визуал/кадры) */}
        <div className="lg:col-span-12">
          <MyDay />
        </div>

        {/* quick-launch chips */}
        <section className="lg:col-span-7 nx-rise nx-rise-4">
          <SectionHead title="БЫСТРЫЙ ЗАПУСК" hint="основные модули" />
          <div className="flex flex-wrap gap-2 mt-3">
            {visibleLaunch.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onMouseEnter={() => preloadRoute(item.to)}
                onFocus={() => preloadRoute(item.to)}
                className="nx-press flex items-center gap-2 rounded-xl px-3.5 py-2.5 [box-shadow:var(--depth-contact),var(--depth-rim-top),var(--depth-rim-bottom)]"
                style={{
                  background: 'color-mix(in srgb, var(--color-primary) 6%, transparent)',
                  border: '1px solid color-mix(in srgb, var(--color-primary) 16%, transparent)',
                }}
              >
                <item.icon className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                <span
                  className="font-mono text-[11px] font-semibold tracking-wide"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  {item.label}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* activity strip */}
        <section className="lg:col-span-5 nx-rise nx-rise-5">
          <SectionHead title="СИСТЕМНАЯ ЛЕНТА" hint="телеметрия" />
          <div className="hud-panel nx-tile p-4 md:p-5 mt-3">
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-mono text-[9px] tracking-[0.18em] uppercase"
                style={{ color: 'var(--color-text-tertiary)' }}
              >
                сессия {sessionTime.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
              </span>
              <span className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.18em] uppercase">
                <span
                  className="w-1.5 h-1.5 rounded-full [box-shadow:0_0_8px_var(--color-glow)]"
                  style={{ background: 'var(--color-primary)' }}
                />
                <span style={{ color: 'var(--color-primary)' }}>online</span>
              </span>
            </div>
            <div className="nx-divider my-3" />
            <ul className="space-y-1.5">
              {bootLog.map((line) => (
                <li
                  key={line}
                  className="font-mono text-[10px] sm:text-[11px] leading-relaxed truncate"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  {line}
                </li>
              ))}
              <li className="font-mono text-[10px] sm:text-[11px]" style={{ color: 'var(--color-primary)' }}>
                &gt; <span className="animate-pulse">_</span>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
