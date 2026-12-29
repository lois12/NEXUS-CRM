import { useState, FormEvent, useCallback, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Lock, User, Eye, EyeOff, ArrowRight, Smartphone } from 'lucide-react';
import { motion } from 'framer-motion';
import { NexusLogo } from '../components/ui/NexusLogo';

import { GlitchTransition } from '../components/ui/GlitchTransition';
import QRLogin from '../components/auth/QRLogin';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [glitchActive, setGlitchActive] = useState(false);
  const [loginMode, setLoginMode] = useState<'password' | 'qr'>('password');
  const { login, loginWithToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawReturnTo = searchParams.get('returnTo');
  const safeReturnTo =
    rawReturnTo && rawReturnTo.startsWith('/') && !rawReturnTo.startsWith('//') && !rawReturnTo.startsWith('/\\')
      ? rawReturnTo
      : '/';

  useEffect(() => {
    try {
      const reason = sessionStorage.getItem('nexus_logout_reason');
      if (reason) {
        setNotice(reason);
        sessionStorage.removeItem('nexus_logout_reason');
      }
    } catch { /* ignore */ }
  }, []);

  const handleGlitchComplete = useCallback(() => {
    navigate(safeReturnTo);
  }, [navigate, safeReturnTo]);

  const handleQRLogin = useCallback((token: string, user: any) => {
    loginWithToken(token, user);
    setGlitchActive(true);
  }, [loginWithToken]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      await login({ username, password }, rememberMe);
      setGlitchActive(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка авторизации');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 nx-stage">
      <GlitchTransition active={glitchActive} onComplete={handleGlitchComplete} duration={800} />


      <div className="w-full max-w-md relative z-10">
        {/* Logo */}
        <div className="text-center mb-8">
          <motion.div
            initial={{ scale: 0.8, opacity: 0, filter: 'blur(10px)' }}
            animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="inline-flex items-center justify-center mb-5"
          >
            <NexusLogo size={88} showText={false} variant="full" />
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, letterSpacing: '0.5em' }}
            animate={{ opacity: 1, letterSpacing: '0.2em' }}
            transition={{ delay: 0.3, duration: 0.8 }}
            className="text-4xl font-bold font-mono mb-2"
            style={{
              background: 'linear-gradient(135deg, var(--color-primary) 0%, var(--color-accent) 50%, var(--color-primary) 100%)',
              backgroundSize: '200% 100%',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}
          >
            NEXUS
          </motion.h1>

          <motion.div
            initial={{ width: 0 }}
            animate={{ width: '100%' }}
            transition={{ delay: 0.5, duration: 0.6 }}
            className="h-px mx-auto mb-2"
            style={{
              background: 'linear-gradient(90deg, transparent, var(--color-glow), color-mix(in srgb, var(--color-accent) 30%, transparent), transparent)',
              maxWidth: 200,
            }}
          />

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.7 }}
            className="font-mono text-xs tracking-widest"
            style={{ color: 'var(--color-text-tertiary)' }}
          >
            CRM SYSTEM v2.0
          </motion.p>
        </div>

        {/* Login Card */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4, duration: 0.6 }}
          className="relative"
        >
          <div
            className="absolute -inset-px rounded-2xl opacity-50"
            style={{
              background: 'linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 20%, transparent), transparent, color-mix(in srgb, var(--color-accent) 20%, transparent))',
              filter: 'blur(1px)',
            }}
          />

          <div className="nx-bezel">
            <div className="nx-core p-6 md:p-8 relative">
            {/* Header */}
            <div className="mb-6">
              <div className="mb-2">
                <span className="nx-eyebrow">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--color-primary)', boxShadow: '0 0 6px var(--color-primary)' }} />
                  SECURE CONNECTION
                </span>
              </div>
              <h2 className="text-lg font-semibold font-mono" style={{ color: 'var(--color-text-primary)' }}>
                Авторизация
              </h2>
            </div>

            {/* Session revoked notice */}
            {notice && !error && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-4 p-3 rounded-lg"
                style={{ backgroundColor: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.35)' }}
              >
                <p className="text-sm font-mono" style={{ color: '#f59e0b' }}>{notice}</p>
              </motion.div>
            )}

            {/* Error */}
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-4 p-3 rounded-lg"
                style={{ backgroundColor: 'rgba(255,59,48,0.1)', border: '1px solid rgba(255,59,48,0.3)' }}
              >
                <p className="text-sm font-mono" style={{ color: 'var(--color-danger)' }}>{error}</p>
              </motion.div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Username */}
              <div>
                <label className="block text-xs font-mono mb-2 tracking-wider" style={{ color: 'var(--color-text-tertiary)' }}>
                  ЛОГИН
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--color-text-tertiary)' }} />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 rounded-xl font-mono text-sm outline-none [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]"
                    style={{
                      backgroundColor: 'rgba(0,0,0,0.4)',
                      border: '1px solid rgba(255,255,255,0.06)',
                      color: 'var(--color-text-primary)',
                    }}
                    placeholder="Liberty"
                    required
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="block text-xs font-mono mb-2 tracking-wider" style={{ color: 'var(--color-text-tertiary)' }}>
                  ПАРОЛЬ
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--color-text-tertiary)' }} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-12 py-3 rounded-xl font-mono text-sm outline-none [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]"
                    style={{
                      backgroundColor: 'rgba(0,0,0,0.4)',
                      border: '1px solid rgba(255,255,255,0.06)',
                      color: 'var(--color-text-primary)',
                    }}
                    placeholder="••••••••"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--color-text-tertiary)' }}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Remember me */}
              <label className="flex items-center gap-2.5 cursor-pointer group">
                <div className="relative">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="sr-only"
                  />
                  <div
                    className="w-4 h-4 rounded border transition-all flex items-center justify-center"
                    style={{
                      backgroundColor: rememberMe ? 'color-mix(in srgb, var(--color-primary) 15%, transparent)' : 'rgba(0,0,0,0.4)',
                      borderColor: rememberMe ? 'color-mix(in srgb, var(--color-primary) 50%, transparent)' : 'rgba(255,255,255,0.1)',
                      boxShadow: rememberMe ? '0 0 8px color-mix(in srgb, var(--color-primary) 20%, transparent)' : 'none',
                    }}
                  >
                    {rememberMe && (
                      <svg className="w-2.5 h-2.5" viewBox="0 0 12 12" fill="none">
                        <path d="M2 6L5 9L10 3" stroke="var(--color-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </div>
                </div>
                <span className="font-mono text-xs tracking-wider transition-colors" style={{ color: rememberMe ? 'var(--color-text-secondary)' : 'var(--color-text-tertiary)' }}>
                  ЗАПОМНИТЬ МЕНЯ
                </span>
              </label>

              {/* Submit */}
              <motion.button
                type="submit"
                disabled={isLoading}
                className="w-full py-3.5 px-4 rounded-xl font-bold font-mono text-sm flex items-center justify-center gap-2 disabled:opacity-50 nx-press"
                style={{
                  background: 'linear-gradient(135deg, var(--color-primary), var(--color-secondary))',
                  color: '#000',
                  boxShadow: '0 0 20px var(--color-glow), var(--depth-contact), var(--depth-rim-top)',
                }}
              >
                {isLoading ? (
                  <>
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    ВХОД...
                  </>
                ) : (
                  <>
                    ВОЙТИ
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </motion.button>
            </form>

            {/* Login mode toggle */}
            <div className="mt-5 pt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.04)' }}>
              <button onClick={() => setLoginMode(loginMode === 'password' ? 'qr' : 'password')}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-mono transition-all hover:bg-white/5 nx-press"
                style={{ color: 'var(--color-text-secondary)', border: '1px solid rgba(255,255,255,0.06)' }}>
                {loginMode === 'password' ? (
                  <><Smartphone className="w-4 h-4" /> Войти через QR-код</>
                ) : (
                  <><Lock className="w-4 h-4" /> Войти с паролем</>
                )}
              </button>
            </div>

            {/* QR Login */}
            {loginMode === 'qr' && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                className="mt-4 flex justify-center">
                <QRLogin onLogin={handleQRLogin} />
              </motion.div>
            )}

            {/* Hint */}
            <div className="mt-4">
              <p className="text-xs font-mono text-center" style={{ color: 'var(--color-text-tertiary)' }}>
                NEXUS CRM // авторизуйтесь для продолжения
              </p>
            </div>
          </div>
          </div>
        </motion.div>

        {/* Bottom */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1 }}
          className="mt-6 text-center"
        >
          <p className="font-mono text-xs" style={{ color: 'var(--color-text-tertiary)' }}>
            NEXUS CRM &copy; {new Date().getFullYear()}
          </p>
        </motion.div>
      </div>
    </div>
  );
}
