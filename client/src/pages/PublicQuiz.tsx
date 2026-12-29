import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import SmartImage from '../components/ui/SmartImage';
import { motion } from 'framer-motion';
import {
  Clock, CheckCircle2, XCircle, Share2, Check, Sparkles, User, ListChecks,
  ChevronLeft, Loader2, X, Trophy, CalendarDays,
} from 'lucide-react';
import PrivacyFooter from '../components/common/PrivacyFooter';
import { showToast } from '../components/ui/NexusModal';
import { isEmbedMode } from '../utils/embedUtils';

const api = {
  get: (slug: string) => fetch(`/api/quizzes/public/${slug}`).then((r) => r.json()),
  start: (slug: string, body: any) =>
    fetch(`/api/quizzes/public/${slug}/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json()),
  submit: (slug: string, body: any) =>
    fetch(`/api/quizzes/public/${slug}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json()),
  results: (slug: string) => fetch(`/api/quizzes/public/${slug}/results`).then((r) => r.json()),
};

function deviceId(): string {
  const K = 'nexus_quiz_device_id';
  let v = localStorage.getItem(K);
  if (!v) {
    v = (typeof crypto !== 'undefined' && crypto.randomUUID?.()) || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(K, v);
  }
  return v;
}

function activeSessionKey(slug: string): string {
  return `nexus_quiz_active_${slug}`;
}

function readActiveSession(slug: string): any | null {
  try {
    const raw = localStorage.getItem(activeSessionKey(slug));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.deviceId !== deviceId()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function clearActiveSession(slug: string): void {
  try {
    localStorage.removeItem(activeSessionKey(slug));
  } catch { /* ignore */ }
}

function fmtCountdownParts(ms: number) {
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return { days, hours, mins, secs };
}

function formatDurationHuman(ms: number) {
  const totalSec = Math.max(0, Math.round((ms || 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins > 0) return `${mins} мин ${secs} сек`;
  return `${secs} сек`;
}

function ButtonArrowIcon() {
  return (
    <span aria-hidden="true" className="reg-btn-arrow">
      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <path d="M2.5 7h9M8 3.5 11.5 7 8 10.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export default function PublicQuiz() {
  const { slug = '' } = useParams();
  const location = useLocation();
  const isEmbed = useMemo(
    () => isEmbedMode(location.pathname, location.search),
    [location.pathname, location.search]
  );

  const [quiz, setQuiz] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<'intro' | 'quiz' | 'done'>('intro');
  const [participantId, setParticipantId] = useState('');
  const [form, setForm] = useState({ lastName: '', firstName: '', patronymic: '', phone: '', email: '' });
  const [consent, setConsent] = useState(false);
  const [formErr, setFormErr] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [answers, setAnswers] = useState<Record<string, { answerText?: string; selectedOptionIds?: string[] }>>({});
  const [result, setResult] = useState<any>(null);
  const [left, setLeft] = useState(0);
  const [results, setResults] = useState<any[]>([]);
  const [step, setStep] = useState(0);
  const [zoom, setZoom] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const startRef = useRef<number>(0);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Mark <html> in embed mode
  useEffect(() => {
    if (!isEmbed || typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-nexus-reg-embed', '1');
    return () => {
      document.documentElement.removeAttribute('data-nexus-reg-embed');
    };
  }, [isEmbed]);

  // Notify parent website of height in iframe embed mode
  const sendEmbedHeight = useCallback(() => {
    if (!isEmbed || !slug || typeof window === 'undefined' || window.parent === window) return;
    const h = Math.ceil(document.documentElement.scrollHeight || document.body.scrollHeight);
    if (h > 0) {
      window.parent.postMessage({ type: 'nexus-quiz-resize', slug, height: h }, '*');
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
  }, [isEmbed, sendEmbedHeight, loading, phase, step, quiz, result, answers, formErr]);

  useEffect(() => {
    if (!slug) return;
    let alive = true;
    const saved = readActiveSession(slug);
    const qs = `?deviceId=${encodeURIComponent(deviceId())}${saved ? '&resume=1' : ''}`;
    api.get(`${slug}${qs}`).then((d) => {
      if (!alive) return;
      if (d.success && d.data) {
        setQuiz(d.data);
        if (d.data.alreadyParticipated) {
          clearActiveSession(slug);
        } else if (
          d.data.pendingParticipantId &&
          d.data.phase === 'open' &&
          Array.isArray(d.data.questions) &&
          d.data.questions.length > 0
        ) {
          setParticipantId(d.data.pendingParticipantId);
          if (saved?.form) {
            setForm((prev) => ({ ...prev, ...saved.form }));
          }
          if (saved?.answers && typeof saved.answers === 'object') {
            setAnswers(saved.answers);
          }
          if (typeof saved?.step === 'number' && saved.step >= 0) {
            setStep(Math.min(saved.step, d.data.questions.length - 1));
          }
          if (saved?.startedAt) {
            const startedMs = new Date(saved.startedAt).getTime();
            if (Number.isFinite(startedMs)) startRef.current = startedMs;
          }
          if (saved?.form?.lastName && saved?.form?.firstName) {
            setPhase('quiz');
          }
        }
        if (d.data.phase === 'finished') {
          api.results(slug).then((r) => { if (alive && r.success) setResults(r.data || []); }).catch(() => {});
        }
      } else {
        setError(d.error || 'Квиз не найден');
      }
    }).catch(() => { if (alive) setError('Ошибка сети'); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [slug]);

  useEffect(() => {
    if (!slug || phase !== 'quiz' || !participantId) return;
    try {
      localStorage.setItem(activeSessionKey(slug), JSON.stringify({
        participantId,
        startedAt: startRef.current ? new Date(startRef.current).toISOString() : new Date().toISOString(),
        deviceId: deviceId(),
        form,
        answers,
        step,
      }));
    } catch { /* quota */ }
  }, [slug, phase, participantId, form, answers, step]);

  useEffect(() => {
    if (!quiz?.startsAt) return;
    const ms0 = new Date(quiz.startsAt).getTime() - Date.now();
    if (ms0 > 0 && quiz.phase === 'upcoming') {
      setLeft(ms0);
      const t = setInterval(() => {
        const ms = new Date(quiz!.startsAt).getTime() - Date.now();
        setLeft(ms);
        if (ms <= 0) {
          clearInterval(t);
          setQuiz((q: any) => (q ? { ...q, phase: 'open' } : q));
          const saved = readActiveSession(slug);
          const qs = `?deviceId=${encodeURIComponent(deviceId())}${saved ? '&resume=1' : ''}`;
          api.get(`${slug}${qs}`).then((d) => { if (d.success && d.data) setQuiz(d.data); }).catch(() => {});
        }
      }, 1000);
      return () => clearInterval(t);
    }
    if (ms0 <= 0) {
      setQuiz((q: any) => (q && q.phase === 'upcoming' ? { ...q, phase: 'open' } : q));
    }
  }, [quiz?.startsAt, quiz?.phase, slug]);

  const handleShare = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const title = quiz?.title || 'Квиз';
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

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.lastName.trim()) errs.lastName = 'Введите фамилию';
    if (!form.firstName.trim()) errs.firstName = 'Введите имя';
    if (!consent) errs.consent = 'Необходимо согласие на обработку персональных данных';
    setFormErr(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const d = await api.start(slug, {
        lastName: form.lastName.trim(),
        firstName: form.firstName.trim(),
        patronymic: form.patronymic.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        consent: true,
        deviceId: deviceId(),
      });
      if (d.success && d.data?.participantId) {
        setParticipantId(d.data.participantId);
        startRef.current = d.data.startedAt ? new Date(d.data.startedAt).getTime() : Date.now();
        try {
          localStorage.setItem(activeSessionKey(slug), JSON.stringify({
            participantId: d.data.participantId,
            startedAt: new Date(startRef.current).toISOString(),
            deviceId: deviceId(),
            form: { lastName: form.lastName.trim(), firstName: form.firstName.trim(), patronymic: form.patronymic.trim(), phone: form.phone.trim(), email: form.email.trim() },
            answers,
            step: 0,
          }));
        } catch { /* quota */ }
        setPhase('quiz');
      } else if (d.error && /уже приняли участие/i.test(d.error)) {
        setQuiz((q: any) => (q ? { ...q, alreadyParticipated: true } : q));
      } else {
        showToast(d.error || 'Не удалось начать квиз', 'error');
      }
    } catch {
      showToast('Ошибка сети', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      const d = await api.submit(slug, {
        participantId: participantId || undefined,
        deviceId: deviceId(),
        ...form,
        consent: true,
        answers: (quiz.questions || []).map((q: any) => ({
          questionId: q.id,
          answerText: answers[q.id]?.answerText || '',
          selectedOptionIds: answers[q.id]?.selectedOptionIds || [],
        })),
      });
      if (d.success) {
        clearActiveSession(slug);
        setQuiz((q: any) => (q ? { ...q, alreadyParticipated: true, pendingParticipantId: '' } : q));
        setResult(d.data);
        setPhase('done');
        api.results(slug).then((r) => { if (r.success) setResults(r.data || []); });
      } else if (d.error && /уже приняли участие/i.test(d.error)) {
        clearActiveSession(slug);
        setQuiz((q: any) => (q ? { ...q, alreadyParticipated: true } : q));
        setPhase('intro');
      } else {
        showToast(d.error || 'Ошибка отправки', 'error');
      }
    } catch {
      showToast('Ошибка сети', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const wrapClass = `reg-scope ${isEmbed ? 'rounded-2xl' : 'min-h-screen'}`;
  const wrapStyle = isEmbed ? { background: 'var(--color-bg)' } : undefined;

  if (loading) {
    return (
      <div ref={rootRef} className={wrapClass} style={wrapStyle}>
        <div className={isEmbed ? 'p-3' : 'min-h-screen px-4 py-10'}>
          <div className="mx-auto max-w-3xl space-y-4 animate-pulse">
            <div className="h-28 rounded-[20px] bg-[color-mix(in_srgb,var(--color-text-primary)_6%,transparent)]" />
            <div className="h-80 rounded-[20px] bg-[color-mix(in_srgb,var(--color-text-primary)_4%,transparent)]" />
          </div>
        </div>
      </div>
    );
  }

  if (error && !quiz) {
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
                <XCircle className="h-6 w-6" style={{ color: 'var(--color-danger)' }} />
              </div>
              <p className="reg-caption mb-2" style={{ color: 'var(--color-danger)' }}>Ошибка</p>
              <h2 className="text-xl font-semibold text-[var(--color-text-primary)]">Квиз не найден</h2>
              <p className="mt-2 text-sm text-[var(--reg-text-soft)]">{error}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const upcoming = quiz?.phase === 'upcoming';
  const finished = quiz?.phase === 'finished';
  const questionsCount = quiz?.questionCount ?? quiz?.questions?.length ?? 0;
  const hasQuestions = Array.isArray(quiz?.questions) && quiz.questions.length > 0;
  const canResume = Boolean(quiz?.pendingParticipantId && hasQuestions);
  const countdown = fmtCountdownParts(left);

  return (
    <div
      ref={rootRef}
      className={`${wrapClass} ${isEmbed ? 'p-3 sm:p-5' : 'px-4 py-6 sm:px-6 sm:py-10'}`}
      style={wrapStyle}
    >
      {!isEmbed && <div className="reg-aura" aria-hidden="true" />}

      <div className={`relative z-10 mx-auto w-full ${isEmbed ? 'max-w-3xl' : 'max-w-3xl'}`}>
        {/* Hero header */}
        {phase === 'intro' && (
          <div className="reg-fade-up">
            {quiz?.imageUrl ? (
              <div className={isEmbed ? 'mb-4' : 'mb-6'}>
                <div
                  className={`relative w-full overflow-hidden rounded-[20px] border border-[var(--reg-hairline)] bg-black/20 cursor-zoom-in ${
                    isEmbed ? 'aspect-[21/9] max-h-[220px]' : 'aspect-[2/1] sm:aspect-[21/9]'
                  }`}
                  onClick={() => setZoom(quiz.imageUrl)}
                >
                  <SmartImage
                    loading="eager"
                    src={quiz.imageUrl}
                    alt={quiz.title || ''}
                    className="absolute inset-0 h-full w-full object-cover object-center"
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

            <div className={isEmbed ? 'pb-4' : 'pb-6 pt-1'}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="reg-badge reg-cut-sm">
                    <Sparkles className="h-3 w-3" />
                    {finished ? 'Квиз завершён' : upcoming ? 'Скоро старт' : 'Квиз открыт'}
                  </span>
                  {questionsCount > 0 && (
                    <span className="reg-inset inline-flex items-center gap-1.5 px-3 py-1 text-xs text-[var(--reg-text-muted)]">
                      <ListChecks className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
                      {questionsCount} вопр.
                    </span>
                  )}
                  {quiz?.organizer && (
                    <span className="reg-inset inline-flex items-center gap-1.5 px-3 py-1 text-xs text-[var(--reg-text-muted)]">
                      <User className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
                      {quiz.organizer}
                    </span>
                  )}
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
                  isEmbed ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-4xl'
                }`}
              >
                {quiz?.title}
              </h1>

              {quiz?.description && (
                <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[var(--reg-text-soft)] sm:text-base">
                  {quiz.description}
                </p>
              )}
            </div>
          </div>
        )}

        {/* FINISHED state */}
        {finished && (
          <div className="space-y-4 reg-fade-up">
            <div className="reg-shell">
              <div className="reg-core p-6 sm:p-8 text-center space-y-2">
                <div
                  className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full"
                  style={{ border: '1px solid var(--reg-hairline-strong)', background: 'var(--reg-inset-bg)' }}
                >
                  <Clock className="h-6 w-6 text-[var(--reg-text-muted)]" />
                </div>
                <p className="reg-caption">Мероприятие завершено</p>
                {quiz.afterEndText && (
                  <p className="mx-auto max-w-xl text-sm leading-relaxed text-[var(--reg-text-soft)]">
                    {quiz.afterEndText}
                  </p>
                )}
              </div>
            </div>
            {!quiz?.alreadyParticipated && results.length > 0 && (
              <ResultsTable results={results} />
            )}
          </div>
        )}

        {/* ALREADY PARTICIPATED state */}
        {!finished && quiz?.alreadyParticipated && (
          <div className="reg-shell reg-fade-up">
            <div className="reg-core p-6 sm:p-8 text-center space-y-3">
              <div
                className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl"
                style={{
                  background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)',
                  border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)',
                }}
              >
                <CheckCircle2 className="h-7 w-7" style={{ color: 'var(--color-primary)' }} />
              </div>
              <h2 className="text-lg sm:text-xl font-semibold text-[var(--color-primary)]">
                Вы уже приняли участие в этом квизе
              </h2>
              {quiz.pendingParticipantId && hasQuestions ? (
                <>
                  <p className="text-sm text-[var(--reg-text-soft)]">Вы начали прохождение, но ещё не завершили квиз.</p>
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await api.get(`${slug}?deviceId=${encodeURIComponent(deviceId())}&resume=1`);
                      if (r.success && r.data?.pendingParticipantId) {
                        setQuiz(r.data);
                        setParticipantId(r.data.pendingParticipantId);
                        setStep(0);
                        setPhase('quiz');
                      }
                    }}
                    className="reg-btn-primary w-full mt-2"
                  >
                    <span>Продолжить квиз</span>
                    <ButtonArrowIcon />
                  </button>
                </>
              ) : (
                <p className="text-sm text-[var(--reg-text-soft)]">Повторное прохождение с этого устройства недоступно.</p>
              )}
              {quiz.afterEndText && <p className="text-sm text-[var(--reg-text-muted)]">{quiz.afterEndText}</p>}
            </div>
          </div>
        )}

        {/* UPCOMING countdown state */}
        {!quiz?.alreadyParticipated && !finished && upcoming && (
          <div className="reg-shell reg-fade-up">
            <div className="reg-core relative overflow-hidden p-6 sm:p-10 text-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background: 'radial-gradient(ellipse at top, color-mix(in srgb, var(--color-primary) 16%, transparent), transparent 62%)',
                }}
              />
              <div className="relative">
                <p className="reg-caption mb-4 tracking-[0.18em]" style={{ color: 'var(--color-primary)' }}>
                  До старта квиза
                </p>
                <div className={`mx-auto grid max-w-lg gap-3 ${isEmbed ? 'grid-cols-4 gap-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
                  {[
                    { v: String(countdown.days), l: 'дней' },
                    { v: String(countdown.hours).padStart(2, '0'), l: 'часов' },
                    { v: String(countdown.mins).padStart(2, '0'), l: 'минут' },
                    { v: String(countdown.secs).padStart(2, '0'), l: 'секунд' },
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
                {quiz.startsAt && (
                  <p className="mt-5 inline-flex items-center gap-2 text-xs text-[var(--reg-text-muted)]">
                    <CalendarDays className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
                    Старт: {new Date(quiz.startsAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

            {!quiz?.alreadyParticipated && quiz?.phase === 'open' && !hasQuestions && (
              <div className="reg-shell reg-fade-up">
                <div className="reg-core p-6 sm:p-8 text-center space-y-2">
                  <div
                    className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full"
                    style={{ border: '1px solid var(--reg-hairline-strong)', background: 'var(--reg-inset-bg)' }}
                  >
                    <ListChecks className="h-6 w-6 text-[var(--reg-text-muted)]" />
                  </div>
                  <p className="reg-caption">В квизе пока нет вопросов</p>
                  <p className="text-sm text-[var(--reg-text-soft)]">Организатор ещё не добавил вопросы. Загляните позже.</p>
                </div>
              </div>
            )}

            {!quiz?.alreadyParticipated && quiz?.phase === 'open' && hasQuestions && canResume && !form.lastName && !form.firstName && (
              <div className="reg-card p-5 sm:p-8 reg-fade-up space-y-4 text-center">
                <h2 className="text-lg sm:text-xl font-semibold text-[var(--color-text-primary)]">
                  Вы начали проходить этот квиз
                </h2>
                <p className="text-sm text-[var(--reg-text-soft)]">
                  Нажмите кнопку ниже, чтобы продолжить с того места, где остановились.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setParticipantId(quiz.pendingParticipantId);
                    setStep(0);
                    setPhase('quiz');
                  }}
                  className="reg-btn-primary w-full"
                >
                  <span>Продолжить квиз</span>
                  <ButtonArrowIcon />
                </button>
              </div>
            )}

            {/* INTRO — participant form */}
            {!quiz?.alreadyParticipated && !upcoming && !finished && hasQuestions && !(canResume && !form.lastName && !form.firstName) && phase === 'intro' && (
          <div className={`reg-card ${isEmbed ? 'p-4 sm:p-6' : 'p-5 sm:p-8'} reg-fade-up reg-fade-2`}>
            <div className="mb-5">
              <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
                Анкета участника
              </h2>
              <p className="mt-1 text-xs text-[var(--reg-text-muted)]">
                Заполните данные перед началом прохождения квиза
              </p>
            </div>

            <form noValidate onSubmit={start} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="space-y-1.5 sm:col-span-6">
                  <label htmlFor="quiz-lastname" className="reg-label">
                    Фамилия<span className="reg-required">*</span>
                  </label>
                  <input
                    id="quiz-lastname"
                    autoComplete="family-name"
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    placeholder="Иванов"
                    className={`reg-field ${formErr.lastName ? 'has-error' : ''}`}
                  />
                  {formErr.lastName && <p className="text-xs text-[var(--color-danger)]">{formErr.lastName}</p>}
                </div>

                <div className="space-y-1.5 sm:col-span-6">
                  <label htmlFor="quiz-firstname" className="reg-label">
                    Имя<span className="reg-required">*</span>
                  </label>
                  <input
                    id="quiz-firstname"
                    autoComplete="given-name"
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    placeholder="Иван"
                    className={`reg-field ${formErr.firstName ? 'has-error' : ''}`}
                  />
                  {formErr.firstName && <p className="text-xs text-[var(--color-danger)]">{formErr.firstName}</p>}
                </div>

                <div className="space-y-1.5 sm:col-span-12">
                  <label htmlFor="quiz-patronymic" className="reg-label">
                    Отчество <span className="text-xs font-normal text-[var(--reg-text-muted)]">(необязательно)</span>
                  </label>
                  <input
                    id="quiz-patronymic"
                    autoComplete="additional-name"
                    value={form.patronymic}
                    onChange={(e) => setForm({ ...form, patronymic: e.target.value })}
                    placeholder="Иванович"
                    className="reg-field"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-[var(--reg-hairline)] pt-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="quiz-phone" className="reg-label">Телефон</label>
                  <input
                    id="quiz-phone"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+7 (999) 123-45-67"
                    className="reg-field"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="quiz-email" className="reg-label">E-mail</label>
                  <input
                    id="quiz-email"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="name@example.com"
                    className="reg-field"
                  />
                </div>
              </div>

              {/* Privacy consent */}
              <div className="border-t border-[var(--reg-hairline)] pt-5">
                <div
                  className="rounded-xl border px-4 py-3.5 transition-colors"
                  style={{
                    borderColor: formErr.consent
                      ? 'color-mix(in srgb, var(--color-danger) 55%, transparent)'
                      : consent
                      ? 'color-mix(in srgb, var(--color-primary) 36%, transparent)'
                      : 'var(--reg-hairline)',
                    background: consent
                      ? 'color-mix(in srgb, var(--color-primary) 5%, transparent)'
                      : 'var(--reg-inset-bg)',
                  }}
                >
                  <label className="flex cursor-pointer items-start gap-3 select-none">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="sr-only"
                    />
                    <span className={`reg-checkmark mt-0.5 ${consent ? 'is-checked' : ''}`}>
                      {consent && (
                        <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                          <path d="M2.5 7.2 5.6 10.2 11.5 3.8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                    <span className="text-xs leading-relaxed text-[var(--reg-text-soft)]">
                      Согласен(на) на обработку персональных данных в соответствии с{' '}
                      <a
                        href="/privacy-policy.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="font-medium underline underline-offset-2 hover:opacity-80"
                        style={{ color: 'var(--color-primary)' }}
                      >
                        политикой конфиденциальности
                      </a>{' '}
                      (152-ФЗ).
                    </span>
                  </label>
                </div>
                {formErr.consent && <p className="mt-1.5 text-xs text-[var(--color-danger)]">{formErr.consent}</p>}
              </div>

              <div className="space-y-2 pt-1">
                <button type="submit" disabled={submitting || !hasQuestions} className="reg-btn-primary w-full">
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Запуск…</span>
                    </>
                  ) : (
                    <>
                      <span>Начать квиз</span>
                      <ButtonArrowIcon />
                    </>
                  )}
                </button>
                <p className="text-center text-xs text-[var(--reg-text-muted)]">
                  Результат фиксируется после завершения всех вопросов
                </p>
              </div>
            </form>
          </div>
        )}

        {/* QUIZ IN PROGRESS — step-by-step */}
        {!quiz?.alreadyParticipated && phase === 'quiz' && quiz?.questions?.length > 0 && (() => {
          const total = quiz.questions.length;
          const qi = Math.min(step, total - 1);
          const q = quiz.questions[qi];
          const pct = Math.round(((qi + 1) / total) * 100);
          return (
            <div className="space-y-4 reg-fade-up">
              {/* Progress bar */}
              <div className="reg-card px-5 py-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--color-text-primary)]">
                    Вопрос <span className="font-mono" style={{ color: 'var(--color-primary)' }}>{qi + 1}</span> из{' '}
                    <span className="font-mono">{total}</span>
                  </span>
                  <span className="text-[var(--reg-text-muted)]">
                    {form.lastName} {form.firstName}
                  </span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)]">
                  <div
                    className="h-full rounded-full transition-[width] duration-400"
                    style={{ width: `${pct}%`, background: 'linear-gradient(90deg, var(--color-primary), var(--color-accent))' }}
                  />
                </div>
              </div>

              {/* Question card */}
              <div className={`reg-card ${isEmbed ? 'p-4 sm:p-6' : 'p-5 sm:p-7'} space-y-5`}>
                <div className="space-y-2">
                  <h2 className="text-lg sm:text-xl font-semibold leading-snug tracking-[-0.015em] text-[var(--color-text-primary)]">
                    {q.text}
                  </h2>
                  {q.comment && (
                    <p className="text-xs leading-relaxed text-[var(--reg-text-muted)]">{q.comment}</p>
                  )}
                </div>

                {q.imageUrl && (
                  <div className="overflow-hidden rounded-xl border border-[var(--reg-hairline)] bg-black/20 cursor-zoom-in" onClick={() => setZoom(q.imageUrl)}>
                    <SmartImage loading="lazy" src={q.imageUrl} alt="" className="w-full max-h-72 object-contain" />
                  </div>
                )}
                {q.videoUrl && (
                  <video src={q.videoUrl} controls className="w-full max-h-72 rounded-xl" playsInline />
                )}
                {q.audioUrl && (
                  <audio src={q.audioUrl} controls className="w-full" />
                )}

                {q.type === 'open' ? (
                  <textarea
                    value={answers[q.id]?.answerText || ''}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: { ...answers[q.id], answerText: e.target.value } })}
                    rows={4}
                    placeholder="Введите ваш ответ…"
                    className="reg-field resize-y min-h-[110px]"
                  />
                ) : (
                  <div className="space-y-2.5">
                    {(q.options || []).map((o: any) => {
                      const sel = answers[q.id]?.selectedOptionIds || [];
                      const on = sel.includes(o.id);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => {
                            const next = on ? sel.filter((x) => x !== o.id) : [...sel, o.id];
                            setAnswers({ ...answers, [q.id]: { ...answers[q.id], selectedOptionIds: next } });
                          }}
                          className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-left transition-all"
                          style={{
                            background: on ? 'color-mix(in srgb, var(--color-primary) 8%, transparent)' : 'var(--reg-inset-bg)',
                            border: on ? '1px solid color-mix(in srgb, var(--color-primary) 42%, transparent)' : '1px solid var(--reg-hairline)',
                          }}
                        >
                          <span
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors"
                            style={{
                              borderColor: on ? 'var(--color-primary)' : 'var(--reg-hairline-strong)',
                              background: on ? 'var(--color-primary)' : 'transparent',
                              color: 'var(--reg-on-primary, #000)',
                            }}
                          >
                            {on && (
                              <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                                <path d="M2.5 7.2 5.6 10.2 11.5 3.8" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            )}
                          </span>
                          <span className="flex-1 text-sm font-medium text-[var(--color-text-primary)]">{o.text}</span>
                          {o.imageUrl && (
                            <SmartImage
                              loading="lazy"
                              src={o.imageUrl}
                              alt=""
                              className="h-12 w-12 rounded-lg object-cover cursor-zoom-in shrink-0"
                              onClick={(e) => { e.stopPropagation(); setZoom(o.imageUrl); }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Navigation buttons */}
              <div className="flex items-center gap-3">
                {qi > 0 && (
                  <button
                    type="button"
                    onClick={() => setStep((s) => Math.max(0, s - 1))}
                    className="reg-btn-outline min-h-[48px] flex-1"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Назад</span>
                  </button>
                )}
                {qi < total - 1 ? (
                  <button
                    type="button"
                    onClick={() => setStep((s) => Math.min(total - 1, s + 1))}
                    className="reg-btn-primary flex-1"
                  >
                    <span>Далее</span>
                    <ButtonArrowIcon />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={submit}
                    disabled={submitting}
                    className="reg-btn-primary flex-1"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Отправка…</span>
                      </>
                    ) : (
                      <>
                        <span>Завершить квиз</span>
                        <ButtonArrowIcon />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* DONE state */}
        {!quiz?.alreadyParticipated && phase === 'done' && result && (
          <div className="space-y-4 reg-fade-up">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.32, 0.72, 0, 1] }}
              className="reg-shell"
            >
              <div className="reg-core relative overflow-hidden p-6 sm:p-10 text-center space-y-4">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: 'radial-gradient(ellipse at top, color-mix(in srgb, var(--color-primary) 16%, transparent), transparent 62%)',
                  }}
                />
                <div className="relative space-y-4">
                  <div
                    className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl"
                    style={{
                      background: 'color-mix(in srgb, var(--color-primary) 15%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--color-primary) 32%, transparent)',
                      boxShadow: '0 0 28px var(--color-glow)',
                    }}
                  >
                    <CheckCircle2 className="h-7 w-7" style={{ color: 'var(--color-primary)' }} />
                  </div>
                  <p className="reg-caption" style={{ color: 'var(--color-primary)' }}>
                    Квиз завершён
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[var(--color-text-primary)]">
                    {result.totalPoints > 0 ? `${result.score} / ${result.totalPoints} баллов` : formatDurationHuman(result.durationMs || 0)}
                  </h2>
                  <p className="text-sm text-[var(--reg-text-soft)]">
                    {result.totalPoints > 0
                      ? `Время прохождения: ${formatDurationHuman(result.durationMs || 0)}`
                      : 'Вы ответили на все вопросы квиза.'}
                  </p>
                  {quiz.afterEndText && (
                    <p className="mx-auto max-w-md text-sm text-[var(--reg-text-muted)] pt-2">{quiz.afterEndText}</p>
                  )}
                </div>
              </div>
            </motion.div>

            {results.length > 0 && <ResultsTable results={results} highlight={result.participantId} />}
          </div>
        )}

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

      {/* Image lightbox */}
      {zoom && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.9)' }}
          onClick={() => setZoom(null)}
        >
          <SmartImage
            src={zoom}
            alt=""
            className="max-w-[92vw] max-h-[88vh] object-contain rounded-xl cursor-zoom-out"
            onClick={(e) => { e.stopPropagation(); setZoom(null); }}
          />
          <button
            type="button"
            onClick={() => setZoom(null)}
            aria-label="Закрыть"
            className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}

function ResultsTable({ results, highlight }: { results: any[]; highlight?: string }) {
  if (!results?.length) return null;
  return (
    <div className="reg-card p-5 sm:p-6 space-y-3">
      <h3 className="flex items-center gap-2 reg-caption">
        <Trophy className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
        Рейтинг участников
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <tbody>
            {results.slice(0, 15).map((r, i) => {
              const isMe = r.id === highlight;
              return (
                <tr
                  key={r.id}
                  className="border-t border-[var(--reg-hairline)] first:border-t-0"
                  style={isMe ? { background: 'color-mix(in srgb, var(--color-primary) 8%, transparent)' } : undefined}
                >
                  <td className="py-2.5 pr-3 font-mono font-bold w-10" style={{ color: i < 3 ? 'var(--color-primary)' : 'var(--reg-text-muted)' }}>
                    {i + 1}
                  </td>
                  <td className="py-2.5 text-[var(--color-text-primary)] truncate">
                    {[r.lastName, r.firstName, r.patronymic].filter(Boolean).join(' ') || 'Участник'}
                    {isMe && (
                      <span className="ml-2 text-[10px] font-semibold uppercase" style={{ color: 'var(--color-primary)' }}>
                        вы
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 text-right font-mono font-semibold tabular-nums" style={{ color: 'var(--color-primary)' }}>
                    {r.score}/{r.totalPoints}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono text-xs text-[var(--reg-text-muted)] tabular-nums">
                    {Math.round((r.durationMs || 0) / 1000)}с
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
