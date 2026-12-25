import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Edit,
  Trash2,
  Copy,
  Calendar,
  CopyCheck,
} from 'lucide-react';
import { ContentPost, SocialPlatform, ContentStatus } from '../../types';
import EmptyState from '../ui/EmptyState';
import {
  dayKeyOf,
  formatShortDateKR,
  formatTimeShort,
  getPostPlatforms,
  getStatusMeta,
  hasExplicitTime,
  matchesPostSearch,
  parseLocalDate,
  PlatformBadges,
  readDraggedPostId,
  StatusPill,
  stripHtml,
  POST_DND_MIME,
} from './contentHelpers';

const WEEKDAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];

function startOfWeek(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = (d.getDay() + 6) % 7; // Mon=0
  d.setDate(d.getDate() - day);
  return d;
}

function addDays(date: Date, n: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
}

function formatShort(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${date.getFullYear()}`;
}

interface WeekAccordionViewProps {
  posts: ContentPost[];
  filterPlatform: SocialPlatform | 'all';
  filterStatus?: ContentStatus | 'all';
  searchQuery?: string;
  canEdit: boolean;
  onEdit: (post: ContentPost) => void;
  onDelete: (id: string) => void;
  onDuplicate: (post: ContentPost) => void;
  onCreateForDate: (date: Date) => void;
  onQuickStatusChange: (postId: string, status: ContentStatus) => void;
  onMovePostDate: (postId: string, targetDate: Date) => void;
  onCopyText?: (post: ContentPost) => void;
}

export default function WeekAccordionView({
  posts,
  filterPlatform,
  filterStatus = 'all',
  searchQuery = '',
  canEdit,
  onEdit,
  onDelete,
  onDuplicate,
  onCreateForDate,
  onQuickStatusChange,
  onMovePostDate,
  onCopyText,
}: WeekAccordionViewProps) {
  const [anchor, setAnchor] = useState(() => startOfWeek(new Date()));
  const [openWeekKey, setOpenWeekKey] = useState<string | null>(() => formatShort(startOfWeek(new Date())));
  const [openDayKey, setOpenDayKey] = useState<string | null>(() => formatShort(new Date()));
  const [dropDayKey, setDropDayKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const weeks = useMemo(() => {
    const list: Date[] = [];
    for (let i = 0; i < 6; i++) list.push(addDays(anchor, i * 7));
    return list;
  }, [anchor]);

  const postsByDay = useMemo(() => {
    const map = new Map<string, ContentPost[]>();
    for (const post of posts) {
      if (!post.scheduledDate) continue;
      if (filterPlatform !== 'all' && !getPostPlatforms(post).includes(filterPlatform)) continue;
      if (filterStatus !== 'all' && post.status !== filterStatus) continue;
      if (!matchesPostSearch(post, searchQuery)) continue;
      const d = parseLocalDate(post.scheduledDate);
      const key = dayKeyOf(d);
      const bucket = map.get(key);
      if (bucket) bucket.push(post);
      else map.set(key, [post]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => parseLocalDate(a.scheduledDate!).getTime() - parseLocalDate(b.scheduledDate!).getTime());
    }
    return map;
  }, [posts, filterPlatform, filterStatus, searchQuery]);

  const postsForDay = (date: Date) => postsByDay.get(dayKeyOf(date)) ?? [];

  const weekStats = (weekStart: Date) => {
    let total = 0;
    let published = 0;
    let planned = 0;
    for (let i = 0; i < 7; i++) {
      for (const p of postsForDay(addDays(weekStart, i))) {
        total++;
        if (p.status === 'опубликован') published++;
        else if (p.status === 'запланирован') planned++;
      }
    }
    return { total, published, planned };
  };

  const navLabel = `${formatShort(anchor)} — ${formatShort(addDays(anchor, 41))}`;
  const today = new Date();

  const handleCopy = (post: ContentPost) => {
    if (onCopyText) {
      onCopyText(post);
    } else {
      const plain = stripHtml(post.content);
      navigator.clipboard?.writeText(plain).catch(() => {});
    }
    setCopiedId(post.id);
    window.setTimeout(() => setCopiedId((cur) => (cur === post.id ? null : cur)), 1500);
  };

  return (
    <div>
      {/* Header nav */}
      <div className="flex items-center justify-between mb-4 md:mb-5 gap-2">
        <button
          type="button"
          onClick={() => setAnchor((p) => addDays(p, -7))}
          className="p-2.5 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border transition-colors flex-shrink-0 nx-press cp-nav-btn"
          aria-label="Предыдущие недели"
        >
          <ChevronLeft className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
        </button>

        <div className="flex items-center gap-2 md:gap-3 min-w-0">
          <h2 className="text-xs sm:text-sm md:text-base font-bold font-mono tracking-wide truncate" style={{ color: 'var(--color-text-primary)' }}>
            {navLabel}
          </h2>
          <button
            type="button"
            onClick={() => {
              const t = startOfWeek(new Date());
              setAnchor(t);
              setOpenWeekKey(formatShort(t));
              setOpenDayKey(formatShort(new Date()));
            }}
            className="px-2.5 md:px-3 py-1.5 min-h-[34px] rounded-lg text-[11px] font-mono font-semibold border transition-colors flex-shrink-0 nx-press"
            style={{
              color: 'var(--color-primary)',
              backgroundColor: 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
              borderColor: 'color-mix(in srgb, var(--color-primary) 28%, transparent)',
            }}
          >
            СЕГОДНЯ
          </button>
        </div>

        <button
          type="button"
          onClick={() => setAnchor((p) => addDays(p, 7))}
          className="p-2.5 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border transition-colors flex-shrink-0 nx-press cp-nav-btn"
          aria-label="Следующие недели"
        >
          <ChevronRight className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
        </button>
      </div>

      {/* Weeks accordion */}
      <div className="space-y-3">
        {weeks.map((weekStart, wi) => {
          const weekEnd = addDays(weekStart, 6);
          const weekKey = formatShort(weekStart);
          const isOpen = openWeekKey === weekKey;
          const { total, published, planned } = weekStats(weekStart);
          const isCurrentWeek = sameDay(startOfWeek(today), weekStart);

          return (
            <div
              key={weekKey}
              className="cp-week-card rounded-2xl border overflow-hidden"
              style={
                isCurrentWeek
                  ? {
                      borderColor: 'color-mix(in srgb, var(--color-primary) 38%, transparent)',
                      boxShadow: '0 0 0 1px color-mix(in srgb, var(--color-primary) 14%, transparent)',
                    }
                  : undefined
              }
            >
              {/* Week header */}
              <button
                type="button"
                onClick={() => {
                  setOpenWeekKey(isOpen ? null : weekKey);
                  if (!isOpen) setOpenDayKey(null);
                }}
                className="w-full flex items-center gap-3 px-3.5 sm:px-4 py-3.5 text-left transition-colors hover:bg-black/[0.03] theme-light:hover:bg-black/[0.03]"
              >
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{
                    background: isCurrentWeek
                      ? 'var(--color-primary)'
                      : 'color-mix(in srgb, var(--color-text-primary) 8%, transparent)',
                    color: isCurrentWeek ? '#000' : 'var(--color-primary)',
                  }}
                >
                  <Calendar className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-semibold tracking-wider" style={{ color: 'var(--color-primary)' }}>
                      НЕДЕЛЯ {wi + 1}
                    </span>
                    {isCurrentWeek && (
                      <span className="text-[10px] font-mono opacity-75" style={{ color: 'var(--color-text-secondary)' }}>
                        · текущая
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold font-mono truncate" style={{ color: 'var(--color-text-primary)' }}>
                    {formatShortDateKR(weekStart)} — {formatShortDateKR(weekEnd)}
                  </div>
                </div>

                {/* Status summary badges for the week */}
                <div className="hidden sm:flex items-center gap-2 text-[10px] font-mono flex-shrink-0">
                  {planned > 0 && (
                    <span className="inline-flex items-center gap-1" style={{ color: '#00b4d8' }}>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00b4d8]" />
                      {planned}
                    </span>
                  )}
                  {published > 0 && (
                    <span className="inline-flex items-center gap-1" style={{ color: '#16a34a' }}>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#16a34a]" />
                      {published}
                    </span>
                  )}
                </div>

                <span
                  className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold flex-shrink-0"
                  style={{
                    background:
                      total > 0
                        ? 'color-mix(in srgb, var(--color-primary) 14%, transparent)'
                        : 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                    color: total > 0 ? 'var(--color-primary)' : 'var(--color-text-tertiary)',
                  }}
                >
                  {total}
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`}
                  style={{ color: 'var(--color-text-tertiary)' }}
                />
              </button>

              {/* Days — CSS grid-rows expand */}
              <div className={`grid transition-[grid-template-rows] duration-200 ease-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                <div className="overflow-hidden min-h-0">
                  <div className="px-2.5 sm:px-3 pb-3 space-y-1.5">
                    {Array.from({ length: 7 }, (_, di) => {
                      const day = addDays(weekStart, di);
                      const dayKey = formatShort(day);
                      const cellKey = dayKeyOf(day);
                      const dayPosts = postsForDay(day);
                      const isDayOpen = openDayKey === dayKey || dropDayKey === cellKey;
                      const isToday = sameDay(day, today);
                      const isWeekend = di >= 5;
                      const isDropTarget = dropDayKey === cellKey;

                      return (
                        <div
                          key={dayKey}
                          onDragOver={(e) => {
                            if (!canEdit) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dropDayKey !== cellKey) setDropDayKey(cellKey);
                          }}
                          onDragLeave={(e) => {
                            if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                            if (dropDayKey === cellKey) setDropDayKey(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDropDayKey(null);
                            if (!canEdit) return;
                            const postId = readDraggedPostId(e);
                            if (postId) {
                              onMovePostDate(postId, day);
                              setOpenDayKey(dayKey);
                            }
                          }}
                          className="rounded-xl border transition-colors overflow-hidden"
                          style={{
                            background: isDropTarget
                              ? 'color-mix(in srgb, var(--color-primary) 12%, transparent)'
                              : isToday
                                ? 'color-mix(in srgb, var(--color-primary) 6%, transparent)'
                                : 'transparent',
                            borderColor: isDropTarget
                              ? 'var(--color-primary)'
                              : isToday
                                ? 'color-mix(in srgb, var(--color-primary) 32%, transparent)'
                                : 'color-mix(in srgb, var(--color-border) 35%, transparent)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setOpenDayKey(isDayOpen ? null : dayKey)}
                            className="w-full flex items-center gap-2 sm:gap-3 px-2.5 sm:px-3 py-2.5 min-h-[42px] text-left transition-colors hover:bg-black/[0.03]"
                          >
                            <span
                              className="text-xs font-mono font-bold w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                              style={
                                isToday
                                  ? { background: 'var(--color-primary)', color: '#000' }
                                  : isWeekend
                                    ? { color: 'var(--color-danger)', background: 'color-mix(in srgb, var(--color-danger) 10%, transparent)' }
                                    : {
                                        color: 'var(--color-text-secondary)',
                                        background: 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                                      }
                              }
                            >
                              {day.getDate()}
                            </span>
                            <span
                              className="flex-1 text-[11px] sm:text-xs md:text-sm font-mono truncate"
                              style={{ color: isWeekend ? 'var(--color-text-secondary)' : 'var(--color-text-primary)' }}
                            >
                              {day.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}, {WEEKDAYS[di]}
                            </span>
                            {isToday && (
                              <span
                                className="hidden sm:inline text-[9px] font-mono font-bold px-1.5 py-0.5 rounded flex-shrink-0"
                                style={{
                                  background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                                  color: 'var(--color-primary)',
                                }}
                              >
                                СЕГОДНЯ
                              </span>
                            )}
                            <span
                              className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded flex-shrink-0"
                              style={{
                                background: dayPosts.length
                                  ? 'color-mix(in srgb, var(--color-accent) 14%, transparent)'
                                  : 'transparent',
                                color: dayPosts.length ? 'var(--color-accent)' : 'var(--color-text-tertiary)',
                              }}
                            >
                              {dayPosts.length}
                            </span>
                            {canEdit && (
                              <span
                                role="button"
                                tabIndex={0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCreateForDate(day);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.stopPropagation();
                                    onCreateForDate(day);
                                  }
                                }}
                                className="p-1.5 rounded-md hover:bg-white/10 theme-light:hover:bg-black/5 transition-colors flex-shrink-0"
                                style={{ color: 'var(--color-text-secondary)' }}
                                title="Добавить пост на этот день"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </span>
                            )}
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform duration-200 flex-shrink-0 ${isDayOpen ? 'rotate-180' : ''}`}
                              style={{ color: 'var(--color-text-tertiary)' }}
                            />
                          </button>

                          {/* Posts inside day */}
                          <div className={`grid transition-[grid-template-rows] duration-200 ease-out ${isDayOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                            <div className="overflow-hidden min-h-0">
                              <div className="px-3 pb-3 space-y-2">
                                {dayPosts.length === 0 ? (
                                  <EmptyState
                                    title="Нет постов"
                                    description={canEdit ? 'Перетащите пост сюда или создайте новый.' : 'В этот день публикаций нет.'}
                                    actionLabel={canEdit ? 'СОЗДАТЬ ПОСТ' : undefined}
                                    onAction={canEdit ? () => onCreateForDate(day) : undefined}
                                  />
                                ) : (
                                  dayPosts.map((post) => {
                                    const plainText = stripHtml(post.content);
                                    const stMeta = getStatusMeta(post.status);
                                    const d = post.scheduledDate ? parseLocalDate(post.scheduledDate) : null;
                                    const timeLabel = d && hasExplicitTime(post.scheduledDate) ? formatTimeShort(d) : null;
                                    return (
                                      <div
                                        key={post.id}
                                        draggable={canEdit}
                                        onDragStart={(e) => {
                                          e.dataTransfer.setData(POST_DND_MIME, post.id);
                                          e.dataTransfer.setData('text/plain', post.id);
                                          e.dataTransfer.effectAllowed = 'move';
                                        }}
                                        onDragEnd={() => setDropDayKey(null)}
                                        className="cp-post-card rounded-xl border p-3"
                                        style={{
                                          borderColor: 'color-mix(in srgb, var(--color-border) 50%, transparent)',
                                          borderLeft: `3px solid ${stMeta.color}`,
                                        }}
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <PlatformBadges post={post} size="xs" />
                                            {timeLabel && (
                                              <span
                                                className="text-[10px] font-mono px-1.5 py-0.5 rounded"
                                                style={{
                                                  backgroundColor: 'color-mix(in srgb, var(--color-text-primary) 7%, transparent)',
                                                  color: 'var(--color-text-secondary)',
                                                }}
                                              >
                                                {timeLabel}
                                              </span>
                                            )}
                                          </div>
                                          <StatusPill
                                            status={post.status}
                                            canEdit={canEdit}
                                            compact
                                            onChange={(next) => onQuickStatusChange(post.id, next)}
                                          />
                                        </div>

                                        <div
                                          className="text-sm font-semibold mb-1 cursor-pointer hover:underline"
                                          style={{ color: 'var(--color-text-primary)' }}
                                          onClick={() => onEdit(post)}
                                        >
                                          {post.title}
                                        </div>

                                        {plainText && (
                                          <p
                                            className="text-xs line-clamp-2 mb-2.5 leading-relaxed"
                                            style={{ color: 'var(--color-text-secondary)' }}
                                          >
                                            {plainText}
                                          </p>
                                        )}

                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => handleCopy(post)}
                                            className="cp-mini-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono"
                                          >
                                            {copiedId === post.id ? <CopyCheck className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                                            {copiedId === post.id ? 'СКОПИРОВАНО' : 'ТЕКСТ'}
                                          </button>
                                          {canEdit && (
                                            <>
                                              <button
                                                type="button"
                                                onClick={() => onEdit(post)}
                                                className="cp-mini-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono"
                                              >
                                                <Edit className="w-3 h-3" /> ИЗМЕНИТЬ
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => onDuplicate(post)}
                                                className="cp-mini-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono"
                                              >
                                                <Copy className="w-3 h-3" /> КОПИЯ
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => onDelete(post.id)}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono transition-colors text-red-500 hover:bg-red-500/10"
                                              >
                                                <Trash2 className="w-3 h-3" /> УДАЛИТЬ
                                              </button>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
