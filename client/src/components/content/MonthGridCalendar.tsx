import { useMemo, useState, useRef } from 'react';
import { ChevronLeft, ChevronRight, Clock, Plus } from 'lucide-react';
import type { ContentPost } from '../../types';
import {
  dayKeyOf,
  getPlatformMeta,
  getPrimaryPlatform,
  getStatusMeta,
  hasExplicitTime,
  formatTimeShort,
  parseLocalDate,
  readDraggedPostId,
  POST_DND_MIME,
} from './contentHelpers';

const DAYS_OF_WEEK = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];
const MONTHS = [
  'ЯНВАРЬ', 'ФЕВРАЛЬ', 'МАРТ', 'АПРЕЛЬ', 'МАЙ', 'ИЮНЬ',
  'ИЮЛЬ', 'АВГУСТ', 'СЕНТЯБРЬ', 'ОКТЯБРЬ', 'НОЯБРЬ', 'ДЕКАБРЬ',
];

interface MonthGridCalendarProps {
  currentDate: Date;
  selectedDate: Date | null;
  postsByDate: Map<string, ContentPost[]>;
  canEdit: boolean;
  onSelectDay: (date: Date) => void;
  onOpenDayModal: (date: Date) => void;
  onQuickAddForDate: (date: Date) => void;
  onOpenPost: (post: ContentPost) => void;
  onContextMenu: (e: React.MouseEvent, date: Date) => void;
  onMovePostDate: (postId: string, targetDate: Date) => void;
  onMonthChange: (nextDate: Date) => void;
  onGoToToday: () => void;
}

export default function MonthGridCalendar({
  currentDate,
  selectedDate,
  postsByDate,
  canEdit,
  onSelectDay,
  onOpenDayModal,
  onQuickAddForDate,
  onOpenPost,
  onContextMenu,
  onMovePostDate,
  onMonthChange,
  onGoToToday,
}: MonthGridCalendarProps) {
  const [dropDayKey, setDropDayKey] = useState<string | null>(null);
  const [slideDir, setSlideDir] = useState<'next' | 'prev' | null>(null);
  const slideTimerRef = useRef<number | null>(null);

  const navigateMonth = (dir: 'prev' | 'next') => {
    setSlideDir(dir);
    if (slideTimerRef.current) window.clearTimeout(slideTimerRef.current);
    slideTimerRef.current = window.setTimeout(() => setSlideDir(null), 180);
    const offset = dir === 'prev' ? -1 : 1;
    const next = new Date(currentDate.getFullYear(), currentDate.getMonth() + offset, 1);
    onMonthChange(next);
  };

  const goToday = () => {
    setSlideDir('next');
    if (slideTimerRef.current) window.clearTimeout(slideTimerRef.current);
    slideTimerRef.current = window.setTimeout(() => setSlideDir(null), 180);
    onGoToToday();
  };

  const { leadingBlanks, cells } = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const rawFirst = new Date(year, month, 1).getDay();
    const firstDay = rawFirst === 0 ? 6 : rawFirst - 1;
    const todayKey = dayKeyOf(new Date());

    const list: Array<{
      day: number;
      date: Date;
      key: string;
      dayPosts: ContentPost[];
      isToday: boolean;
      isSelected: boolean;
      isWeekend: boolean;
    }> = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month, day);
      const key = dayKeyOf(date);
      const dayPosts = (postsByDate.get(key) ?? [])
        .slice()
        .sort((a, b) => {
          const ta = a.scheduledDate ? parseLocalDate(a.scheduledDate).getTime() : 0;
          const tb = b.scheduledDate ? parseLocalDate(b.scheduledDate).getTime() : 0;
          return ta - tb;
        });
      const dayOfWeek = (firstDay + day - 1) % 7;
      list.push({
        day,
        date,
        key,
        dayPosts,
        isToday: todayKey === key,
        isSelected: !!selectedDate && dayKeyOf(selectedDate) === key,
        isWeekend: dayOfWeek >= 5,
      });
    }

    return { leadingBlanks: firstDay, cells: list };
  }, [currentDate, selectedDate, postsByDate]);

  return (
    <div className="nx-panel p-3 sm:p-4 md:p-5">
      {/* Month navigation bar */}
      <div className="flex items-center justify-between gap-2 mb-4 md:mb-5">
        <button
          type="button"
          onClick={() => navigateMonth('prev')}
          className="p-2.5 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border transition-colors nx-press cp-nav-btn"
          aria-label="Предыдущий месяц"
        >
          <ChevronLeft className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
        </button>

        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <h2
            className="text-base sm:text-xl md:text-2xl font-bold font-mono tracking-wide truncate"
            style={{ color: 'var(--color-text-primary)' }}
          >
            {MONTHS[currentDate.getMonth()]} {currentDate.getFullYear()}
          </h2>
          <button
            type="button"
            onClick={goToday}
            className="px-2.5 sm:px-3 py-1.5 min-h-[34px] rounded-lg text-[11px] font-mono font-semibold border transition-colors nx-press flex items-center gap-1.5 flex-shrink-0"
            style={{
              color: 'var(--color-primary)',
              backgroundColor: 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
              borderColor: 'color-mix(in srgb, var(--color-primary) 28%, transparent)',
            }}
          >
            <Clock className="w-3 h-3" />
            <span className="hidden sm:inline">СЕГОДНЯ</span>
            <span className="sm:hidden">СЕГ.</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => navigateMonth('next')}
          className="p-2.5 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border transition-colors nx-press cp-nav-btn"
          aria-label="Следующий месяц"
        >
          <ChevronRight className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
        </button>
      </div>

      {/* Weekday header */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5 md:gap-2 mb-2">
        {DAYS_OF_WEEK.map((label, idx) => {
          const weekend = idx >= 5;
          return (
            <div
              key={label}
              className="text-center text-[10px] sm:text-[11px] font-mono font-semibold py-1.5 tracking-wider select-none"
              style={{
                color: weekend ? 'var(--color-danger)' : 'var(--color-text-tertiary)',
                opacity: weekend ? 0.85 : 1,
              }}
            >
              {label}
            </div>
          );
        })}
      </div>

      {/* Calendar grid with directional month transition */}
      <div
        className={`grid grid-cols-7 gap-1 sm:gap-1.5 md:gap-2 ${
          slideDir === 'next' ? 'cp-cal-slide-next' : slideDir === 'prev' ? 'cp-cal-slide-prev' : ''
        }`}
      >
        {Array.from({ length: leadingBlanks }, (_, i) => (
          <div key={`blank-${i}`} className="min-h-[68px] sm:min-h-[84px] md:min-h-[118px] rounded-xl cp-blank-cell" />
        ))}

        {cells.map(({ day, date, key, dayPosts, isToday, isSelected, isWeekend }) => {
          const isDropTarget = dropDayKey === key;
          const desktopVisible = dayPosts.slice(0, 3);
          const extraCount = dayPosts.length - desktopVisible.length;

          return (
            <div
              key={key}
              onClick={() => {
                onSelectDay(date);
                if (window.innerWidth < 768) onOpenDayModal(date);
              }}
              onDoubleClick={() => {
                if (window.innerWidth >= 768) onOpenDayModal(date);
              }}
              onContextMenu={(e) => onContextMenu(e, date)}
              onDragOver={(e) => {
                if (!canEdit) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dropDayKey !== key) setDropDayKey(key);
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                if (dropDayKey === key) setDropDayKey(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDropDayKey(null);
                if (!canEdit) return;
                const postId = readDraggedPostId(e);
                if (postId) onMovePostDate(postId, date);
              }}
              className={`cp-day-cell group relative rounded-xl border transition-colors cursor-pointer select-none [touch-action:manipulation] min-h-[68px] sm:min-h-[84px] md:min-h-[118px] p-1.5 flex flex-col ${
                isWeekend ? 'is-weekend' : ''
              } ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''} ${isDropTarget ? 'is-drop-target' : ''}`}
            >
              {/* Top row: day number + quick add */}
              <div className="flex items-center justify-between gap-1 mb-1 relative z-10">
                <span
                  className={`text-xs sm:text-sm font-mono font-bold w-6 h-6 sm:w-7 sm:h-7 rounded-lg inline-flex items-center justify-center transition-colors ${
                    isToday ? 'cp-day-num-today' : isWeekend ? 'cp-day-num-weekend' : ''
                  }`}
                  style={!isToday && !isWeekend ? { color: 'var(--color-text-secondary)' } : undefined}
                >
                  {day}
                </span>

                {canEdit && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectDay(date);
                      onQuickAddForDate(date);
                    }}
                    className="w-6 h-6 rounded-md inline-flex items-center justify-center cp-day-add opacity-0 group-hover:opacity-100 focus:opacity-100 max-md:opacity-60 transition-opacity"
                    title={`Добавить пост на ${day}`}
                    aria-label={`Добавить пост на ${day}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Desktop (md+): real post chips inside day cell */}
              <div className="hidden md:flex flex-col gap-1 flex-1 min-h-0 overflow-hidden relative z-10">
                {desktopVisible.map((post) => {
                  const plat = getPlatformMeta(getPrimaryPlatform(post));
                  const st = getStatusMeta(post.status);
                  const postDate = post.scheduledDate ? parseLocalDate(post.scheduledDate) : null;
                  const showTime = postDate && hasExplicitTime(post.scheduledDate);

                  return (
                    <div
                      key={post.id}
                      draggable={canEdit}
                      onDragStart={(e) => {
                        e.stopPropagation();
                        e.dataTransfer.setData(POST_DND_MIME, post.id);
                        e.dataTransfer.setData('text/plain', post.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => setDropDayKey(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectDay(date);
                        onOpenPost(post);
                      }}
                      className="cp-post-chip flex items-center gap-1.5 px-1.5 py-1 rounded-md text-left min-w-0 cursor-pointer"
                      style={{ borderLeft: `2.5px solid ${plat.color}` }}
                      title={`${post.title} · ${plat.shortLabel} · ${st.label}`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: st.color }}
                      />
                      {showTime && (
                        <span
                          className="text-[9px] font-mono flex-shrink-0 opacity-75"
                          style={{ color: 'var(--color-text-secondary)' }}
                        >
                          {formatTimeShort(postDate)}
                        </span>
                      )}
                      <span
                        className="text-[11px] font-medium truncate leading-tight flex-1"
                        style={{ color: 'var(--color-text-primary)' }}
                      >
                        {post.title}
                      </span>
                    </div>
                  );
                })}

                {extraCount > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectDay(date);
                      onOpenDayModal(date);
                    }}
                    className="text-left px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded hover:underline"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    + ещё {extraCount}
                  </button>
                )}
              </div>

              {/* Mobile (< md): compact status dots + mini pills */}
              <div className="flex md:hidden flex-wrap items-center gap-1 mt-auto relative z-10">
                {dayPosts.slice(0, 3).map((post) => {
                  const plat = getPlatformMeta(getPrimaryPlatform(post));
                  return (
                    <span
                      key={post.id}
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: plat.color }}
                    />
                  );
                })}
                {dayPosts.length > 0 && (
                  <span
                    className="text-[10px] font-mono font-bold ml-auto leading-none"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    {dayPosts.length}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Compact footer legend — only what's needed */}
      <div className="mt-4 pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono cp-subborder">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--color-text-tertiary)' }}>
            <span className="w-2 h-2 rounded-full bg-[#8b8fa3]" /> Черновик
          </span>
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--color-text-tertiary)' }}>
            <span className="w-2 h-2 rounded-full bg-[#00b4d8]" /> План
          </span>
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--color-text-tertiary)' }}>
            <span className="w-2 h-2 rounded-full bg-[#16a34a]" /> Опубликован
          </span>
        </div>
        <span className="hidden md:inline" style={{ color: 'var(--color-text-tertiary)' }}>
          {canEdit ? 'Перетащите пост на другой день' : 'Режим просмотра'}
        </span>
      </div>
    </div>
  );
}
