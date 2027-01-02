import { useState, FormEvent, useCallback, useEffect, useId, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Lock, User, Eye, EyeOff, ArrowRight, Smartphone, X } from 'lucide-react';
import QRLogin from '../components/auth/QRLogin';
import { setLoginTransitioning } from '../utils/loginTransition';
import '../components/auth/capsuleLogin.css';

type CapsulePhase = 'idle' | 'open' | 'auth';

const AUTO_LOGIN_DELAY_MS = 360;
const AUTO_LOGIN_ERROR_DELAY_MS = 800;
const AUTH_SPINNER_MS = 400;
const AUTH_DONE_MS = 440;
const EXIT_FADE_MS = 170;

function sanitizeReturnTo(raw: string | null): string {
  if (raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\')) {
    return raw;
  }
  return '/';
}

function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function formatLoginError(err: unknown): string {
  if (err && typeof err === 'object') {
    const axiosLike = err as { response?: { status?: number; data?: { error?: string; message?: string } }; message?: string };
    const serverMsg = axiosLike.response?.data?.error || axiosLike.response?.data?.message;
    if (serverMsg) return serverMsg;
    const status = axiosLike.response?.status;
    if (status && status >= 500) return 'Ошибка сервера — попробуйте ещё раз';
    if (status === 429) return 'Слишком много попыток — подождите немного';
    if (status && status >= 400) return 'Неверный логин или пароль';
    if (axiosLike.message) {
      const codeMatch = axiosLike.message.match(/status code (\d+)/i);
      if (codeMatch) {
        const code = Number(codeMatch[1]);
        if (code >= 500) return 'Ошибка сервера — попробуйте ещё раз';
        if (code === 429) return 'Слишком много попыток — подождите немного';
        if (code >= 400) return 'Неверный логин или пароль';
      }
    }
    if (axiosLike.message && /network|timeout|ECONNREFUSED/i.test(axiosLike.message)) {
      return 'Нет связи с сервером';
    }
    if (axiosLike.message && !/^Request failed with status code \d+$/i.test(axiosLike.message)) {
      return axiosLike.message;
    }
  }
  return 'Неверный логин или пароль';
}

function NexusBrandMark({ size = 84 }: { size?: number }) {
  const uid = useId().replace(/:/g, '');
  const gradId = `nx-brand-grad-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--cap-primary)" />
          <stop offset="100%" stopColor="var(--cap-accent)" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="54" fill={`url(#${gradId})`} opacity="0.12" />
      <polygon
        points="60,8 105,34 105,86 60,112 15,86 15,34"
        stroke={`url(#${gradId})`}
        strokeWidth="1.2"
        opacity="0.42"
      />
      <polygon
        points="60,15 99,37.5 99,82.5 60,105 21,82.5 21,37.5"
        stroke={`url(#${gradId})`}
        strokeWidth="2.8"
      />
      <polygon
        points="60,23 92,41.5 92,78.5 60,97 28,78.5 28,41.5"
        fill={`url(#${gradId})`}
        fillOpacity="0.14"
        stroke={`url(#${gradId})`}
        strokeWidth="1"
        opacity="0.7"
      />
      <path
        d="M40 82V40L72 82V40"
        stroke={`url(#${gradId})`}
        strokeWidth="5"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [userUnlocked, setUserUnlocked] = useState(false);
  const [passUnlocked, setPassUnlocked] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [phase, setPhase] = useState<CapsulePhase>('idle');
  const [exiting, setExiting] = useState(false);
  const [authVerified, setAuthVerified] = useState(false);
  const [authRunning, setAuthRunning] = useState(false);
  const [shakePass, setShakePass] = useState(false);
  const [autoPending, setAutoPending] = useState(false);
  const [autoDuration, setAutoDuration] = useState(AUTO_LOGIN_DELAY_MS);

  const { login, loginWithToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const safeReturnTo = sanitizeReturnTo(searchParams.get('returnTo'));

  const shellRef = useRef<HTMLDivElement>(null);
  const auraWrapRef = useRef<HTMLDivElement>(null);
  const hairlineRef = useRef<HTMLDivElement>(null);
  const authBarRef = useRef<HTMLDivElement>(null);
  const usernameInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);
  const lastErrorRef = useRef<boolean>(false);
  const navigatedRef = useRef<boolean>(false);
  const manualKeyPressedRef = useRef<boolean>(false);
  const openedAtRef = useRef<number>(0);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) clearTimeout(id);
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    abortRef.current = false;
    navigatedRef.current = false;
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
      clearAllTimers();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      setLoginTransitioning(false);
    };
  }, [clearAllTimers]);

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

  const openCapsule = useCallback(() => {
    if (phase !== 'idle') return;
    navigatedRef.current = false;
    clearAutoTimer();
    clearAllTimers();
    setError('');
    setShakePass(false);
    setShowQR(false);
    setUserUnlocked(false);
    setPassUnlocked(false);
    manualKeyPressedRef.current = false;
    openedAtRef.current = Date.now();
    auraWrapRef.current?.classList.add('is-wide');
    setPhase('open');
  }, [phase, clearAutoTimer, clearAllTimers]);

  const closeCapsule = useCallback(() => {
    if (phase !== 'open') return;
    clearAutoTimer();
    clearAllTimers();
    setError('');
    setShakePass(false);
    setCapsLockOn(false);
    setShowQR(false);
    auraWrapRef.current?.classList.remove('is-wide');
    setPhase('idle');
  }, [phase, clearAutoTimer, clearAllTimers]);

  /** Snaps immediately into sleek auth capsule: 0.4s spinner → 0.44s green check → quick clean fade → navigate */
  const playAuthCapsuleAndEnter = useCallback(() => {
    inFlightRef.current = true;
    setLoginTransitioning(true);
    clearAutoTimer();
    clearAllTimers();
    setError('');
    setIsSubmitting(false);
    setShowQR(false);
    setAuthVerified(false);
    setAuthRunning(false);
    setExiting(false);
    setPhase('auth');

    if (shellRef.current) {
      shellRef.current.style.setProperty('--tx', '0px');
      shellRef.current.style.setProperty('--ty', '0px');
      shellRef.current.style.setProperty('--rx', '0deg');
      shellRef.current.style.setProperty('--ry', '0deg');
    }

    const reduced = isReducedMotionPreferred();
    if (reduced) {
      setAuthVerified(true);
      navigatedRef.current = true;
      setLoginTransitioning(false);
      navigate(safeReturnTo, { replace: true });
      return;
    }

    if (authBarRef.current) {
      authBarRef.current.style.transition = 'none';
      authBarRef.current.style.width = '0%';
    }
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = requestAnimationFrame(() => {
        if (!abortRef.current) setAuthRunning(true);
      });
    });

    scheduleTimer(() => {
      if (!abortRef.current) setAuthVerified(true);
    }, AUTH_SPINNER_MS);

    scheduleTimer(() => {
      if (abortRef.current) return;
      setExiting(true);
    }, AUTH_SPINNER_MS + AUTH_DONE_MS);

    scheduleTimer(() => {
      if (abortRef.current || navigatedRef.current) return;
      navigatedRef.current = true;
      setLoginTransitioning(false);
      navigate(safeReturnTo, { replace: true });
    }, AUTH_SPINNER_MS + AUTH_DONE_MS + EXIT_FADE_MS);
  }, [clearAutoTimer, clearAllTimers, navigate, safeReturnTo, scheduleTimer]);

  const triggerLogin = useCallback(
    async (overrideUsername?: string, overridePassword?: string) => {
      if (inFlightRef.current || phase !== 'open') return;
      clearAutoTimer();

      const rawUser =
        overrideUsername !== undefined
          ? overrideUsername
          : (usernameInputRef.current?.value ?? username);
      const rawPass =
        overridePassword !== undefined
          ? overridePassword
          : (passwordInputRef.current?.value ?? password);

      const u = rawUser.trim();
      const p = rawPass;

      if (u !== username) setUsername(rawUser);
      if (p !== password) setPassword(rawPass);

      if (!u) {
        setError('Введите логин');
        setShakePass(false);
        setUserUnlocked(true);
        usernameInputRef.current?.focus();
        return;
      }
      if (!p) {
        setError('Введите пароль');
        setShakePass(true);
        setPassUnlocked(true);
        scheduleTimer(() => setShakePass(false), 300);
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
        setError(formatLoginError(err));
        setShakePass(true);
        scheduleTimer(() => setShakePass(false), 300);
        setPassUnlocked(true);
        passwordInputRef.current?.focus();
        passwordInputRef.current?.select();
      }
    },
    [phase, username, password, rememberMe, login, clearAutoTimer, playAuthCapsuleAndEnter, scheduleTimer],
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

  const handleInputChange = (nextUser: string, nextPass: string, manual: boolean) => {
    setUsername(nextUser);
    setPassword(nextPass);
    if (error) {
      setError('');
      lastErrorRef.current = false;
    }
    clearAutoTimer();

    const withinGraceWindow = Date.now() - openedAtRef.current < 200;
    const uOk = nextUser.trim().length >= 2;
    const pOk = nextPass.length >= 4;
    if (manual && !withinGraceWindow && uOk && pOk && !isSubmitting && !inFlightRef.current) {
      const delay = lastErrorRef.current ? AUTO_LOGIN_ERROR_DELAY_MS : AUTO_LOGIN_DELAY_MS;
      setAutoDuration(delay);
      setAutoPending(true);
      if (hairlineRef.current) {
        hairlineRef.current.style.transition = 'none';
        hairlineRef.current.style.opacity = '1';
        hairlineRef.current.style.transform = 'scaleX(0)';
        rafRef.current = requestAnimationFrame(() => {
          if (hairlineRef.current && !abortRef.current) {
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

  const handleFieldChange = (field: 'user' | 'pass', value: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const native = e.nativeEvent as InputEvent;
    const isManualInputType =
      typeof InputEvent !== 'undefined' &&
      native instanceof InputEvent &&
      (native.inputType === 'insertText' ||
        native.inputType === 'deleteContentBackward' ||
        native.inputType === 'deleteContentForward' ||
        native.inputType === 'deleteByCut' ||
        native.inputType === 'insertFromPaste');
    const isManual = manualKeyPressedRef.current || isManualInputType;
    manualKeyPressedRef.current = false;

    if (field === 'user') {
      handleInputChange(value, password, isManual);
    } else {
      handleInputChange(username, value, isManual);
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
    if (
      phase !== 'idle' ||
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function' ||
      !window.matchMedia('(hover: hover) and (pointer: fine)').matches
    ) {
      return;
    }
    const shell = shellRef.current;
    if (!shell) return;
    const r = shell.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    shell.style.setProperty('--tx', `${(nx * 4).toFixed(2)}px`);
    shell.style.setProperty('--ty', `${(ny * 3).toFixed(2)}px`);
    shell.style.setProperty('--rx', `${(-ny * 3).toFixed(2)}deg`);
    shell.style.setProperty('--ry', `${(nx * 5).toFixed(2)}deg`);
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

  return (
    <div
      className="cap-login-root"
      style={
        exiting
          ? { opacity: 0, transform: 'scale(0.985)', transition: 'opacity 170ms ease-out, transform 170ms ease-out', pointerEvents: 'none' }
          : undefined
      }
    >
      <div className="cap-ambient-bg" aria-hidden="true" />

      {phase === 'open' && (
        <div
          className="cap-backdrop"
          onClick={closeCapsule}
          aria-hidden="true"
        />
      )}

      <section className={`cap-stage ${phase === 'open' ? 'is-open' : ''}`}>
        {/* Brand Header */}
        <div className="cap-brand">
          <div className="cap-brand-logo">
            <NexusBrandMark size={86} />
          </div>
          <h1 className="cap-brand-title">NEXUS</h1>
          <div className="cap-brand-line" />
          <p className="cap-brand-sub">CRM SYSTEM v2.0</p>
          <div className="cap-brand-status">
            <span className="cap-brand-status-dot" />
            <span>СИСТЕМА ГОТОВА</span>
          </div>
        </div>

        {/* Session revoked notice */}
        {notice && !error && phase !== 'auth' && (
          <div className="cap-notice" role="status">
            {notice}
          </div>
        )}

        {/* Morphing Capsule <-> Login Window <-> Auth Spinner */}
        <div className="cap-morph-wrap" ref={auraWrapRef}>
          <div className="cap-back-glow" aria-hidden="true" />

          <div
            ref={shellRef}
            className={`cap-shell ${shakePass ? 'cap-shake' : ''} ${authVerified ? 'auth-verified' : ''} ${authRunning ? 'spinner-running' : ''}`}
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
                    <span className="cap-idle-sub">Нажмите для входа</span>
                  </span>
                </div>
                <span className="cap-idle-arrow" aria-hidden="true">
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            )}

            {/* 2. EXPANDED LOGIN WINDOW */}
            {phase === 'open' && (
              <div className="cap-form-view">
                <div className="cap-form-top">
                  <h2 className="cap-form-heading">Авторизация</h2>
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
                    <X className="w-3.5 h-3.5" />
                    <span>Свернуть</span>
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
                    autoComplete="off"
                    noValidate
                    onSubmit={(e: FormEvent) => {
                      e.preventDefault();
                      triggerLogin();
                    }}
                  >
                    <div className="cap-fields-stack">
                      <div className="cap-field-group">
                        <div className="cap-field-label-row">
                          <label className="cap-field-label" htmlFor="login-username">
                            ЛОГИН
                          </label>
                        </div>
                        <div className={`cap-field-box ${uValid ? 'valid' : ''}`}>
                          <User className="cap-field-icon" />
                          <input
                            ref={usernameInputRef}
                            id="login-username"
                            name="nexus_user_login"
                            type="text"
                            value={username}
                            readOnly={!userUnlocked}
                            onPointerDown={(e) => {
                              if (!userUnlocked) {
                                setUserUnlocked(true);
                                e.currentTarget.focus();
                              }
                            }}
                            onMouseDown={(e) => {
                              if (!userUnlocked) {
                                setUserUnlocked(true);
                                e.currentTarget.focus();
                              }
                            }}
                            onFocus={() => setUserUnlocked(true)}
                            onChange={(e) => handleFieldChange('user', e.target.value, e)}
                            onKeyDown={(e) => {
                              if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') {
                                manualKeyPressedRef.current = true;
                                if (!userUnlocked) setUserUnlocked(true);
                              }
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if ((usernameInputRef.current?.value ?? username).trim().length >= 2) {
                                  setPassUnlocked(true);
                                  passwordInputRef.current?.focus();
                                } else {
                                  triggerLogin();
                                }
                              }
                            }}
                            className="cap-field-input"
                            placeholder="Введите логин"
                            autoComplete="off"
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
                          <span className={`cap-caps-warn ${capsLockOn ? 'show' : ''}`}>CAPS LOCK</span>
                        </div>
                        <div className={`cap-field-box ${pValid ? 'valid' : ''} ${error ? 'error' : ''}`}>
                          <Lock className="cap-field-icon" />
                          <input
                            ref={passwordInputRef}
                            id="login-password"
                            name="nexus_user_pass"
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            readOnly={!passUnlocked}
                            onPointerDown={(e) => {
                              if (!passUnlocked) {
                                setPassUnlocked(true);
                                e.currentTarget.focus();
                              }
                            }}
                            onMouseDown={(e) => {
                              if (!passUnlocked) {
                                setPassUnlocked(true);
                                e.currentTarget.focus();
                              }
                            }}
                            onFocus={() => setPassUnlocked(true)}
                            onChange={(e) => handleFieldChange('pass', e.target.value, e)}
                            onKeyDown={(e) => {
                              if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') {
                                manualKeyPressedRef.current = true;
                                if (!passUnlocked) setPassUnlocked(true);
                              }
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
                            placeholder="Введите пароль"
                            autoComplete="off"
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
                    </div>

                    <div className="cap-form-bottom">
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
                        {autoPending && <span className="cap-auto-note">Автовход…</span>}
                      </div>

                      <button
                        type="submit"
                        className={`cap-submit-btn ${autoPending ? 'auto-ready' : ''}`}
                        disabled={isSubmitting}
                      >
                        <span>
                          {isSubmitting ? 'ВХОД...' : autoPending ? 'АВТОВХОД…' : 'ВОЙТИ'}
                        </span>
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
                  <div className="cap-qr-panel">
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
                )}
              </div>
            )}

            {/* 3. AUTHENTICATING / VERIFIED CAPSULE */}
            {phase === 'auth' && (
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
        </div>

        {/* Single clean contextual action below capsule/window */}
        <div className="cap-footer-hint">
          {phase === 'idle' && (
            <button type="button" className="cap-hint-btn" onClick={openCapsule}>
              <span>Открыть окно входа</span>
              <span className="cap-hint-key">Enter ↵</span>
            </button>
          )}
          {phase === 'open' && (
            <button type="button" className="cap-hint-btn" onClick={closeCapsule}>
              <span>Свернуть в капсулу</span>
              <span className="cap-hint-key">Esc</span>
            </button>
          )}
        </div>

        <p className="cap-copy">NEXUS CRM &copy; {new Date().getFullYear()}</p>
      </section>
    </div>
  );
}
