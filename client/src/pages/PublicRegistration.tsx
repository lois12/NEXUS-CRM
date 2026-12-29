import { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { publicRegApi } from '../services/api';
import { CyberBackground } from '../components/ui/CyberBackground';
import PrivacyFooter from '../components/common/PrivacyFooter';
import { RegistrationField } from '../types';
import RegHeroHeader from '../components/registrations/public/RegHeroHeader';
import RegQuickInfoBar from '../components/registrations/public/RegQuickInfoBar';
import RegFormCard, { isFieldVisible } from '../components/registrations/public/RegFormCard';
import RegEventSidebar from '../components/registrations/public/RegEventSidebar';
import {
  RegLoadingScreen,
  RegErrorScreen,
  RegComingSoonScreen,
  RegClosedScreen,
  RegSubmittedScreen,
} from '../components/registrations/public/RegStateScreens';
import {
  LAYOUT_FIELD_TYPES,
  buildRegThemeCss,
  calcTimeLeft,
  isEmbedMode,
  isLightRegTheme,
  normalizeReg,
  type PublicPageState,
  type RegistrationSubmitResult,
  type TimeLeft,
} from '../components/registrations/public/publicRegUtils';

export default function PublicRegistration() {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();

  const isEmbed = useMemo(
    () => isEmbedMode(location.pathname, location.search),
    [location.pathname, location.search]
  );

  const [state, setState] = useState<PublicPageState>('loading');
  const [reg, setReg] = useState<any>(null);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [contactLastName, setContactLastName] = useState('');
  const [contactFirstName, setContactFirstName] = useState('');
  const [contactPatronymic, setContactPatronymic] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RegistrationSubmitResult | null>(null);
  const [timeLeft, setTimeLeft] = useState<TimeLeft | null>(null);
  const [timerType, setTimerType] = useState<'before' | 'during' | null>(null);
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Mark <html> in embed mode so body has zero safe-area padding and transparent outer shell
  useEffect(() => {
    if (!isEmbed || typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-nexus-reg-embed', '1');
    return () => {
      document.documentElement.removeAttribute('data-nexus-reg-embed');
    };
  }, [isEmbed]);

  // Embed auto-height: notify parent website via postMessage when content height changes
  useEffect(() => {
    if (!isEmbed || !slug || typeof window === 'undefined' || window.parent === window) return;
    const sendHeight = () => {
      const h = Math.ceil(document.documentElement.scrollHeight || document.body.scrollHeight);
      if (h > 0) {
        window.parent.postMessage({ type: 'nexus-reg-resize', slug, height: h }, '*');
      }
    };
    sendHeight();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sendHeight) : null;
    if (ro && rootRef.current) ro.observe(rootRef.current);
    window.addEventListener('resize', sendHeight);
    const t1 = window.setTimeout(sendHeight, 250);
    const t2 = window.setTimeout(sendHeight, 800);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', sendHeight);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isEmbed, slug, state, activeMediaIdx, answers, privacyConsent, fieldErrors]);

  // Fetch registration by slug
  useEffect(() => {
    if (!slug) return;
    let alive = true;

    const clearTimer = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    const parseKrasnoyarskDate = (raw?: string | null): Date | null => {
      if (!raw || typeof raw !== 'string') return null;
      const s = raw.trim();
      if (!s) return null;
      if (s.includes('T') || s.includes('-')) {
        const hasTz = /[Zz]|[+-]\d{2}:?\d{2}$/.test(s);
        const iso = hasTz ? s : `${s.replace(' ', 'T')}+07:00`;
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? null : d;
      }
      return null;
    };

    const determineState = (data: any) => {
      clearTimer();
      const nowMs = Date.now();
      const start = parseKrasnoyarskDate(data.registrationStart);
      const end = parseKrasnoyarskDate(data.registrationEnd);

      if (data.status === 'draft' || data.status === 'archived' || data.status === 'closed') {
        setState('ended');
        return;
      }

      if (start && nowMs < start.getTime()) {
        const startIso = start.toISOString();
        setTimerType('before');
        setTimeLeft(calcTimeLeft(startIso));
        setState('timer');
        intervalRef.current = setInterval(() => {
          const tl = calcTimeLeft(startIso);
          if (!tl) {
            clearTimer();
            setState('form');
            setTimerType(null);
            setTimeLeft(null);
          } else {
            setTimeLeft(tl);
          }
        }, 1000);
        return;
      }

      if (end && nowMs > end.getTime()) {
        setState('ended');
        return;
      }

      if (end) {
        const endIso = end.toISOString();
        setTimerType('during');
        setTimeLeft(calcTimeLeft(endIso));
        intervalRef.current = setInterval(() => {
          const tl = calcTimeLeft(endIso);
          if (!tl) {
            clearTimer();
            setState('ended');
            setTimerType(null);
            setTimeLeft(null);
          } else {
            setTimeLeft(tl);
          }
        }, 1000);
      }

      setState('form');
    };

    (async () => {
      try {
        const res = await publicRegApi.getBySlug(slug);
        if (!alive) return;
        if (res.success && res.data) {
          const data = normalizeReg(res.data);
          setReg(data);
          if ((res as any).draft) {
            setError('DRAFT');
            setState('error');
            return;
          }
          determineState(data);
        } else {
          setError(res.error || 'Регистрация не найдена');
          setState('error');
        }
      } catch (e: any) {
        if (!alive) return;
        const errData = e?.response?.data;
        if (errData?.code === 'DRAFT') {
          setError('DRAFT');
        } else {
          setError(errData?.error || 'Регистрация не найдена');
        }
        setState('error');
      }
    })();

    return () => {
      alive = false;
      clearTimer();
    };
  }, [slug]);

  // Hooks must always run before any conditional returns (Rules of Hooks)
  const fields: RegistrationField[] = useMemo(() => reg?.fields || [], [reg]);
  const allMedia = useMemo(() => {
    const mediaItems: any[] = reg?.media || [];
    return [
      ...(reg?.imageUrl ? [{ type: 'image', url: reg.imageUrl }] : []),
      ...(reg?.videoUrl ? [{ type: 'video', url: reg.videoUrl }] : []),
      ...mediaItems.map((m: any) => ({ type: m.type || 'image', url: m.url || '' })),
    ];
  }, [reg]);

  const themeCss = useMemo(() => buildRegThemeCss(reg), [reg]);
  const isLightTheme = useMemo(() => isLightRegTheme(reg), [reg]);

  // Validation & submit
  const handleSubmit = async () => {
    if (!reg || !slug) return;
    const errors: Record<string, string> = {};

    for (const field of fields) {
      if (field.required === 1 && !LAYOUT_FIELD_TYPES.includes(field.type) && isFieldVisible(field, answers)) {
        const val = answers[field.id];
        if (!val || (typeof val === 'string' && !val.trim())) {
          errors[field.id] = `Заполните поле «${field.label}»`;
        }
      }
    }

    if (!contactLastName.trim()) errors['_lastName'] = 'Введите фамилию';
    if (!contactFirstName.trim()) errors['_firstName'] = 'Введите имя';
    if (!contactEmail.trim()) errors['_email'] = 'Введите e-mail';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) errors['_email'] = 'Некорректный e-mail';
    if (!privacyConsent) errors['_privacy'] = 'Подтвердите согласие на обработку персональных данных';

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      const firstKey = Object.keys(errors)[0];
      const el = document.querySelector(`[data-reg-field="${firstKey}"]`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await publicRegApi.submit(slug, {
        answers,
        contactLastName: contactLastName.trim(),
        contactFirstName: contactFirstName.trim(),
        contactPatronymic: contactPatronymic.trim(),
        contactEmail: contactEmail.trim(),
        contactPhone: contactPhone.trim(),
      });
      if (res.success && res.data) {
        setResult({
          status: res.data.status,
          position: res.data.position,
          cancelToken: res.data.cancelToken,
          checkinToken: res.data.checkinToken,
          confirmCode: res.data.confirmCode,
        });
        setReg((prev: any) =>
          prev
            ? {
                ...prev,
                confirmedCount: res.data.status === 'registered' ? (prev.confirmedCount || 0) + 1 : prev.confirmedCount,
                waitlistCount: res.data.status === 'waitlist' ? (prev.waitlistCount || 0) + 1 : prev.waitlistCount,
              }
            : prev
        );
        setState('success');
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      }
    } catch (e: any) {
      const errMsg = e?.response?.data?.error || 'Не удалось отправить форму. Попробуйте ещё раз.';
      setFieldErrors((prev) => ({ ...prev, _submit: errMsg }));
    } finally {
      setSubmitting(false);
    }
  };

  const embedWrapClass = `${isLightTheme ? 'reg-light' : ''} ${isEmbed ? 'rounded-2xl overflow-hidden' : ''}`.trim();
  const embedStyle = isEmbed ? { background: 'var(--color-bg)' } : undefined;

  if (state === 'loading') {
    return (
      <div ref={rootRef} className={embedWrapClass} style={embedStyle}>
        <RegLoadingScreen isEmbed={isEmbed} />
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div ref={rootRef} className={embedWrapClass} style={embedStyle}>
        {themeCss && <style dangerouslySetInnerHTML={{ __html: themeCss }} />}
        <RegErrorScreen error={error} isEmbed={isEmbed} />
      </div>
    );
  }

  if (state === 'timer' && timeLeft && timerType === 'before') {
    return (
      <div ref={rootRef} className={embedWrapClass} style={embedStyle}>
        {themeCss && <style dangerouslySetInnerHTML={{ __html: themeCss }} />}
        <RegComingSoonScreen reg={reg} timeLeft={timeLeft} isEmbed={isEmbed} />
      </div>
    );
  }

  if (state === 'ended') {
    return (
      <div ref={rootRef} className={embedWrapClass} style={embedStyle}>
        {themeCss && <style dangerouslySetInnerHTML={{ __html: themeCss }} />}
        <RegClosedScreen reg={reg} isEmbed={isEmbed} />
      </div>
    );
  }

  if (state === 'success' && result) {
    const fullName = [contactLastName.trim(), contactFirstName.trim(), contactPatronymic.trim()].filter(Boolean).join(' ');
    return (
      <div ref={rootRef} className={embedWrapClass} style={embedStyle}>
        {themeCss && <style dangerouslySetInnerHTML={{ __html: themeCss }} />}
        <RegSubmittedScreen
          reg={reg}
          result={result}
          contactFullName={fullName}
          contactEmail={contactEmail.trim()}
          contactPhone={contactPhone.trim()}
          isEmbed={isEmbed}
        />
      </div>
    );
  }

  if (!reg) return null;

  const isFull = reg.maxParticipants > 0 && (reg.confirmedCount || 0) >= reg.maxParticipants;
  const isWaitlistFull = isFull && reg.waitlistEnabled && reg.maxWaitlist > 0 && (reg.waitlistCount || 0) >= reg.maxWaitlist;
  const isClosed = isFull && (!reg.waitlistEnabled || isWaitlistFull);
  const scopeClass = `reg-scope ${isLightTheme ? 'reg-light' : ''} ${isEmbed ? 'rounded-2xl' : ''}`;

  return (
    <div
      ref={rootRef}
      className={`${scopeClass} ${isEmbed ? 'p-3 sm:p-5' : 'min-h-screen px-4 py-6 sm:px-6 sm:py-10'}`}
      style={isEmbed ? { background: 'var(--color-bg)' } : undefined}
    >
      {themeCss && <style dangerouslySetInnerHTML={{ __html: themeCss }} />}
      {!isEmbed && <div className="reg-aura" aria-hidden="true" />}
      {!isEmbed && <CyberBackground />}

      <div className={`relative z-10 mx-auto w-full ${isEmbed ? 'max-w-3xl' : 'max-w-5xl'}`}>
        {/* Hero section (useform PublicFormPage pattern) */}
        <RegHeroHeader reg={reg} isFull={isFull} isClosed={isClosed} isEmbed={isEmbed} />

        {/* Quick info bar */}
        <RegQuickInfoBar reg={reg} isEmbed={isEmbed} />

        {/* Status banners when full / closed */}
        {isClosed && (
          <div
            className="mb-6 flex items-center gap-3 rounded-2xl px-4 py-3 text-sm reg-fade-up"
            style={{
              background: 'color-mix(in srgb, var(--color-danger) 9%, transparent)',
              border: '1px solid color-mix(in srgb, var(--color-danger) 30%, transparent)',
              color: 'var(--color-danger)',
            }}
          >
            <span className="font-medium">Все места заняты. Регистрация закрыта.</span>
          </div>
        )}
        {isFull && !isClosed && (
          <div
            className="mb-6 flex items-center gap-3 rounded-2xl px-4 py-3 text-sm reg-fade-up"
            style={{
              background: 'color-mix(in srgb, var(--color-warning) 10%, transparent)',
              border: '1px solid color-mix(in srgb, var(--color-warning) 32%, transparent)',
              color: 'var(--color-warning)',
            }}
          >
            <span className="font-medium">Все места заняты — вы сможете встать в лист ожидания</span>
          </div>
        )}

        {/* Main content: asymmetric 3 + 2 grid (useform registration signature layout) */}
        <div className={isEmbed ? 'space-y-5' : 'grid grid-cols-1 gap-6 lg:grid-cols-5 lg:gap-8 items-start'}>
          {/* Form column */}
          {!isClosed ? (
            <RegFormCard
              fields={fields}
              answers={answers}
              onAnswerChange={(fieldId, val) => setAnswers((prev) => ({ ...prev, [fieldId]: val }))}
              contactLastName={contactLastName}
              onLastNameChange={setContactLastName}
              contactFirstName={contactFirstName}
              onFirstNameChange={setContactFirstName}
              contactPatronymic={contactPatronymic}
              onPatronymicChange={setContactPatronymic}
              contactEmail={contactEmail}
              onEmailChange={setContactEmail}
              contactPhone={contactPhone}
              onPhoneChange={setContactPhone}
              privacyConsent={privacyConsent}
              onPrivacyConsentChange={setPrivacyConsent}
              fieldErrors={fieldErrors}
              isFull={isFull}
              submitting={submitting}
              onSubmit={handleSubmit}
              isEmbed={isEmbed}
            />
          ) : (
            <div className={isEmbed ? '' : 'lg:col-span-3'}>
              <div className="reg-card p-8 text-center space-y-2 reg-fade-up">
                <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">Приём заявок закрыт</h2>
                <p className="text-sm text-[var(--reg-text-soft)]">
                  {reg.closedMessage || 'Свободных мест больше нет.'}
                </p>
              </div>
            </div>
          )}

          {/* Event info sidebar (useform EventInfoCard) */}
          <RegEventSidebar
            reg={reg}
            allMedia={allMedia}
            activeMediaIdx={activeMediaIdx}
            onSelectMedia={setActiveMediaIdx}
            timeLeft={timeLeft}
            timerType={timerType}
            isEmbed={isEmbed}
          />
        </div>

        {/* Footer */}
        {!isEmbed ? (
          <footer className="mt-12 border-t border-[var(--reg-hairline)] pt-6 text-center space-y-2">
            <p className="text-xs text-[var(--reg-text-muted)]">
              Сделано в <span className="font-medium" style={{ color: 'var(--color-primary)' }}>NEXUS CRM</span>
            </p>
            <PrivacyFooter compact />
          </footer>
        ) : (
          <div className="mt-5 text-center">
            <p className="text-[11px] text-[var(--reg-text-muted)]">
              Powered by <span style={{ color: 'var(--color-primary)' }}>NEXUS CRM</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
