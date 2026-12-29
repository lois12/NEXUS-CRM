import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, ListChecks, Shield } from 'lucide-react';
import SurveyConsent from './SurveyConsent';
import { publicSurveyApi, getSurveyDeviceId, type Survey, type SurveyQuestion } from '../../services/surveyApi';
import { showToast } from '../ui/NexusModal';

interface Props {
  survey: Survey & { questions: SurveyQuestion[] };
  slug: string;
  isEmbed?: boolean;
  onStateChange?: () => void;
}

const DEFAULT_THANKS = 'Спасибо что уделили время и прошли опрос, Ваше мнение важно для нас';
const DEFAULT_THANKS_URL = 'https://visit-norilsk.ru';

function sanitizeRedirectUrl(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || (s.startsWith('/') && !s.startsWith('//'))) return s;
  return '';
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

/** Public survey fill form (useform design, NEXUS CRM colors, iframe-safe) */
export default function SurveyFillForm({ survey, slug, isEmbed = false, onStateChange }: Props) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ privacy?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(5);
  const isAnon = !!survey.isAnonymous;
  const thanksText = survey.thanksText || DEFAULT_THANKS;
  const thanksUrl = sanitizeRedirectUrl(survey.thanksRedirectUrl) || sanitizeRedirectUrl(DEFAULT_THANKS_URL);
  const questions = survey.questions || [];
  const draftKey = `survey_draft_${slug}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d?.answers && typeof d.answers === 'object' && !Array.isArray(d.answers)) {
        const validIds = new Set(questions.map((q) => q.id).filter(Boolean));
        const questionById = new Map(questions.filter((q) => q.id).map((q) => [q.id!, q]));
        const sanitized: Record<string, string> = {};
        for (const [qid, val] of Object.entries(d.answers)) {
          if (!validIds.has(qid) || typeof val !== 'string') continue;
          const q = questionById.get(qid);
          if (!q) continue;
          if (q.type === 'choice') {
            const opts = Array.isArray(q.options) ? q.options : [];
            if (!opts.includes(val)) continue;
          }
          sanitized[qid] = val;
        }
        setAnswers(sanitized);
      }
      if (d?.contactName) setContactName(d.contactName);
      if (d?.contactPhone) setContactPhone(d.contactPhone);
      if (d?.contactEmail) setContactEmail(d.contactEmail);
      if (d?.consent) setConsent(!!d.consent);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, survey.questions]);

  useEffect(() => {
    if (done) {
      localStorage.removeItem(draftKey);
      return;
    }
    try {
      localStorage.setItem(draftKey, JSON.stringify({
        answers, contactName, contactPhone, contactEmail, consent,
      }));
    } catch { /* quota */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, contactName, contactPhone, contactEmail, consent, done, draftKey]);

  // Notify parent iframe when state/answers change height
  useEffect(() => {
    onStateChange?.();
  }, [done, answers, consent, errors, onStateChange]);

  const answeredCount = questions.filter((q) => (answers[q.id || ''] || '').trim()).length;
  const progress = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;

  // After submit: 5s then redirect (skipped in iframe embed mode so external site isn't hijacked)
  useEffect(() => {
    if (!done || isEmbed) return;
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(t);
          if (thanksUrl) window.location.href = thanksUrl;
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [done, thanksUrl, isEmbed]);

  const setAns = (qid: string, v: string) => setAnswers((a) => ({ ...a, [qid]: v }));

  const validate = () => {
    const err: { privacy?: string } = {};
    if (!isAnon) {
      if (!contactName.trim() || !contactPhone.trim() || !contactEmail.trim()) {
        showToast('Заполните ФИО, телефон и email', 'error');
        return false;
      }
    }
    if (!consent) {
      err.privacy = 'Необходимо согласие на обработку персональных данных';
      setErrors(err);
      return false;
    }
    for (const q of questions) {
      if (q.required && !(answers[q.id!] || '').trim()) {
        showToast(`Ответьте на вопрос: ${q.title}`, 'error');
        return false;
      }
    }
    setErrors({});
    return true;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      await publicSurveyApi.submit(slug, {
        deviceId: getSurveyDeviceId(),
        contactName: isAnon ? '' : contactName.trim(),
        contactPhone: isAnon ? '' : contactPhone.trim(),
        contactEmail: isAnon ? '' : contactEmail.trim(),
        answers,
        consent: true,
      });
      setDone(true);
    } catch (err: any) {
      showToast(err?.response?.data?.error || err?.message || 'Ошибка отправки', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="reg-shell w-full reg-fade-up">
        <div className="reg-core relative overflow-hidden px-6 py-10 text-center sm:px-10 sm:py-12 space-y-4">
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
              Ответ принят
            </p>
            <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[var(--color-text-primary)]">
              Спасибо за участие!
            </h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-[var(--reg-text-soft)]">
              {thanksText}
            </p>
            {thanksUrl && (
              <div className="pt-3 space-y-3">
                {!isEmbed && (
                  <p className="text-xs text-[var(--reg-text-muted)]">
                    Переход через {secondsLeft} сек. → {thanksUrl}
                  </p>
                )}
                <a
                  href={thanksUrl}
                  target={isEmbed ? '_blank' : undefined}
                  rel={isEmbed ? 'noopener noreferrer' : undefined}
                  className="reg-btn-primary inline-flex no-underline"
                >
                  <span>Перейти на сайт</span>
                  <ButtonArrowIcon />
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={isEmbed ? 'w-full space-y-4' : 'grid grid-cols-1 gap-6 lg:grid-cols-5 lg:gap-8 items-start'}>
      {/* Main form card */}
      <div className={isEmbed ? 'w-full' : 'lg:col-span-3'}>
        <div className={`reg-card ${isEmbed ? 'p-4 sm:p-6' : 'p-5 sm:p-7 lg:p-8'} reg-fade-up reg-fade-2`}>
          <div className="mb-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              {isAnon ? 'Вопросы опроса' : 'Анкета участника и вопросы'}
            </h2>
            <p className="mt-1 text-xs text-[var(--reg-text-muted)]">
              Поля, отмеченные <span className="reg-required">*</span>, обязательны для заполнения
            </p>
          </div>

          <form noValidate onSubmit={submit} className="space-y-6">
            {/* Contacts (identified survey) */}
            {!isAnon && (
              <div className="space-y-4">
                <h3 className="reg-caption">Контактные данные</h3>
                <div className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label htmlFor="survey-contact-name" className="reg-label">
                      ФИО<span className="reg-required">*</span>
                    </label>
                    <input
                      id="survey-contact-name"
                      autoComplete="name"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Иванов Иван Иванович"
                      className="reg-field"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="survey-contact-phone" className="reg-label">
                        Телефон<span className="reg-required">*</span>
                      </label>
                      <input
                        id="survey-contact-phone"
                        type="tel"
                        autoComplete="tel"
                        inputMode="tel"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="+7 (999) 123-45-67"
                        className="reg-field"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="survey-contact-email" className="reg-label">
                        E-mail<span className="reg-required">*</span>
                      </label>
                      <input
                        id="survey-contact-email"
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="reg-field"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Compact inline progress on mobile / embed */}
            {questions.length > 0 && (isEmbed || true) && (
              <div className={`${isEmbed ? '' : 'lg:hidden'} reg-inset p-3.5 space-y-2`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="reg-caption">Прогресс</span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--color-text-primary)]">
                    {answeredCount} из {questions.length} · {progress}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)]">
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{ width: `${progress}%`, background: 'linear-gradient(90deg, var(--color-primary), var(--color-accent))' }}
                  />
                </div>
              </div>
            )}

            {/* Questions */}
            <div className={`space-y-6 ${!isAnon ? 'border-t border-[var(--reg-hairline)] pt-5' : ''}`}>
              {questions.map((q, qi) => {
                const qid = q.id || `q${qi}`;
                return (
                  <div key={qid} className="space-y-2.5">
                    <div className="flex items-baseline gap-2">
                      <span
                        className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-lg font-mono text-xs font-bold shrink-0"
                        style={{
                          background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                          color: 'var(--color-primary)',
                        }}
                      >
                        {qi + 1}
                      </span>
                      <p className="reg-label !text-sm sm:!text-[15px] leading-snug">
                        {q.title}
                        {!!q.required && <span className="reg-required">*</span>}
                      </p>
                    </div>

                    {q.type === 'choice' ? (
                      <div className="space-y-2 pl-0 sm:pl-8">
                        {(q.options || []).map((opt, oi) => {
                          const selected = answers[qid] === opt;
                          return (
                            <label
                              key={oi}
                              className="flex cursor-pointer items-center gap-3 rounded-xl px-4 py-3 transition-all select-none"
                              style={{
                                border: selected
                                  ? '1px solid color-mix(in srgb, var(--color-primary) 40%, transparent)'
                                  : '1px solid var(--reg-hairline)',
                                background: selected
                                  ? 'color-mix(in srgb, var(--color-primary) 6%, transparent)'
                                  : 'var(--reg-inset-bg)',
                              }}
                            >
                              <input
                                type="radio"
                                name={qid}
                                value={opt}
                                checked={selected}
                                onChange={() => setAns(qid, opt)}
                                className="sr-only"
                              />
                              <span
                                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors"
                                style={{ borderColor: selected ? 'var(--color-primary)' : 'var(--reg-hairline-strong)' }}
                              >
                                {selected && <span className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--color-primary)' }} />}
                              </span>
                              <span className="text-sm text-[var(--color-text-primary)]">{opt}</span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="pl-0 sm:pl-8">
                        <textarea
                          value={answers[qid] || ''}
                          onChange={(e) => setAns(qid, e.target.value)}
                          rows={3}
                          className="reg-field resize-y min-h-[92px]"
                          placeholder="Ваш ответ"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Privacy consent (always required by 152-FZ & backend) */}
            <div className="border-t border-[var(--reg-hairline)] pt-5">
              <SurveyConsent checked={consent} onChange={setConsent} errors={errors} />
            </div>

            {/* Sticky submit button */}
            <div className="reg-sticky-submit">
              <button
                type="submit"
                disabled={submitting}
                className="reg-btn-primary w-full"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Отправка…</span>
                  </>
                ) : (
                  <>
                    <span>Отправить ответы</span>
                    <ButtonArrowIcon />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Right sidebar (desktop non-embed — useform 3+2 pattern) */}
      {!isEmbed && (
        <aside className="lg:col-span-2">
          <div className="lg:sticky lg:top-6 space-y-4">
            {questions.length > 0 && (
              <div className="reg-card p-5 space-y-3 reg-fade-up reg-fade-3">
                <h3 className="flex items-center gap-2 reg-caption">
                  <ListChecks className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
                  Прогресс заполнения
                </h3>
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-bold font-mono tabular-nums text-[var(--color-text-primary)]">
                    {answeredCount}
                    <span className="text-sm font-normal text-[var(--reg-text-muted)]"> / {questions.length}</span>
                  </span>
                  <span className="font-mono text-sm font-semibold" style={{ color: 'var(--color-primary)' }}>
                    {progress}%
                  </span>
                </div>
                <div className="h-2 rounded-full overflow-hidden bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)]">
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{ width: `${progress}%`, background: 'linear-gradient(90deg, var(--color-primary), var(--color-accent))' }}
                  />
                </div>
                <p className="text-xs text-[var(--reg-text-muted)]">
                  {progress === 100 ? 'Все вопросы заполнены — можно отправлять!' : 'Черновик ответов сохраняется автоматически на этом устройстве.'}
                </p>
              </div>
            )}

            <div className="reg-card p-5 space-y-3 reg-fade-up reg-fade-4">
              <h3 className="flex items-center gap-2 reg-caption">
                <Shield className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
                О формате опроса
              </h3>
              <div className="space-y-2 text-sm text-[var(--reg-text-soft)]">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--reg-hairline)] pb-2">
                  <span className="text-xs text-[var(--reg-text-muted)]">Режим</span>
                  <span className="font-medium text-[var(--color-text-primary)]">
                    {isAnon ? 'Анонимный' : 'С контактами'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-[var(--reg-hairline)] pb-2">
                  <span className="text-xs text-[var(--reg-text-muted)]">Вопросов</span>
                  <span className="font-mono font-medium text-[var(--color-text-primary)]">{questions.length}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--reg-text-muted)]">Лимит</span>
                  <span className="text-xs font-medium text-[var(--color-text-primary)]">1 ответ с устройства</span>
                </div>
              </div>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
