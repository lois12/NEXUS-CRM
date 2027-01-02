import { useState, FormEvent, useCallback, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Lock, User, Eye, EyeOff, ArrowRight, Smartphone } from 'lucide-react';
import { NexusLogo } from '../components/ui/NexusLogo';
import { GlitchTransition } from '../components/ui/GlitchTransition';
import QRLogin from '../components/auth/QRLogin';
import { setLoginTransitioning } from '../utils/loginTransition';
import '../components/auth/capsuleLogin.css';

type CapsulePhase = 'idle' | 'expanding' | 'open' | 'closing' | 'sucking' | 'auth';

interface GenieGeometry {
  d: string;
  xTL: number;
  xTR: number;
  xBL: number;
  xBR: number;
  topY: number;
  botY: number;
  cL: number;
  cR: number;
}

const AUTO_LOGIN_DELAY_MS = 480;
const AUTH_SPINNER_MS = 1500;
const AUTH_CHECK_AT_MS = 1280;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -9 * t));

/** Smooth vector Bézier Genie silhouette in normalized [0..1] coordinates (pure DOM, zero canvas artifacts) */
function buildSvgGenieD(p: number, isExpand: boolean): GenieGeometry {
  const t = clamp(p, 0, 1);
  const bell = Math.sin(Math.PI * t);
  const capMid = 0.5;
  const capHalfH = 0.068;
  const topY = lerp(capMid - capHalfH, 0, easeOutCubic(t));
  const botY = lerp(capMid + capHalfH, 1, easeOutCubic(t));

  const flareTop = isExpand ? clamp(t + 0.22 * bell, 0, 1) : clamp(t - 0.16 * bell * t, 0, 1);
  const flareBot = isExpand ? clamp(t - 0.16 * bell * t, 0, 1) : clamp(t + 0.22 * bell, 0, 1);

  const capHalfW = 0.33;
  const halfWTop = lerp(capHalfW, 0.5, easeOutCubic(flareTop));
  const halfWBot = lerp(capHalfW, 0.5, easeOutCubic(flareBot));
  const waistHalfW = lerp(capHalfW, 0.5, t) * (1 - 0.34 * bell);

  const xTL = 0.5 - halfWTop;
  const xTR = 0.5 + halfWTop;
  const xBL = 0.5 - halfWBot;
  const xBR = 0.5 + halfWBot;

  const sway = (isExpand ? 1 : -1) * 0.065 * bell;
  const cL = 0.5 - waistHalfW + sway;
  const cR = 0.5 + waistHalfW + sway;

  const rx = lerp(0.28, 0.048, easeOutCubic(t));
  const ry = lerp(0.28, 0.046, easeOutCubic(t));

  const d = [
    `M ${(xTL + rx).toFixed(4)} ${topY.toFixed(4)}`,
    `L ${(xTR - rx).toFixed(4)} ${topY.toFixed(4)}`,
    `Q ${xTR.toFixed(4)} ${topY.toFixed(4)} ${xTR.toFixed(4)} ${(topY + ry).toFixed(4)}`,
    `C ${cR.toFixed(4)} ${lerp(topY, botY, 0.3).toFixed(4)} ${cR.toFixed(4)} ${lerp(topY, botY, 0.7).toFixed(4)} ${xBR.toFixed(4)} ${(botY - ry).toFixed(4)}`,
    `Q ${xBR.toFixed(4)} ${botY.toFixed(4)} ${(xBR - rx).toFixed(4)} ${botY.toFixed(4)}`,
    `L ${(xBL + rx).toFixed(4)} ${botY.toFixed(4)}`,
    `Q ${xBL.toFixed(4)} ${botY.toFixed(4)} ${xBL.toFixed(4)} ${(botY - ry).toFixed(4)}`,
    `C ${cL.toFixed(4)} ${lerp(topY, botY, 0.7).toFixed(4)} ${cL.toFixed(4)} ${lerp(topY, botY, 0.3).toFixed(4)} ${xTL.toFixed(4)} ${(topY + ry).toFixed(4)}`,
    `Q ${xTL.toFixed(4)} ${topY.toFixed(4)} ${(xTL + rx).toFixed(4)} ${topY.toFixed(4)}`,
    'Z',
  ].join(' ');

  return { d, xTL, xTR, xBL, xBR, topY, botY, cL, cR };
}

function sanitizeReturnTo(raw: string | null): string {
  if (raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\')) {
    return raw;
  }
  return '/';
}

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [glitchActive, setGlitchActive] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [phase, setPhase] = useState<CapsulePhase>('idle');
  const [bloomIn, setBloomIn] = useState(false);
  const [authVerified, setAuthVerified] = useState(false);
  const [authRunning, setAuthRunning] = useState(false);
  const [shakePass, setShakePass] = useState(false);
  const [snapPop, setSnapPop] = useState(false);
  const [autoPending, setAutoPending] = useState(false);
  const [autoDuration, setAutoDuration] = useState(AUTO_LOGIN_DELAY_MS);

  const { login, loginWithToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const safeReturnTo = sanitizeReturnTo(searchParams.get('returnTo'));

  const shellRef = useRef<HTMLDivElement>(null);
  const auraWrapRef = useRef<HTMLDivElement>(null);
  const clipPathRef = useRef<SVGPathElement>(null);
  const outlineSvgRef = useRef<SVGSVGElement>(null);
  const outlinePathRef = useRef<SVGPathElement>(null);
  const hairlineRef = useRef<HTMLDivElement>(null);
  const authBarRef = useRef<HTMLDivElement>(null);
  const usernameInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);
  const lastErrorRef = useRef<boolean>(false);
  const navigatedRef = useRef<boolean>(false);

  // Read revoked-session notice once on mount
  useEffect(() => {
    try {
      const reason = sessionStorage.getItem('nexus_logout_reason');
      if (reason) {
        setNotice(reason);
        sessionStorage.removeItem('nexus_logout_reason');
      }
    } catch {
      /* ignore */
    }
    return () => {
      abortRef.current = true;
      if (autoTimerRef.current) clearTimeout(autoTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      setLoginTransitioning(false);
    };
  }, []);

  const clearAutoTimer = useCallback(() => {
    if (autoTimerRef.current) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    setAutoPending(false);
    if (hairlineRef.current) {
      hairlineRef.current.style.transition = 'none';
      hairlineRef.current.style.opacity = '0';
      hairlineRef.current.style.transform = 'scaleX(0)';
    }
  }, []);

  const handleGlitchComplete = useCallback(() => {
    if (navigatedRef.current) return;
    navigatedRef.current = true;
    setLoginTransitioning(false);
    navigate(safeReturnTo, { replace: true });
  }, [navigate, safeReturnTo]);

  const runGenieAnimation = useCallback(
    (isExpand: boolean, onMidpoint?: () => void, onComplete?: () => void) => {
      if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        onMidpoint?.();
        onComplete?.();
        return;
      }
      const shell = shellRef.current;
      const clipPathEl = clipPathRef.current;
      const outlineSvg = outlineSvgRef.current;
      const outlinePath = outlinePathRef.current;
      const duration = isExpand ? 520 : 450;
      let start: number | null = null;
      let midFired = false;

      if (shell && clipPathEl && outlineSvg) {
        shell.style.clipPath = 'url(#nxCapGenieClip)';
      }

      const tick = (now: number) => {
        if (abortRef.current) return;
        if (start === null) start = now;
        const raw = clamp((now - start) / duration, 0, 1);
        const eased = isExpand ? easeOutExpo(raw) : easeInOutCubic(raw);
        const bell = Math.sin(Math.PI * raw);

        if (isExpand && !midFired && raw >= 0.42) {
          midFired = true;
          onMidpoint?.();
        }

        if (shell && clipPathEl && outlineSvg && outlinePath) {
          const p = isExpand ? eased : 1 - eased;
          const geo = buildSvgGenieD(p, isExpand);
          clipPathEl.setAttribute('d', geo.d);

          const w = shell.offsetWidth;
          const h = shell.offsetHeight;
          if (w > 0 && h > 0) {
            outlineSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
            const pw = (nx: number) => nx * w;
            const py = (ny: number) => ny * h;
            const rxPx = lerp(30, 24, easeOutCubic(p));
            const ryPx = lerp(22, 24, easeOutCubic(p));
            const f1 = (n: number) => n.toFixed(1);
            const glowD = [
              `M ${f1(pw(geo.xTL) + rxPx)} ${f1(py(geo.topY))}`,
              `L ${f1(pw(geo.xTR) - rxPx)} ${f1(py(geo.topY))}`,
              `Q ${f1(pw(geo.xTR))} ${f1(py(geo.topY))} ${f1(pw(geo.xTR))} ${f1(py(geo.topY) + ryPx)}`,
              `C ${f1(pw(geo.cR))} ${f1(py(lerp(geo.topY, geo.botY, 0.3)))} ${f1(pw(geo.cR))} ${f1(py(lerp(geo.topY, geo.botY, 0.7)))} ${f1(pw(geo.xBR))} ${f1(py(geo.botY) - ryPx)}`,
              `Q ${f1(pw(geo.xBR))} ${f1(py(geo.botY))} ${f1(pw(geo.xBR) - rxPx)} ${f1(py(geo.botY))}`,
              `L ${f1(pw(geo.xBL) + rxPx)} ${f1(py(geo.botY))}`,
              `Q ${f1(pw(geo.xBL))} ${f1(py(geo.botY))} ${f1(pw(geo.xBL))} ${f1(py(geo.botY) - ryPx)}`,
              `C ${f1(pw(geo.cL))} ${f1(py(lerp(geo.topY, geo.botY, 0.7)))} ${f1(pw(geo.cL))} ${f1(py(lerp(geo.topY, geo.botY, 0.3)))} ${f1(pw(geo.xTL))} ${f1(py(geo.topY) + ryPx)}`,
              `Q ${f1(pw(geo.xTL))} ${f1(py(geo.topY))} ${f1(pw(geo.xTL) + rxPx)} ${f1(py(geo.topY))}`,
              'Z',
            ].join(' ');
            outlinePath.setAttribute('d', glowD);
            outlineSvg.style.opacity = String(bell * 0.82);
          }
        }

        if (raw < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          if (shell) shell.style.clipPath = '';
          if (outlineSvg) outlineSvg.style.opacity = '0';
          clipPathEl?.setAttribute('d', 'M 0.04 0 L 0.96 0 Q 1 0 1 0.04 L 1 0.96 Q 1 1 0.96 1 L 0.04 1 Q 0 1 0 0.96 L 0 0.04 Q 0 0 0.04 0 Z');
          onComplete?.();
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [],
  );

  const openCapsule = useCallback(() => {
    if (phase !== 'idle') return;
    navigatedRef.current = false;
    clearAutoTimer();
    setError('');
    setShakePass(false);
    auraWrapRef.current?.classList.add('is-wide');
    setPhase('expanding');
    setBloomIn(false);

    runGenieAnimation(
      true,
      () => setBloomIn(true),
      () => {
        setPhase('open');
        setBloomIn(true);
        if (typeof window !== 'undefined' && window.innerWidth > 480) {
          setTimeout(() => {
            usernameInputRef.current?.focus();
          }, 100);
        }
      },
    );
  }, [phase, clearAutoTimer, runGenieAnimation]);

  const closeCapsule = useCallback(() => {
    if (phase !== 'open') return;
    clearAutoTimer();
    setError('');
    setShakePass(false);
    setCapsLockOn(false);
    setShowQR(false);
    setBloomIn(false);
    setPhase('closing');

    runGenieAnimation(
      false,
      undefined,
      () => {
        auraWrapRef.current?.classList.remove('is-wide');
        setPhase('idle');
        setSnapPop(true);
        setTimeout(() => setSnapPop(false), 320);
      },
    );
  }, [phase, clearAutoTimer, runGenieAnimation]);

  /** Runs 1.5s auth capsule spinner → green check → glitch transition → navigate */
  const playAuthCapsuleAndEnter = useCallback(() => {
    inFlightRef.current = true;
    setLoginTransitioning(true);
    clearAutoTimer();
    setError('');
    setIsSubmitting(false);
    setShowQR(false);
    setBloomIn(false);
    setAuthVerified(false);
    setAuthRunning(false);
    setPhase('sucking');

    const finishEnter = () => {
      setGlitchActive(true);
      // Fallback if GlitchTransition is mocked or reduced motion skips it
      setTimeout(() => {
        if (!abortRef.current) {
          handleGlitchComplete();
        }
      }, 800);
    };

    const startSpinner = () => {
      setPhase('auth');
      setSnapPop(true);
      setTimeout(() => setSnapPop(false), 320);
      if (authBarRef.current) {
        authBarRef.current.style.transition = 'none';
        authBarRef.current.style.width = '0%';
      }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setAuthRunning(true));
      });

      setTimeout(() => {
        if (!abortRef.current) setAuthVerified(true);
      }, AUTH_CHECK_AT_MS);

      setTimeout(() => {
        if (!abortRef.current) finishEnter();
      }, AUTH_SPINNER_MS);
    };

    runGenieAnimation(false, undefined, startSpinner);
  }, [clearAutoTimer, handleGlitchComplete, runGenieAnimation, safeReturnTo]);

  const triggerLogin = useCallback(
    async (overrideUsername?: string, overridePassword?: string) => {
      if (inFlightRef.current || (phase !== 'open' && phase !== 'expanding')) return;
      clearAutoTimer();

      const u = (overrideUsername !== undefined ? overrideUsername : username).trim();
      const p = overridePassword !== undefined ? overridePassword : password;

      if (!u) {
        setError('Введите логин');
        setShakePass(false);
        usernameInputRef.current?.focus();
        return;
      }
      if (!p) {
        setError('Введите пароль');
        setShakePass(true);
        setTimeout(() => setShakePass(false), 380);
        passwordInputRef.current?.focus();
        return;
      }

      inFlightRef.current = true;
      setLoginTransitioning(true);
      setIsSubmitting(true);
      setError('');
      setShakePass(false);

      try {
        await login({ username: u, password: p }, rememberMe);
        playAuthCapsuleAndEnter();
      } catch (err: unknown) {
        inFlightRef.current = false;
        navigatedRef.current = false;
        setLoginTransitioning(false);
        setIsSubmitting(false);
        lastErrorRef.current = true;
        setError(err instanceof Error && err.message ? err.message : 'Неверный логин или пароль');
        setShakePass(true);
        setTimeout(() => setShakePass(false), 380);
        passwordInputRef.current?.focus();
        passwordInputRef.current?.select();
      }
    },
    [phase, username, password, rememberMe, login, clearAutoTimer, playAuthCapsuleAndEnter],
  );

  const handleQRLogin = useCallback(
    (token: string, user: any) => {
      if (inFlightRef.current) return;
      setLoginTransitioning(true);
      loginWithToken(token, user);
      playAuthCapsuleAndEnter();
    },
    [loginWithToken, playAuthCapsuleAndEnter],
  );

  const handleInputChange = (nextUser: string, nextPass: string) => {
    setUsername(nextUser);
    setPassword(nextPass);
    if (error) {
      setError('');
      lastErrorRef.current = false;
    }
    clearAutoTimer();

    const uOk = nextUser.trim().length >= 2;
    const pOk = nextPass.length >= 4;
    if (uOk && pOk && !isSubmitting && !inFlightRef.current) {
      const delay = lastErrorRef.current ? 900 : AUTO_LOGIN_DELAY_MS;
      setAutoDuration(delay);
      setAutoPending(true);
      if (hairlineRef.current) {
        hairlineRef.current.style.transition = 'none';
        hairlineRef.current.style.opacity = '1';
        hairlineRef.current.style.transform = 'scaleX(0)';
        requestAnimationFrame(() => {
          if (hairlineRef.current) {
            hairlineRef.current.style.transition = `transform ${delay}ms linear`;
            hairlineRef.current.style.transform = 'scaleX(1)';
          }
        });
      }
      autoTimerRef.current = setTimeout(() => {
        triggerLogin(nextUser, nextPass);
      }, delay);
    }
  };

  // Global keyboard shortcuts (Enter on idle opens capsule, Escape closes expanded window)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase === 'open') {
        closeCapsule();
      } else if (e.key === 'Enter' && phase === 'idle' && document.activeElement === document.body) {
        openCapsule();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, closeCapsule, openCapsule]);

  // Subtle magnetic cursor tilt on idle capsule (desktop pointer only)
  const handleShellPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'idle' || typeof window === 'undefined' || !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return;
    const shell = shellRef.current;
    if (!shell) return;
    const r = shell.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    shell.style.setProperty('--tx', `${(nx * 6).toFixed(2)}px`);
    shell.style.setProperty('--ty', `${(ny * 4).toFixed(2)}px`);
    shell.style.setProperty('--rx', `${(-ny * 6).toFixed(2)}deg`);
    shell.style.setProperty('--ry', `${(nx * 8).toFixed(2)}deg`);
    shell.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
    shell.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
  };

  const handleShellPointerLeave = () => {
    const shell = shellRef.current;
    if (!shell) return;
    shell.style.setProperty('--tx', '0px');
    shell.style.setProperty('--ty', '0px');
    shell.style.setProperty('--rx', '0deg');
    shell.style.setProperty('--ry', '0deg');
  };

  const uValid = username.trim().length >= 2;
  const pValid = password.length >= 4;

  const feedbackText = error
    ? error
    : autoPending
      ? 'Данные введены — автоматический вход…'
      : showQR
        ? 'Отсканируйте QR-код камерой телефона'
        : 'Можно не нажимать «Войти» — вход сработает сам';

  const captionText =
    phase === 'idle'
      ? 'Нажмите на капсулу (или Enter), чтобы открыть окно входа'
      : phase === 'auth' || phase === 'sucking'
        ? 'Выполняется вход в NEXUS CRM…'
        : showQR
          ? 'Подтвердите вход в мобильном приложении'
          : 'Введите логин и пароль — вход сработает сам (Esc — свернуть)';

  return (
    <div className="cap-login-root">
      <div className="cap-ambient-bg" aria-hidden="true" />

      {/* Hidden SVG clipPath for smooth vector Genie curve */}
      <svg width="0" height="0" style={{ position: 'absolute', overflow: 'hidden' }} aria-hidden="true">
        <defs>
          <clipPath id="nxCapGenieClip" clipPathUnits="objectBoundingBox">
            <path
              ref={clipPathRef}
              d="M 0.04 0 L 0.96 0 Q 1 0 1 0.04 L 1 0.96 Q 1 1 0.96 1 L 0.04 1 Q 0 1 0 0.96 L 0 0.04 Q 0 0 0.04 0 Z"
            />
          </clipPath>
        </defs>
      </svg>

      <GlitchTransition active={glitchActive} onComplete={handleGlitchComplete} duration={550} />

      {phase === 'open' && (
        <div
          className="cap-backdrop"
          onClick={closeCapsule}
          aria-hidden="true"
        />
      )}

      <section className={`cap-stage ${phase === 'open' || phase === 'expanding' ? 'is-open' : ''}`}>
        {/* Brand Header */}
        <div className="cap-brand">
          <div className="cap-brand-logo">
            <NexusLogo size={92} showText={false} variant="full" />
          </div>
          <h1 className="cap-brand-title">NEXUS</h1>
          <div className="cap-brand-line" />
          <p className="cap-brand-sub">CRM SYSTEM v2.0</p>
          <div className="cap-brand-status">
            <span className="cap-brand-status-dot" />
            <span>СИСТЕМА ГОТОВА · ЗАЩИЩЁННЫЙ КАНАЛ</span>
          </div>
        </div>

        {/* Session revoked notice */}
        {notice && !error && phase !== 'auth' && phase !== 'sucking' && (
          <div className="cap-notice" role="status">
            {notice}
          </div>
        )}

        {/* Morphing Capsule <-> Login Window <-> 1.5s Auth Spinner */}
        <div className="cap-morph-wrap" ref={auraWrapRef}>
          <div className="cap-back-glow" aria-hidden="true" />

          <div
            ref={shellRef}
            className={`cap-shell ${shakePass ? 'cap-shake' : ''} ${snapPop ? 'snap-pop' : ''} ${authVerified ? 'auth-verified' : ''} ${authRunning ? 'spinner-running' : ''}`}
            data-state={phase}
            data-qr={showQR ? 'true' : 'false'}
            role={phase === 'idle' ? 'button' : undefined}
            tabIndex={phase === 'idle' ? 0 : -1}
            aria-label={phase === 'idle' ? 'Открыть окно авторизации' : 'Окно авторизации NEXUS CRM'}
            onClick={() => {
              if (phase === 'idle') openCapsule();
            }}
            onKeyDown={(e) => {
              if (phase === 'idle' && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                openCapsule();
              }
            }}
            onPointerMove={handleShellPointerMove}
            onPointerLeave={handleShellPointerLeave}
          >
            <div className="cap-sheen" aria-hidden="true" />
            <div className="cap-success-flash" aria-hidden="true" />
            <div
              ref={hairlineRef}
              className="cap-auto-hairline"
              style={autoPending ? { opacity: 1, transform: 'scaleX(0.05)' } : undefined}
              aria-hidden="true"
            />

            {/* 1. IDLE CAPSULE */}
            {phase === 'idle' && (
              <div className="cap-idle-view">
                <div className="cap-idle-left">
                  <span className="cap-icon-badge" aria-hidden="true">
                    <Lock className="w-[18px] h-[18px]" />
                  </span>
                  <span className="cap-idle-text">
                    <span className="cap-idle-title">ВОЙТИ В СИСТЕМУ</span>
                    <span className="cap-idle-sub">Нажмите, чтобы открыть вход</span>
                  </span>
                </div>
                <span className="cap-idle-arrow" aria-hidden="true">
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            )}

            {/* 2. EXPANDED LOGIN WINDOW */}
            {(phase === 'expanding' || phase === 'open' || phase === 'closing') && (
              <div
                className={`cap-form-view ${bloomIn ? 'bloom-in' : ''}`}
                aria-hidden={phase !== 'open'}
                ref={(el) => {
                  if (el) {
                    (el as HTMLDivElement & { inert?: boolean }).inert = phase !== 'open';
                  }
                }}
              >
              <div className="cap-form-top cap-bloom cb-head">
                <div>
                  <div className="cap-eyebrow">
                    <span className="cap-eyebrow-dot" />
                    SECURE CONNECTION
                  </div>
                  <h2 className="cap-form-heading">Авторизация</h2>
                </div>
                <button
                  type="button"
                  className="cap-collapse-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeCapsule();
                  }}
                  title="Свернуть в капсулу (Esc)"
                  aria-label="Свернуть окно входа"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <path d="M5 12h14" />
                  </svg>
                </button>
              </div>

              {error && (
                <div className="cap-form-error" role="alert">
                  {error}
                </div>
              )}

              {!showQR ? (
                <form
                  className="cap-login-form"
                  noValidate
                  onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    triggerLogin();
                  }}
                >
                  <div className="cap-fields-stack cap-bloom cb-fields">
                    <div className="cap-field-group">
                      <div className="cap-field-label-row">
                        <label className="cap-field-label" htmlFor="login-username">
                          ЛОГИН
                        </label>
                        <span className={`cap-field-tag ${uValid ? 'show' : ''}`}>готов</span>
                      </div>
                      <div className={`cap-field-box ${uValid ? 'valid' : ''}`}>
                        <User className="cap-field-icon" />
                        <input
                          ref={usernameInputRef}
                          id="login-username"
                          name="username"
                          type="text"
                          value={username}
                          onChange={(e) => handleInputChange(e.target.value, password)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (username.trim().length >= 2) {
                                passwordInputRef.current?.focus();
                              } else {
                                triggerLogin();
                              }
                            }
                          }}
                          className="cap-field-input"
                          placeholder="Liberty"
                          autoComplete="username"
                          disabled={isSubmitting}
                        />
                        <span className="cap-field-check" aria-hidden="true">
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                            <path d="M2 6L5 9L10 3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </div>
                    </div>

                    <div className="cap-field-group">
                      <div className="cap-field-label-row">
                        <label className="cap-field-label" htmlFor="login-password">
                          ПАРОЛЬ
                        </label>
                        <span className="cap-field-status-wrap">
                          <span className={`cap-caps-warn ${capsLockOn ? 'show' : ''}`}>CAPS LOCK</span>
                          <span className={`cap-field-tag ${pValid ? 'show' : ''}`}>готов</span>
                        </span>
                      </div>
                      <div className={`cap-field-box ${pValid ? 'valid' : ''} ${error ? 'error' : ''}`}>
                        <Lock className="cap-field-icon" />
                        <input
                          ref={passwordInputRef}
                          id="login-password"
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => handleInputChange(username, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              triggerLogin();
                            }
                            if (typeof e.getModifierState === 'function') {
                              setCapsLockOn(e.getModifierState('CapsLock'));
                            }
                          }}
                          onKeyUp={(e) => {
                            if (typeof e.getModifierState === 'function') {
                              setCapsLockOn(e.getModifierState('CapsLock'));
                            }
                          }}
                          onBlur={() => setCapsLockOn(false)}
                          className="cap-field-input"
                          placeholder="Введите пароль (от 4 симв.)"
                          autoComplete="current-password"
                          disabled={isSubmitting}
                        />
                        <button
                          type="button"
                          className="cap-eye-btn"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                        >
                          {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                        </button>
                        <span className="cap-field-check" aria-hidden="true">
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                            <path d="M2 6L5 9L10 3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </div>
                    </div>

                    <div className="cap-form-feedback" style={{ ['--auto-ms' as any]: `${autoDuration}ms` }}>
                      <span
                        className={`cap-feedback-msg ${error ? 'is-error' : autoPending ? 'is-auto' : ''}`}
                      >
                        {feedbackText}
                      </span>
                    </div>
                  </div>

                  <div className="cap-form-bottom cap-bloom cb-bottom">
                    <div className="cap-form-meta-row">
                      <label className={`cap-remember-row ${!rememberMe ? 'unchecked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="sr-only"
                        />
                        <span className="cap-check-box" aria-hidden="true">
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                            <path d="M2 6L5 9L10 3" stroke="var(--cap-primary)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                        <span className="cap-remember-text">ЗАПОМНИТЬ МЕНЯ</span>
                      </label>
                      <span className="cap-enter-hint">Enter ↵</span>
                    </div>

                    <button
                      type="submit"
                      className={`cap-submit-btn ${autoPending ? 'auto-ready' : ''}`}
                      disabled={isSubmitting}
                    >
                      <span>{autoPending ? 'АВТОВХОД…' : isSubmitting ? 'ВХОД...' : 'ВОЙТИ'}</span>
                      <ArrowRight className="w-4 h-4" />
                      <span
                        ref={autoPending ? (el) => {
                          if (el) {
                            el.style.transition = `width ${autoDuration}ms linear`;
                            el.style.width = '100%';
                          }
                        } : undefined}
                        className="cap-submit-bar"
                        style={!autoPending ? { width: 0 } : undefined}
                        aria-hidden="true"
                      />
                    </button>

                    <button
                      type="button"
                      className="cap-qr-toggle"
                      onClick={() => {
                        clearAutoTimer();
                        setError('');
                        setShowQR(true);
                      }}
                    >
                      <Smartphone className="w-4 h-4" /> Войти через QR-код
                    </button>
                  </div>
                </form>
              ) : (
                <div className="cap-qr-panel cap-bloom cb-fields">
                  <div className="w-full flex flex-col items-center gap-3">
                    <QRLogin onLogin={handleQRLogin} />
                    <button
                      type="button"
                      className="cap-qr-toggle"
                      onClick={() => {
                        setError('');
                        setShowQR(false);
                      }}
                    >
                      <Lock className="w-4 h-4" /> Войти с паролем
                    </button>
                  </div>
                </div>
              )}
              </div>
            )}

            {/* 3. AUTHENTICATING CAPSULE (1.5s NEXUS Hex Spinner → ✓ Вход выполнен) */}
            {(phase === 'sucking' || phase === 'auth') && (
              <div className="cap-auth-view" role="status" aria-live="polite">
                <span className="cap-auth-spin" aria-hidden="true">
                  <span className="cap-hex-spinner">
                    <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
                      <circle cx="16" cy="16" r="13" stroke="color-mix(in srgb, var(--cap-primary) 20%, transparent)" strokeWidth="2.4" />
                      <g className="spin-ring">
                        <path d="M16 3 A13 13 0 0 1 29 16" stroke="var(--cap-primary)" strokeWidth="2.6" strokeLinecap="round" />
                        <circle cx="16" cy="3" r="1.6" fill="var(--cap-accent)" />
                      </g>
                      <g className="spin-hex">
                        <polygon points="16,9 22,12.5 22,19.5 16,23 10,19.5 10,12.5" stroke="var(--cap-accent)" strokeWidth="1.6" fill="none" />
                      </g>
                    </svg>
                  </span>
                </span>
                <span className="cap-auth-done" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 12.5l5 5L20 6.5" />
                  </svg>
                </span>
                <span className="cap-auth-label">
                  {authVerified ? 'Вход выполнен' : 'Вход в систему…'}
                </span>
                <div className="cap-auth-bar" aria-hidden="true">
                  <div ref={authBarRef} className="cap-auth-bar-fill" />
                </div>
              </div>
            )}
          </div>

          {/* Glowing Vector Genie Contour */}
          <svg ref={outlineSvgRef} className="genie-outline-svg" preserveAspectRatio="none" aria-hidden="true">
            <path ref={outlinePathRef} className="genie-outline-path" d="" />
          </svg>
        </div>

        <p className="cap-caption">{captionText}</p>
        <p className="cap-copy">NEXUS CRM &copy; {new Date().getFullYear()}</p>
      </section>
    </div>
  );
}
