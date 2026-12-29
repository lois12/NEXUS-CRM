import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { Wrench, Clock, CheckCircle2, Share2, Check, Sparkles, ListChecks, Shield } from 'lucide-react';
import SurveyFillForm from '../components/surveys/SurveyFillForm';
import PrivacyFooter from '../components/common/PrivacyFooter';
import { publicSurveyApi, type Survey, type SurveyQuestion } from '../services/surveyApi';
import { isEmbedMode } from '../utils/embedUtils';

type PubMode = 'open' | 'scheduled' | 'completed';

interface PubData extends Survey {
  questions: SurveyQuestion[];
  mode?: PubMode;
  opensAt?: string | null;
}

/** Public survey page /opros/:slug, /survey/:slug, /embed/opros/:slug (useform design, NEXUS colors) */
export default function PublicSurvey() {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const isEmbed = useMemo(
    () => isEmbedMode(location.pathname, location.search),
    [location.pathname, location.search]
  );

  const [survey, setSurvey] = useState<PubData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [copiedShare, setCopiedShare] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Mark <html> in embed mode so body has zero safe-area padding and transparent outer shell
  useEffect(() => {
    if (!isEmbed || typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-nexus-reg-embed', '1');
    return () => {
      document.documentElement.removeAttribute('data-nexus-reg-embed');
    };
  }, [isEmbed]);

  // Notify parent website of content height in iframe embed mode
  const sendEmbedHeight = useCallback(() => {
    if (!isEmbed || !slug || typeof window === 'undefined' || window.parent === window) return;
    const h = Math.ceil(document.documentElement.scrollHeight || document.body.scrollHeight);
    if (h > 0) {
      window.parent.postMessage({ type: 'nexus-survey-resize', slug, height: h }, '*');
    }
  }, [isEmbed, slug]);

  useEffect(() => {
    if (!isEmbed) return;
    sendEmbedHeight();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sendEmbedHeight) : null;
    if (ro && rootRef.current) ro.observe(rootRef.current);
    window.addEventListener('resize', sendEmbedHeight);
    const t1 = window.setTimeout(sendEmbedHeight, 250);
    const t2 = window.setTimeout(sendEmbedHeight, 800);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', sendEmbedHeight);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isEmbed, sendEmbedHeight, loading, survey]);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await publicSurveyApi.getBySlug(slug);
        if (cancelled) return;
        if (res?.success) setSurvey(res.data);
        else setError(res?.error || 'Опрос не найден');
      } catch (e: any) {
        if (!cancelled) setError(e?.response?.data?.error || e?.message || 'Опрос не найден');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [slug]);

  // Tick every second when survey is scheduled with opensAt
  useEffect(() => {
    if (survey?.mode !== 'scheduled' || !survey.opensAt) return;
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [survey?.mode, survey?.opensAt]);

  // Auto-transition scheduled survey to live form once opensAt is reached
  const refetchedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!slug || survey?.mode !== 'scheduled' || !survey.opensAt) return;
    const opensMs = Date.parse(survey.opensAt);
    if (Number.isNaN(opensMs) || nowTick < opensMs) return;
    const guardKey = `${slug}:${survey.opensAt}`;
    if (refetchedForRef.current === guardKey) return;
    refetchedForRef.current = guardKey;
    let cancelled = false;
    publicSurveyApi.getBySlug(slug).then((res) => {
      if (cancelled) return;
      if (res?.success && res.data) setSurvey(res.data);
    }).catch(() => {
      refetchedForRef.current = null;
    });
    return () => { cancelled = true; };
  }, [slug, survey?.mode, survey?.opensAt, nowTick]);

  const handleShare = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const title = survey?.name || 'Опрос';
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch { /* fallback */ }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2200);
    }
  };

  const wrapClass = `reg-scope ${isEmbed ? 'rounded-2xl' : 'min-h-screen'}`;
  const wrapStyle = isEmbed ? { background: 'var(--color-bg)' } : undefined;

  if (loading) {
    return (
      <div ref={rootRef} className={wrapClass} style={wrapStyle}>
        <div className={isEmbed ? 'p-3' : 'min-h-screen px-4 py-10'}>
          <div className="mx-auto max-w-5xl space-y-5 animate-pulse">
            <div className="h-8 w-48 rounded-xl bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)]" />
            <div className="grid gap-6 lg:grid-cols-5">
              <div className="lg:col-span-3 h-80 rounded-[20px] bg-[color-mix(in_srgb,var(--color-text-primary)_5%,transparent)]" />
              {!isEmbed && <div className="lg:col-span-2 h-48 rounded-[20px] bg-[color-mix(in_srgb,var(--color-text-primary)_4%,transparent)]" />}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !survey) {
    return (
      <div ref={rootRef} className={wrapClass} style={wrapStyle}>
        <div className={`relative flex items-center justify-center ${isEmbed ? 'p-3' : 'min-h-screen p-4'}`}>
          {!isEmbed && <div className="reg-aura" aria-hidden="true" />}
          <div className="reg-shell w-full max-w-md reg-fade-up">
            <div className="reg-core px-6 py-8 text-center sm:px-8 sm:py-10">
              <div
                className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
                style={{
                  background: 'color-mix(in srgb, var(--color-danger) 12%, transparent)',
                  border: '1px solid color-mix(in srgb, var(--color-danger) 28%, transparent)',
                }}
              >
                <Wrench className="h-6 w-6" style={{ color: 'var(--color-danger)' }} />
              </div>
              <p className="reg-caption mb-2" style={{ color: 'var(--color-danger)' }}>Ошибка</p>
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
                Опрос не найден
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--reg-text-soft)]">
                {error || 'Проверьте правильность ссылки или обратитесь к организатору.'}
              </p>
              {!isEmbed && (
                <div className="mt-5">
                  <Link to="/" className="reg-btn-outline inline-flex text-xs no-underline">
                    На главную
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const mode: PubMode = survey.mode || 'open';

  if (mode === 'scheduled') {
    const targetMs = survey.opensAt ? new Date(survey.opensAt).getTime() - nowTick : 0;
    const hasCountdown = Boolean(survey.opensAt && !Number.isNaN(targetMs) && targetMs > 0);
    const days = Math.floor(targetMs / 86400000);
    const hours = Math.floor((targetMs % 86400000) / 3600000);
    const mins = Math.floor((targetMs % 3600000) / 60000);
    const secs = Math.floor((targetMs % 60000) / 1000);

    return (
      <div ref={rootRef} className={wrapClass} style={wrapStyle}>
        <div className={`relative flex items-center justify-center ${isEmbed ? 'p-3' : 'min-h-screen p-4 sm:p-8'}`}>
          {!isEmbed && <div className="reg-aura" aria-hidden="true" />}
          <div className="reg-shell w-full max-w-3xl reg-fade-up">
            <div className="reg-core relative overflow-hidden px-6 py-10 text-center sm:px-12 sm:py-14">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background: 'radial-gradient(ellipse at top, color-mix(in srgb, var(--color-primary) 16%, transparent), transparent 62%)',
                }}
              />
              <div className="relative">
                <p className="reg-caption mb-3 tracking-[0.18em]" style={{ color: 'var(--color-primary)' }}>
                  Скоро открытие
                </p>
                <h1 className="text-2xl font-bold tracking-[-0.025em] break-words text-[var(--color-text-primary)] sm:text-4xl">
                  {survey.name}
                </h1>
                {survey.description && (
                  <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[var(--reg-text-soft)] sm:text-base">
                    {survey.description}
                  </p>
                )}

                {hasCountdown ? (
                  <div className="mt-9">
                    <p className="reg-caption mb-4 tracking-[0.16em]">Опрос откроется через</p>
                    <div className={`mx-auto grid max-w-lg gap-3 ${isEmbed ? 'grid-cols-4 gap-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
                      {[
                        { v: String(days), l: 'дней' },
                        { v: String(hours).padStart(2, '0'), l: 'часов' },
                        { v: String(mins).padStart(2, '0'), l: 'минут' },
                        { v: String(secs).padStart(2, '0'), l: 'секунд' },
                      ].map((u) => (
                        <div key={u.l} className="reg-inset rounded-2xl px-2 py-4 text-center">
                          <div className="font-mono text-2xl sm:text-4xl font-bold leading-none tabular-nums text-[var(--color-text-primary)]">
                            {u.v}
                          </div>
                          <div className="mt-2 text-[10px] sm:text-[11px] uppercase tracking-wider text-[var(--reg-text-muted)]">
                            {u.l}
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="mt-5 text-xs text-[var(--reg-text-muted)]">
                      Старт: {new Date(survey.opensAt!).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                ) : (
                  <div className="reg-inset mx-auto mt-7 inline-flex items-center gap-2.5 px-4 py-3 text-sm text-[var(--reg-text-soft)]">
                    <Clock className="h-4 w-4" style={{ color: 'var(--color-primary)' }} />
                    <span>
                      Приём ответов откроется{' '}
                      {survey.opensAt
                        ? new Date(survey.opensAt).toLocaleString('ru-RU', { day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' })
                        : 'позже'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'completed') {
    return (
      <div ref={rootRef} className={wrapClass} style={wrapStyle}>
        <div className={`relative flex items-center justify-center ${isEmbed ? 'p-3' : 'min-h-screen p-4 sm:p-8'}`}>
          {!isEmbed && <div className="reg-aura" aria-hidden="true" />}
          <div className="reg-shell w-full max-w-3xl reg-fade-up">
            <div className="reg-core relative overflow-hidden px-6 py-10 text-center sm:px-12 sm:py-14 space-y-4">
              <div
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
                style={{ border: '1px solid var(--reg-hairline-strong)', background: 'var(--reg-inset-bg)' }}
              >
                <CheckCircle2 className="h-6 w-6" style={{ color: 'var(--color-primary)' }} />
              </div>
              <p className="reg-caption tracking-[0.18em]">Опрос завершён</p>
              <h1 className="text-2xl font-bold tracking-[-0.025em] break-words text-[var(--color-text-primary)] sm:text-4xl">
                {survey.name}
              </h1>
              <p className="mx-auto max-w-xl text-sm leading-relaxed text-[var(--reg-text-soft)] sm:text-base">
                {survey.thanksText || 'Спасибо всем, кто принял участие.'}
              </p>
              {survey.thanksRedirectUrl && (
                <div className="pt-3">
                  <a
                    href={survey.thanksRedirectUrl}
                    target={isEmbed ? '_blank' : undefined}
                    rel={isEmbed ? 'noopener noreferrer' : undefined}
                    className="reg-btn-primary inline-flex no-underline"
                  >
                    Перейти на сайт
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`${wrapClass} ${isEmbed ? 'p-3 sm:p-5' : 'px-4 py-6 sm:px-6 sm:py-10'}`}
      style={wrapStyle}
    >
      {!isEmbed && <div className="reg-aura" aria-hidden="true" />}

      <div className={`relative z-10 mx-auto w-full ${isEmbed ? 'max-w-3xl' : 'max-w-5xl'}`}>
        {/* Hero header (useform pattern) */}
        <div className="reg-fade-up">
          {survey.imageUrl ? (
            <div className={isEmbed ? 'mb-4' : 'mb-6'}>
              <div
                className={`relative w-full overflow-hidden rounded-[20px] border border-[var(--reg-hairline)] bg-black/20 ${
                  isEmbed ? 'aspect-[21/9] max-h-[220px]' : 'aspect-[2/1] sm:aspect-[21/9]'
                }`}
              >
                <img
                  src={survey.imageUrl}
                  alt={survey.name}
                  draggable={false}
                  className="absolute inset-0 h-full w-full object-cover object-center select-none"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[var(--color-bg)]/85 to-transparent" />
              </div>
            </div>
          ) : !isEmbed ? (
            <div
              aria-hidden="true"
              className="pointer-events-none -mx-4 -mt-4 h-24 bg-gradient-to-br from-[color-mix(in_srgb,var(--color-primary)_12%,transparent)] via-[color-mix(in_srgb,var(--color-accent)_6%,transparent)] to-transparent sm:h-28"
            />
          ) : null}

          <div className={`${isEmbed ? 'pb-4' : 'pb-6 pt-1'}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="reg-badge reg-cut-sm">
                  <Sparkles className="h-3 w-3" />
                  {survey.isAnonymous ? 'Анонимный опрос' : 'Опрос'}
                </span>
                <span className="reg-inset inline-flex items-center gap-1.5 px-3 py-1 text-xs text-[var(--reg-text-muted)]">
                  <ListChecks className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
                  {(survey.questions || []).length} вопр.
                </span>
                <span className="reg-inset inline-flex items-center gap-1.5 px-3 py-1 text-xs text-[var(--reg-text-muted)]">
                  <Shield className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
                  1 ответ
                </span>
              </div>

              {!isEmbed && (
                <button
                  type="button"
                  onClick={handleShare}
                  className="reg-btn-outline min-h-[40px] px-3.5 py-2 text-xs"
                >
                  {copiedShare ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                      <span className="text-[var(--color-primary)]">Ссылка скопирована</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Поделиться</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <h1
              className={`font-bold tracking-[-0.025em] leading-[1.12] break-words text-[var(--color-text-primary)] ${
                isEmbed ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-4xl lg:text-[2.5rem]'
              }`}
            >
              {survey.name}
            </h1>

            {survey.description && (
              <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[var(--reg-text-soft)] sm:text-base">
                {survey.description}
              </p>
            )}
          </div>
        </div>

        {/* Form */}
        <SurveyFillForm
          survey={survey}
          slug={slug!}
          isEmbed={isEmbed}
          onStateChange={sendEmbedHeight}
        />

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
