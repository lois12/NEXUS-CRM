import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Users, Clock, Search, Phone, Mail, Copy, Check, UserCheck } from 'lucide-react';
import SurveyChartView, { type ChartView, type ChoiceStat } from './SurveyChartView';
import SurveyExportBar from './SurveyExportBar';
import SurveyDailyChart from './SurveyDailyChart';
import { surveyApi, type Survey, type SurveyQuestion } from '../../services/surveyApi';
import { showToast } from '../ui/NexusModal';

interface OpenAnswerDetailed {
  text: string;
  author: string;
  createdAt: string | null;
}

interface StatQ extends SurveyQuestion {
  total: number;
  distribution: ChoiceStat[];
  openAnswers: string[];
  openAnswersDetailed?: OpenAnswerDetailed[];
}

export interface SurveyResponseRow {
  id: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  answers: Record<string, string>;
  createdAt: string;
}

interface Props {
  surveyId: string;
  onBack: () => void;
}

const REPORT_TZ = 'Asia/Krasnoyarsk';

function fmtDateKR(raw?: string | null): string {
  if (!raw) return '—';
  const iso = /[TzZ]/.test(raw) ? raw : raw.replace(' ', 'T') + 'Z';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('ru-RU', {
    timeZone: REPORT_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Stats dashboard + participants table (for identified surveys) + export for one survey */
export default function SurveyStats({ surveyId, onBack }: Props) {
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [stats, setStats] = useState<StatQ[]>([]);
  const [responses, setResponses] = useState<SurveyResponseRow[]>([]);
  const [responseCount, setResponseCount] = useState(0);
  const [lastAt, setLastAt] = useState<string | null>(null);
  const [byDay, setByDay] = useState<{ date: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [chartView, setChartView] = useState<ChartView>('bars');
  const [peopleSearch, setPeopleSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await surveyApi.stats(surveyId);
        if (cancelled) return;
        if (res?.success && res.data) {
          setSurvey(res.data.survey);
          setStats(res.data.stats || []);
          setResponses(res.data.responses || []);
          setResponseCount(res.data.responseCount || 0);
          setLastAt(res.data.lastResponseAt || null);
          setByDay(res.data.byDay || []);
        }
      } catch {
        showToast('Ошибка загрузки статистики', 'error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [surveyId]);

  const questions = useMemo(() => survey?.questions || [], [survey]);
  const isAnonymous = !!survey?.isAnonymous;

  const filteredResponses = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    if (!q) return responses;
    return responses.filter((r) => {
      const ansText = Object.values(r.answers || {}).join(' ');
      const hay = `${r.contactName || ''} ${r.contactPhone || ''} ${r.contactEmail || ''} ${ansText}`.toLowerCase();
      return hay.includes(q);
    });
  }, [responses, peopleSearch]);

  const handleCopyContact = async (r: SurveyResponseRow) => {
    const text = [r.contactName, r.contactPhone, r.contactEmail].filter(Boolean).join('\n');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(r.id);
    showToast('Контакты скопированы', 'success');
    window.setTimeout(() => setCopiedId((prev) => (prev === r.id ? null : prev)), 1800);
  };

  return (
    <div className="reg-scope space-y-4">
      <div className="reg-shell">
        <div className="reg-core p-3.5 sm:p-4 flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onBack}
            className="reg-btn-outline min-h-[40px] px-3.5 text-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Назад
          </button>
          <div className="flex-1 min-w-[160px]">
            <span className="reg-caption block">Статистика опроса</span>
            <h2 className="text-base sm:text-lg font-bold tracking-[-0.015em] text-[var(--color-text-primary)] truncate">
              {survey?.name || '…'}
            </h2>
          </div>
          <SurveyExportBar surveyId={surveyId} publicSlug={survey?.publicSlug} />
        </div>
      </div>

      {/* Summary KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="reg-card p-4 flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
              border: '1px solid color-mix(in srgb, var(--color-primary) 22%, transparent)',
            }}
          >
            <Users className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
          </div>
          <div>
            <div className="reg-caption">Проголосовало</div>
            <div className="font-mono text-lg font-bold tabular-nums text-[var(--color-text-primary)]">
              {responseCount} {responseCount === 1 ? 'человек' : 'чел.'}
            </div>
          </div>
        </div>

        <div className="reg-card p-4 flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              background: 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
              border: '1px solid var(--reg-hairline)',
            }}
          >
            <UserCheck className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
          </div>
          <div>
            <div className="reg-caption">Формат опроса</div>
            <div className="text-sm font-semibold text-[var(--color-text-primary)]">
              {survey ? (isAnonymous ? 'Анонимный' : 'С контактами') : '—'}
            </div>
          </div>
        </div>

        <div className="reg-card p-4 flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              background: 'rgba(59,130,246,0.12)',
              border: '1px solid rgba(59,130,246,0.25)',
            }}
          >
            <Clock className="w-4 h-4 text-blue-400" />
          </div>
          <div className="min-w-0">
            <div className="reg-caption">Последний ответ</div>
            <div className="font-mono text-xs font-medium text-[var(--color-text-primary)] truncate">
              {fmtDateKR(lastAt)}
            </div>
          </div>
        </div>
      </div>

      <SurveyDailyChart byDay={byDay} />

      {/* Global chart view */}
      <div className="reg-card px-4 py-2.5 flex items-center gap-3 flex-wrap">
        <span className="reg-caption">Вид диаграмм</span>
        {([
          ['bars', 'Гистограмма'],
          ['pie3d', 'Круговая 3D'],
        ] as const).map(([v, label]) => (
          <button
            key={v}
            type="button"
            onClick={() => setChartView(v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${chartView === v ? 'reg-preset-active' : ''}`}
            style={chartView === v ? undefined : { background: 'var(--reg-inset-bg)', color: 'var(--reg-text-muted)', border: '1px solid var(--reg-hairline)' }}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-xs text-[var(--reg-text-muted)] py-6 text-center">Загрузка статистики…</p>
      ) : (
        <div className="space-y-4">
          {stats.map((q) => (
            <div key={q.id || q.title}>
              {q.type === 'choice' ? (
                q.total === 0 ? (
                  <div className="reg-card p-5">
                    <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-2 leading-snug break-words">{q.title}</h3>
                    <p className="text-xs text-[var(--reg-text-muted)]">Нет ответов</p>
                  </div>
                ) : (
                  <SurveyChartView
                    title={q.title}
                    data={q.distribution}
                    view={chartView}
                    onViewChange={setChartView}
                  />
                )
              ) : (
                <div className="reg-card p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-sm font-semibold text-[var(--color-text-primary)] leading-snug break-words">{q.title}</h3>
                    <span className="font-mono text-xs text-[var(--reg-text-muted)]">{q.openAnswers.length} отв.</span>
                  </div>
                  <div className="space-y-2">
                    {q.openAnswers.length === 0 && (
                      <p className="text-xs text-[var(--reg-text-muted)]">Нет ответов</p>
                    )}
                    {(q.openAnswersDetailed && q.openAnswersDetailed.length > 0
                      ? q.openAnswersDetailed
                      : q.openAnswers.map((t) => ({ text: t, author: '', createdAt: null }))
                    ).map((item, i) => (
                      <div
                        key={i}
                        className="reg-inset px-3.5 py-2.5 space-y-1"
                      >
                        <div className="text-xs sm:text-sm text-[var(--color-text-primary)] leading-relaxed break-words whitespace-pre-wrap">
                          {item.text}
                        </div>
                        {!isAnonymous && item.author && (
                          <div className="flex items-center gap-2 text-[11px] text-[var(--reg-text-muted)]">
                            <span className="font-medium" style={{ color: 'var(--color-primary)' }}>{item.author}</span>
                            {item.createdAt && <span>· {fmtDateKR(item.createdAt)}</span>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
          {stats.length === 0 && (
            <p className="text-xs text-[var(--reg-text-muted)] text-center py-6">В опросе пока нет вопросов</p>
          )}

          {/* Identified survey: Participants table with ФИО, Телефон, Email and all answers */}
          {!isAnonymous && (
            <div className="reg-shell">
              <div className="reg-core p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="reg-caption">Участники опроса</span>
                    <h3 className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-[var(--color-text-primary)] mt-0.5">
                      Данные участников и ответы ({responses.length})
                    </h3>
                  </div>
                  {responses.length > 0 && (
                    <div className="relative w-full sm:w-72">
                      <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--reg-text-muted)]" />
                      <input
                        value={peopleSearch}
                        onChange={(e) => setPeopleSearch(e.target.value)}
                        placeholder="Поиск по ФИО, телефону, email…"
                        className="reg-field !min-h-[40px] !pl-9 text-xs"
                      />
                    </div>
                  )}
                </div>

                {responses.length === 0 ? (
                  <div className="reg-inset py-8 text-center">
                    <p className="text-xs text-[var(--reg-text-muted)]">Пока никто не прошёл этот опрос</p>
                  </div>
                ) : filteredResponses.length === 0 ? (
                  <div className="reg-inset py-8 text-center">
                    <p className="text-xs text-[var(--reg-text-muted)]">По запросу «{peopleSearch}» никого не найдено</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredResponses.map((r, idx) => (
                      <div key={r.id || idx} className="reg-inset p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-lg font-mono text-xs font-bold"
                                style={{
                                  background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)',
                                  color: 'var(--color-primary)',
                                }}
                              >
                                {idx + 1}
                              </span>
                              <span className="text-sm sm:text-base font-semibold text-[var(--color-text-primary)] break-words">
                                {r.contactName || 'Без имени'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--reg-text-soft)] pl-8">
                              {r.contactPhone && (
                                <a
                                  href={`tel:${r.contactPhone.replace(/[^\d+]/g, '')}`}
                                  className="inline-flex items-center gap-1.5 hover:underline"
                                  style={{ color: 'var(--color-primary)' }}
                                >
                                  <Phone className="w-3 h-3" />
                                  <span className="font-mono">{r.contactPhone}</span>
                                </a>
                              )}
                              {r.contactEmail && (
                                <a
                                  href={`mailto:${r.contactEmail}`}
                                  className="inline-flex items-center gap-1.5 hover:underline break-all text-[var(--color-text-primary)]"
                                >
                                  <Mail className="w-3 h-3 text-[var(--reg-text-muted)]" />
                                  <span>{r.contactEmail}</span>
                                </a>
                              )}
                              <span className="text-[var(--reg-text-muted)] font-mono text-[11px]">
                                {fmtDateKR(r.createdAt)}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleCopyContact(r)}
                            className="reg-btn-outline min-h-[34px] px-2.5 text-xs shrink-0"
                            title="Скопировать контакты участника"
                          >
                            {copiedId === r.id ? (
                              <>
                                <Check className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                                <span style={{ color: 'var(--color-primary)' }}>Скопировано</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Контакты</span>
                              </>
                            )}
                          </button>
                        </div>

                        {questions.length > 0 && (
                          <div className="border-t border-[var(--reg-hairline)] pt-2.5 grid grid-cols-1 md:grid-cols-2 gap-2.5 pl-0 sm:pl-8">
                            {questions.map((q, qi) => {
                              const ans = r.answers?.[q.id || ''];
                              return (
                                <div key={q.id || qi} className="rounded-lg px-3 py-2 bg-[color-mix(in_srgb,var(--color-text-primary)_3%,transparent)] border border-[var(--reg-hairline)]">
                                  <div className="text-[11px] text-[var(--reg-text-muted)] leading-snug">{q.title}</div>
                                  <div className="text-xs sm:text-sm font-medium text-[var(--color-text-primary)] mt-0.5 break-words">
                                    {ans && String(ans).trim() ? String(ans) : '—'}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
