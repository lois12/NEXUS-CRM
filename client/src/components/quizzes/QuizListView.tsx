import { useEffect, useRef, useState } from 'react';
import SmartImage from '../ui/SmartImage';
import ActionTooltip from '../ui/ActionTooltip';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import {
  Plus, Search, Edit3, Trash2, Copy, QrCode, Calendar, Eye, Link2,
  Code2, ExternalLink, X, Download, Users, ClipboardList, CheckCircle, Clock, Brain, BarChart3, Check,
} from 'lucide-react';
import { showToast } from '../ui/NexusModal';
import type { Quiz, QuizStatus } from '../../types';

const STATUS_META: Record<QuizStatus, { label: string; shortLabel: string; color: string }> = {
  draft: { label: 'Черновик', shortLabel: 'Черновик', color: '#9ca3af' },
  scheduled: { label: 'Запланирован', shortLabel: 'Активен', color: '#22c55e' },
  conducted: { label: 'Проведён', shortLabel: 'Архив', color: '#6c9eff' },
};

export type QuizFilterTab = 'all' | 'active' | 'planned' | 'archive';

function isQuizExpired(q: Quiz): boolean {
  if (!q.endsAt) return false;
  const ts = Date.parse(q.endsAt);
  return !Number.isNaN(ts) && Date.now() > ts;
}

function isQuizFutureStart(q: Quiz): boolean {
  if (!q.startsAt) return false;
  const ts = Date.parse(q.startsAt);
  return !Number.isNaN(ts) && ts > Date.now() + 2000;
}

export function getQuizBucket(q: Quiz): 'active' | 'planned' | 'archive' {
  if (q.status === 'conducted') return 'archive';
  if (q.status === 'draft') return 'planned';
  if (q.status === 'scheduled') {
    if (isQuizExpired(q)) return 'archive';
    if (isQuizFutureStart(q)) return 'planned';
    return 'active';
  }
  return 'planned';
}

function getQuizDisplayStatus(q: Quiz): { label: string; color: string } {
  const bucket = getQuizBucket(q);
  if (bucket === 'active') return { label: 'Активен', color: '#22c55e' };
  if (bucket === 'archive') return { label: 'Проведён', color: '#6c9eff' };
  if (q.status === 'draft') return { label: 'Черновик', color: '#9ca3af' };
  return { label: 'Запланирован', color: '#eab308' };
}

function pluralQuizzes(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} квиз`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} квиза`;
  return `${n} квизов`;
}

interface QuizListViewProps {
  quizzes: Quiz[];
  onCreate: () => void;
  onEdit: (q: Quiz) => void;
  onResults: (q: Quiz) => void;
  onPreview: (q: Quiz) => void;
  onChangeStatus: (q: Quiz, status: QuizStatus) => void;
  onDuplicate: (q: Quiz) => void;
  onDelete: (q: Quiz) => void;
  onCopyLink: (q: Quiz) => void;
  onEmbed: (q: Quiz) => void;
}

export default function QuizListView({
  quizzes,
  onCreate,
  onEdit,
  onResults,
  onPreview,
  onChangeStatus,
  onDuplicate,
  onDelete,
  onCopyLink,
  onEmbed,
}: QuizListViewProps) {
  const [tab, setTab] = useState<QuizFilterTab>('all');
  const [search, setSearch] = useState('');
  const [openStatus, setOpenStatus] = useState<string | null>(null);
  const [statusPos, setStatusPos] = useState<{ x: number; y: number } | null>(null);
  const [qrFor, setQrFor] = useState<Quiz | null>(null);
  const [showQrFormats, setShowQrFormats] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const statusBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!openStatus) return;
    const close = () => setOpenStatus(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [openStatus]);

  const counts = {
    all: quizzes.length,
    active: quizzes.filter((q) => getQuizBucket(q) === 'active').length,
    planned: quizzes.filter((q) => getQuizBucket(q) === 'planned').length,
    archive: quizzes.filter((q) => getQuizBucket(q) === 'archive').length,
  };
  const totalParticipants = quizzes.reduce((sum, q) => sum + Number(q.participantCount || 0), 0);

  const query = search.trim().toLowerCase();
  const filtered = quizzes.filter((q) => {
    if (tab !== 'all' && getQuizBucket(q) !== tab) return false;
    if (query && !`${q.title} ${q.organizer || ''} ${q.description || ''}`.toLowerCase().includes(query)) return false;
    return true;
  });

  const statsCards = [
    { label: 'Всего квизов', value: quizzes.length, icon: ClipboardList },
    { label: 'Активных', value: counts.active, icon: CheckCircle },
    { label: 'Участников', value: totalParticipants, icon: Users },
    { label: 'Запланировано', value: counts.planned, icon: Clock },
  ];

  const tabs: Array<{ key: QuizFilterTab; label: string; count: number }> = [
    { key: 'all', label: 'Все', count: counts.all },
    { key: 'active', label: 'Активные', count: counts.active },
    { key: 'planned', label: 'Запланированные', count: counts.planned },
    { key: 'archive', label: 'Архив', count: counts.archive },
  ];

  const handleCopyLink = (q: Quiz) => {
    onCopyLink(q);
    setCopiedId(q.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === q.id ? null : prev)), 1800);
  };

  const downloadQr = (format: 'svg' | 'png' | 'jpg') => {
    const svg = document.getElementById('quiz-qr-svg');
    if (!svg || !qrFor) return;
    const base = `qr-${qrFor.publicSlug || qrFor.id}`;
    if (format === 'svg') {
      const xml = new XMLSerializer().serializeToString(svg);
      const blob = new Blob([xml], { type: 'image/svg+xml' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${base}.svg`;
      a.click();
      URL.revokeObjectURL(a.href);
    } else {
      const xml = new XMLSerializer().serializeToString(svg);
      const img = new Image();
      const url = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(xml)));
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 512;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, 512, 512);
        ctx.drawImage(img, 0, 0, 512, 512);
        const a = document.createElement('a');
        a.href = c.toDataURL(format === 'jpg' ? 'image/jpeg' : 'image/png', 0.92);
        a.download = `${base}.${format}`;
        a.click();
      };
      img.src = url;
    }
    setShowQrFormats(false);
  };

  return (
    <div className="reg-scope space-y-5 md:space-y-7">
      {/* Header + 4 Stats cards (same pattern as Registrations & Surveys) */}
      <div className="reg-shell reg-fade-up">
        <div className="reg-core px-4 py-5 sm:px-7 sm:py-6 space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="reg-badge reg-cut-sm mb-2">
                <Brain className="w-3 h-3" />
                {pluralQuizzes(quizzes.length)}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[var(--color-text-primary)]">
                Квизы
              </h1>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={onCreate}
                className="reg-btn-primary reg-cut-sm min-h-[42px] px-5 text-xs sm:text-sm"
              >
                <Plus className="w-4 h-4" /> Новый квиз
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

      {/* Cards grid (2-col useform pattern, same as Registrations & Surveys) */}
      {filtered.length === 0 ? (
        <div className="reg-shell reg-fade-up">
          <div className="reg-core py-12 px-6 text-center space-y-3">
            <div
              className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl"
              style={{
                background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                border: '1px solid color-mix(in srgb, var(--color-primary) 22%, transparent)',
              }}
            >
              <Brain className="w-6 h-6" style={{ color: 'var(--color-primary)' }} />
            </div>
            <h3 className="text-lg font-semibold text-[var(--color-text-primary)]">
              {search || tab !== 'all' ? 'Ничего не найдено' : 'Квизов пока нет'}
            </h3>
            <p className="text-sm text-[var(--reg-text-muted)]">
              {search || tab !== 'all'
                ? 'Попробуйте изменить фильтр или поисковый запрос.'
                : 'Создайте первый квиз — вопросы, таймер, QR, iframe и рейтинг.'}
            </p>
            {!search && tab === 'all' && (
              <div className="pt-2">
                <button type="button" onClick={onCreate} className="reg-btn-primary reg-cut-sm min-h-[42px] px-5 text-xs sm:text-sm">
                  <Plus className="w-4 h-4" /> Создать квиз
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
          {filtered.map((q, idx) => {
            const displayStatus = getQuizDisplayStatus(q);
            const slugOrId = q.publicSlug || q.id;
            const publicUrl = `${window.location.origin}/quiz/${slugOrId}`;
            const isCopied = copiedId === q.id;
            return (
              <motion.div
                key={q.id}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.2), ease: [0.32, 0.72, 0, 1] }}
                className={`reg-shell reg-shell-interactive reg-card-tex relative group flex h-full flex-col cursor-pointer ${openStatus === q.id ? 'z-30' : ''}`}
                onClick={() => onEdit(q)}
              >
                <div className="reg-core flex flex-1 flex-col overflow-hidden">
                  {q.imageUrl && (
                    <div className="relative h-28 w-full overflow-hidden">
                      <SmartImage loading="lazy" src={q.imageUrl} alt="" className="h-full w-full object-cover" />
                      <div className="pointer-events-none absolute inset-0 bg-black/25" />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    </div>
                  )}

                  <div className="flex flex-1 flex-col p-5 pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-[var(--color-text-primary)] line-clamp-2 break-words transition-colors duration-300 group-hover:text-[var(--color-primary)]">
                          {q.title}
                        </h3>
                      </div>

                      {/* Type + Status badge (useform FormTypeStatus pattern, clickable) */}
                      <button
                        ref={openStatus === q.id ? statusBtnRef : undefined}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (openStatus === q.id) { setOpenStatus(null); return; }
                          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                          setStatusPos({ x: Math.max(12, Math.min(r.right - 150, window.innerWidth - 170)), y: r.bottom + 6 });
                          setOpenStatus(q.id);
                        }}
                        className="flex flex-col items-end gap-1 shrink-0 rounded-lg px-1.5 py-1 -mr-1 -mt-1 transition-colors hover:bg-[color-mix(in_srgb,var(--color-text-primary)_6%,transparent)]"
                        title="Нажмите, чтобы сменить статус"
                        aria-label="Сменить статус"
                      >
                        <span
                          className="text-[11px] font-semibold uppercase leading-none tracking-[0.14em]"
                          style={{ color: 'var(--color-primary)' }}
                        >
                          Квиз
                        </span>
                        <span
                          className="text-[11px] font-semibold uppercase leading-none tracking-[0.14em]"
                          style={{ color: displayStatus.color }}
                        >
                          {displayStatus.label}
                        </span>
                      </button>
                    </div>

                    {(q.description || q.organizer) && (
                      <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[var(--reg-text-muted)] line-clamp-2 break-words">
                        {q.description || q.organizer}
                      </p>
                    )}
                  </div>

                  {/* Footer: meta left + always-visible action buttons right */}
                  <div className="px-5 pb-4 pt-2 border-t border-[var(--reg-hairline)] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--reg-text-muted)]">
                      <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--color-text-primary)]">
                        <Users className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                        {q.participantCount ?? 0} уч.
                      </span>
                      {q.organizer && (
                        <>
                          <span className="opacity-35">·</span>
                          <span className="truncate max-w-[140px]">{q.organizer}</span>
                        </>
                      )}
                      {q.startsAt && (
                        <>
                          <span className="opacity-35">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(q.startsAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 flex-wrap -mr-1" onClick={(e) => e.stopPropagation()}>
                      <ActionTooltip label="Редактировать квиз">
                        <button
                          type="button"
                          onClick={() => onEdit(q)}
                          aria-label="Редактировать"
                          className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </ActionTooltip>
                      <ActionTooltip label="Итоги и статистика">
                        <button
                          type="button"
                          onClick={() => onResults(q)}
                          aria-label="Итоги и статистика"
                          className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                        >
                          <BarChart3 className="w-3.5 h-3.5" />
                        </button>
                      </ActionTooltip>
                      <ActionTooltip label={isCopied ? 'Ссылка скопирована' : 'Скопировать ссылку'}>
                        <button
                          type="button"
                          onClick={() => handleCopyLink(q)}
                          aria-label="Скопировать публичную ссылку"
                          className="flex items-center justify-center h-9 w-9 rounded-lg transition-colors hover:bg-[color-mix(in_srgb,var(--color-primary)_12%,transparent)]"
                          style={{ color: isCopied ? 'var(--color-primary)' : 'var(--reg-text-muted)' }}
                        >
                          {isCopied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                        </button>
                      </ActionTooltip>
                      <ActionTooltip label="Код для сайта (iframe)">
                        <button
                          type="button"
                          onClick={() => onEmbed(q)}
                          aria-label="Код iframe для вставки на другой сайт"
                          className="flex items-center justify-center h-9 w-9 rounded-lg transition-colors hover:bg-[color-mix(in_srgb,var(--color-primary)_14%,transparent)]"
                          style={{ color: 'var(--color-primary)' }}
                        >
                          <Code2 className="w-3.5 h-3.5" />
                        </button>
                      </ActionTooltip>
                      <ActionTooltip label="QR-код">
                        <button
                          type="button"
                          onClick={() => setQrFor(q)}
                          aria-label="QR-код"
                          className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                      </ActionTooltip>
                      <ActionTooltip label="Открыть страницу квиза">
                        <a
                          href={`/quiz/${slugOrId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Открыть публичную страницу"
                          className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </ActionTooltip>
                      <ActionTooltip label="Предпросмотр квиза">
                        <button
                          type="button"
                          onClick={() => onPreview(q)}
                          aria-label="Предпросмотр"
                          className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </ActionTooltip>
                      <ActionTooltip label="Дублировать квиз">
                        <button
                          type="button"
                          onClick={() => onDuplicate(q)}
                          aria-label="Дублировать"
                          className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </ActionTooltip>
                      <ActionTooltip label="Удалить квиз">
                        <button
                          type="button"
                          onClick={() => onDelete(q)}
                          aria-label="Удалить"
                          className="flex items-center justify-center h-9 w-9 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </ActionTooltip>
                    </div>
                  </div>
                </div>

                {/* QR modal */}
                {qrFor?.id === q.id && (
                  <div
                    className="reg-scope fixed inset-0 z-[220] flex items-center justify-center p-4"
                    style={{ background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(8px)' }}
                    onClick={(e) => { e.stopPropagation(); setQrFor(null); }}
                  >
                    <div className="reg-shell w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
                      <div className="reg-core p-6 text-center">
                        <div className="flex items-center justify-between mb-3">
                          <span className="reg-caption">QR-код квиза</span>
                          <div className="flex items-center gap-1 relative">
                            <button
                              type="button"
                              onClick={() => onCopyLink(qrFor)}
                              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--reg-text-muted)] hover:bg-white/10"
                              aria-label="Скопировать ссылку"
                              title="Скопировать ссылку"
                            >
                              <Copy className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                            </button>
                            <button
                              type="button"
                              onClick={() => { setQrFor(null); onEmbed(qrFor); }}
                              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--reg-text-muted)] hover:bg-white/10"
                              aria-label="Код iframe"
                              title="Код iframe"
                            >
                              <Code2 className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowQrFormats((v) => !v)}
                              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--reg-text-muted)] hover:bg-white/10"
                              aria-label="Скачать QR"
                              title="Скачать"
                            >
                              <Download className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                            </button>
                            {showQrFormats && (
                              <div
                                className="absolute top-full right-0 mt-1 flex gap-1 p-1 rounded-xl z-10"
                                style={{ background: 'var(--color-card)', border: '1px solid var(--reg-hairline-strong)' }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {(['svg', 'png', 'jpg'] as const).map((f) => (
                                  <button
                                    key={f}
                                    type="button"
                                    onClick={() => downloadQr(f)}
                                    className="px-2 py-1 rounded-lg font-mono text-[10px] font-bold uppercase hover:bg-white/10"
                                    style={{ color: 'var(--color-primary)' }}
                                  >
                                    {f}
                                  </button>
                                ))}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => setQrFor(null)}
                              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--reg-text-muted)] hover:bg-white/10"
                              aria-label="Закрыть"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <p className="text-sm font-semibold mb-4" style={{ color: 'var(--color-primary)' }}>{qrFor.title}</p>
                        <div className="inline-block p-4 bg-white rounded-2xl shadow-lg">
                          <QRCodeSVG value={publicUrl} size={180} id="quiz-qr-svg" />
                        </div>
                        <p className="font-mono text-xs text-[var(--reg-text-muted)] mt-4 break-all">{publicUrl}</p>
                        <div className="mt-4 flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => { navigator.clipboard?.writeText(publicUrl); showToast('Ссылка скопирована', 'success'); }}
                            className="reg-btn-outline min-h-[38px] px-3.5 text-xs"
                          >
                            <Copy className="w-3.5 h-3.5" /> Копировать
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrFor(null)}
                            className="reg-btn-primary min-h-[38px] px-4 text-xs"
                          >
                            Готово
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Status dropdown */}
      {openStatus && statusPos && (
        <div
          className="fixed rounded-xl overflow-hidden"
          style={{
            left: statusPos.x,
            top: statusPos.y,
            zIndex: 300,
            minWidth: 156,
            background: 'var(--color-card)',
            border: '1px solid var(--reg-hairline-strong)',
            boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {(Object.keys(STATUS_META) as QuizStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const target = quizzes.find((x) => x.id === openStatus);
                setOpenStatus(null);
                if (target && target.status !== st) onChangeStatus(target, st);
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-white/5 transition-colors"
              style={{ color: STATUS_META[st].color }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: STATUS_META[st].color }} />
              <span className="text-xs font-medium">{STATUS_META[st].label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
