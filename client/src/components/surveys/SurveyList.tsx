import { useState } from 'react';
import { Plus, ClipboardList, Search, CheckCircle, Users, Clock, FileEdit } from 'lucide-react';
import { motion } from 'framer-motion';
import SurveyCard from './SurveyCard';
import EmptyState from '../ui/EmptyState';
import type { Survey, SurveyStatus } from '../../services/surveyApi';

interface Props {
  surveys: Survey[];
  onCreate: () => void;
  onEdit: (s: Survey) => void;
  onStats: (s: Survey) => void;
  onOpenPublic: (s: Survey) => void;
  onSetStatus: (s: Survey, status: SurveyStatus, opensAt?: string) => void;
  onDuplicate: (s: Survey) => void;
  onDelete: (s: Survey) => void;
  onCopyLink: (s: Survey) => void;
  onEmbed: (s: Survey) => void;
}

export type SurveyFilterTab = 'all' | 'active' | 'scheduled' | 'draft' | 'archive';

export function parseIsoMs(raw?: string | null): number | null {
  if (!raw) return null;
  const ts = Date.parse(raw);
  return Number.isNaN(ts) ? null : ts;
}

/**
 * Single source of truth for effective survey status on the client:
 * - completed -> completed (archive)
 * - closesAt in the past -> completed (archive)
 * - opensAt in the future -> scheduled (planned, automatically!)
 * - scheduled with opensAt already passed -> published (auto-active at start time!)
 * - scheduled without opensAt -> scheduled
 * - published -> published
 * - otherwise -> draft
 */
export function resolveSurveyEffectiveStatus(s: Survey, nowMs = Date.now()): SurveyStatus {
  const raw: SurveyStatus = s.status || (s.isPublic ? 'published' : 'draft');
  if (raw === 'completed') return 'completed';
  const opensTs = parseIsoMs(s.opensAt);
  const closesTs = parseIsoMs(s.closesAt);
  if (closesTs !== null && nowMs > closesTs) return 'completed';
  if (opensTs !== null && nowMs < opensTs) return 'scheduled';
  if (raw === 'scheduled' && opensTs !== null && nowMs >= opensTs) return 'published';
  return raw;
}

export function getSurveyBucket(s: Survey): 'active' | 'scheduled' | 'draft' | 'archive' {
  const eff = resolveSurveyEffectiveStatus(s);
  if (eff === 'published') return 'active';
  if (eff === 'scheduled') return 'scheduled';
  if (eff === 'completed') return 'archive';
  return 'draft';
}

function pluralSurveys(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} опрос`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} опроса`;
  return `${n} опросов`;
}

export default function SurveyList({
  surveys,
  onCreate,
  onEdit,
  onStats,
  onOpenPublic,
  onSetStatus,
  onDuplicate,
  onDelete,
  onCopyLink,
  onEmbed,
}: Props) {
  const [tab, setTab] = useState<SurveyFilterTab>('all');
  const [search, setSearch] = useState('');

  const counts = {
    all: surveys.length,
    active: surveys.filter((s) => getSurveyBucket(s) === 'active').length,
    scheduled: surveys.filter((s) => getSurveyBucket(s) === 'scheduled').length,
    draft: surveys.filter((s) => getSurveyBucket(s) === 'draft').length,
    archive: surveys.filter((s) => getSurveyBucket(s) === 'archive').length,
  };
  const totalResponses = surveys.reduce((sum, s) => sum + Number(s.responseCount || 0), 0);

  const q = search.trim().toLowerCase();
  const visible = surveys.filter((s) => {
    if (tab !== 'all' && getSurveyBucket(s) !== tab) return false;
    if (q && !`${s.name} ${s.description || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const statsCards = [
    { label: 'Всего опросов', value: surveys.length, icon: ClipboardList },
    { label: 'Активных', value: counts.active, icon: CheckCircle },
    { label: 'Ответов', value: totalResponses, icon: Users },
    { label: 'Запланировано', value: counts.scheduled, icon: Clock },
  ];

  const tabs: Array<{ key: SurveyFilterTab; label: string; count: number }> = [
    { key: 'all', label: 'Все', count: counts.all },
    { key: 'active', label: 'Активные', count: counts.active },
    { key: 'scheduled', label: 'Запланированные', count: counts.scheduled },
    { key: 'draft', label: 'Черновики', count: counts.draft },
    { key: 'archive', label: 'Архив', count: counts.archive },
  ];

  return (
    <div className="reg-scope space-y-5 md:space-y-7">
      {/* Header + Live counters */}
      <div className="reg-shell reg-fade-up">
        <div className="reg-core px-4 py-5 sm:px-7 sm:py-6 space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="reg-badge reg-cut-sm mb-2">
                <ClipboardList className="w-3 h-3" />
                {pluralSurveys(surveys.length)}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[var(--color-text-primary)]">
                Опросы
              </h1>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={onCreate}
                className="reg-btn-primary reg-cut-sm min-h-[42px] px-5 text-xs sm:text-sm"
              >
                <Plus className="w-4 h-4" /> Новый опрос
              </button>
            </div>
          </div>

          {/* 4 Stats cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {statsCards.map((chip, i) => (
              <div
                key={chip.label}
                className={`reg-inset p-3.5 sm:p-4 flex items-center gap-3 reg-fade-up reg-fade-${Math.min(i + 1, 4)}`}
              >
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{
                    background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--color-primary) 22%, transparent)',
                  }}
                >
                  <chip.icon className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                </div>
                <div className="min-w-0">
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums leading-none text-[var(--color-text-primary)]">
                    {chip.value}
                  </p>
                  <p className="reg-caption mt-1 truncate">{chip.label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Filter tabs + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 reg-fade-up reg-fade-2">
        <div className="flex items-center gap-1.5 p-1 rounded-2xl reg-inset w-fit max-w-full overflow-x-auto">
          {tabs.map((t) => {
            const isActive = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-all whitespace-nowrap reg-cut-xs"
                style={
                  isActive
                    ? {
                        background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                        color: 'var(--color-primary)',
                        border: '1px solid color-mix(in srgb, var(--color-primary) 35%, transparent)',
                      }
                    : {
                        color: 'var(--reg-text-muted)',
                        border: '1px solid transparent',
                      }
                }
              >
                {t.key === 'draft' && <FileEdit className="w-3 h-3 opacity-70" />}
                <span>{t.label}</span>
                <span
                  className="font-mono text-[10px] px-1.5 py-0.5 rounded-md"
                  style={{
                    background: isActive
                      ? 'color-mix(in srgb, var(--color-primary) 18%, transparent)'
                      : 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                    color: isActive ? 'var(--color-primary)' : 'var(--reg-text-muted)',
                  }}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--reg-text-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по названию…"
            className="reg-field !min-h-[42px] !pl-10 text-sm"
          />
        </div>
      </div>

      {/* Cards grid */}
      {visible.length === 0 ? (
        <div className="reg-shell reg-fade-up">
          <div className="reg-core py-12 px-6">
            <EmptyState
              title={
                search || tab !== 'all'
                  ? tab === 'scheduled'
                    ? 'Нет запланированных опросов'
                    : tab === 'draft'
                    ? 'Нет черновиков'
                    : 'Ничего не найдено'
                  : 'Опросов пока нет'
              }
              description={
                search || tab !== 'all'
                  ? tab === 'scheduled'
                    ? 'Укажите будущую дату старта в конструкторе — опрос автоматически появится здесь.'
                    : 'Попробуйте изменить фильтр или поисковый запрос.'
                  : 'Создайте первый опрос — вопросы, анонимность, QR, iframe и статистика.'
              }
              actionLabel={!search && tab === 'all' ? 'Создать опрос' : undefined}
              onAction={!search && tab === 'all' ? onCreate : undefined}
              icon={<ClipboardList className="w-7 h-7" style={{ color: 'var(--color-primary)' }} />}
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
          {visible.map((s, idx) => (
            <motion.div
              key={s.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.2), ease: [0.32, 0.72, 0, 1] }}
            >
              <SurveyCard
                survey={s}
                onOpen={() => onOpenPublic(s)}
                onEdit={() => onEdit(s)}
                onStats={() => onStats(s)}
                onSetStatus={(status, opensAt) => onSetStatus(s, status, opensAt)}
                onDuplicate={() => onDuplicate(s)}
                onDelete={() => onDelete(s)}
                onCopyLink={() => onCopyLink(s)}
                onEmbed={() => onEmbed(s)}
              />
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
