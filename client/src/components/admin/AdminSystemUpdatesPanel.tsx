import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles, Bug, Zap, RefreshCw, Pencil, Trash2, Pin, ExternalLink,
  Search, X, Clock, Plus, ArrowRight, ScrollText,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { systemUpdatesApi } from '../../services/api';
import { showToast, useNexusConfirm, ConfirmModal } from '../ui/NexusModal';
import SystemUpdateForm, { type SystemUpdateFormPayload } from './SystemUpdateForm';
import {
  SYSTEM_UPDATE_CATEGORIES,
  getUpdateCategoryMeta,
  formatUpdateDateLabel,
  formatUpdateFullDate,
} from '../../config/systemUpdates';
import type { SystemUpdate, SystemUpdateCategory, SystemUpdateCounts } from '../../types';

type FilterTab = 'all' | SystemUpdateCategory;

const EMPTY_COUNTS: SystemUpdateCounts = { total: 0, feature: 0, bug: 0, optimization: 0 };

interface AdminSystemUpdatesPanelProps {
  mode?: 'full' | 'compact';
  onOpenFull?: () => void;
  onCountChange?: (total: number) => void;
}

export default function AdminSystemUpdatesPanel({
  mode = 'full',
  onOpenFull,
  onCountChange,
}: AdminSystemUpdatesPanelProps) {
  const { themeName } = useTheme();
  const isLight = themeName === 'office-light';
  const isCompact = mode === 'compact';

  const [updates, setUpdates] = useState<SystemUpdate[]>([]);
  const [counts, setCounts] = useState<SystemUpdateCounts>(EMPTY_COUNTS);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [editingItem, setEditingItem] = useState<SystemUpdate | null>(null);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const formBoxRef = useRef<HTMLDivElement>(null);

  const { confirmState, showConfirm, closeConfirm } = useNexusConfirm();

  const loadUpdates = useCallback(async () => {
    try {
      const res = await systemUpdatesApi.getAll({ limit: 200 });
      if (res.success && res.data) {
        setUpdates(res.data.updates || []);
        const nextCounts = res.data.counts || EMPTY_COUNTS;
        setCounts(nextCounts);
        onCountChange?.(nextCounts.total);
      }
    } catch {
      showToast('Не удалось загрузить обновления системы', 'error');
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    loadUpdates();
  }, [loadUpdates]);

  const handleFormSubmit = async (payload: SystemUpdateFormPayload) => {
    setSubmitting(true);
    try {
      if (editingItem) {
        const res = await systemUpdatesApi.update(editingItem.id, {
          category: payload.category,
          content: payload.content,
          isPinned: payload.isPinned,
          updateDate: payload.updateDate,
        });
        if (res.success && res.data) {
          setEditingItem(null);
          showToast('Обновление сохранено', 'success');
          await loadUpdates();
        } else {
          showToast(res.error || 'Не удалось сохранить', 'error');
        }
      } else {
        const res = await systemUpdatesApi.create({
          category: payload.category,
          content: payload.content,
          isPinned: payload.isPinned,
        });
        if (res.success && res.data) {
          showToast('Обновление добавлено на дашборд', 'success');
          await loadUpdates();
        } else {
          showToast(res.error || 'Не удалось добавить', 'error');
        }
      }
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Ошибка сохранения обновления', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePin = async (item: SystemUpdate) => {
    try {
      const res = await systemUpdatesApi.update(item.id, { isPinned: !item.isPinned });
      if (res.success) {
        showToast(item.isPinned ? 'Откреплено' : 'Закреплено сверху', 'info');
        await loadUpdates();
      }
    } catch {
      showToast('Ошибка изменения закрепления', 'error');
    }
  };

  const handleDelete = (item: SystemUpdate) => {
    const preview = item.content.length > 70 ? `${item.content.slice(0, 70)}…` : item.content;
    showConfirm(
      'УДАЛИТЬ ОБНОВЛЕНИЕ?',
      `Запись «${preview}» исчезнет с дашборда у всех пользователей.`,
      async () => {
        try {
          const res = await systemUpdatesApi.delete(item.id);
          if (res.success) {
            if (editingItem?.id === item.id) setEditingItem(null);
            showToast('Обновление удалено', 'success');
            await loadUpdates();
          } else {
            showToast(res.error || 'Не удалось удалить', 'error');
          }
        } catch {
          showToast('Ошибка удаления', 'error');
        }
      },
      'danger',
    );
  };

  const startEdit = (item: SystemUpdate) => {
    setEditingItem(item);
    formBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const filteredUpdates = useMemo(() => {
    let list = updates;
    if (!isCompact && filter !== 'all') {
      list = list.filter((u) => u.category === filter);
    }
    if (!isCompact && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (u) => u.content.toLowerCase().includes(q) || u.createdByName.toLowerCase().includes(q),
      );
    }
    if (isCompact) {
      return list.slice(0, 6);
    }
    return list;
  }, [updates, filter, search, isCompact]);

  const statItems: Array<{ label: string; count: number; color: string; icon: typeof Sparkles }> = [
    { label: 'Всего записей', count: counts.total, color: 'var(--color-primary)', icon: ScrollText },
    { label: 'Фичи', count: counts.feature, color: getUpdateCategoryMeta('feature', isLight).color, icon: Sparkles },
    { label: 'Баги', count: counts.bug, color: getUpdateCategoryMeta('bug', isLight).color, icon: Bug },
    { label: 'Оптимизация', count: counts.optimization, color: getUpdateCategoryMeta('optimization', isLight).color, icon: Zap },
  ];

  return (
    <div className={isCompact ? 'glass rounded-xl p-4 space-y-4' : 'space-y-4'}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h3
            className="font-mono text-xs font-bold tracking-wider flex items-center gap-2"
            style={{ color: 'var(--color-primary)' }}
          >
            <ScrollText className="w-4 h-4" />
            {isCompact ? 'ОБНОВЛЕНИЯ НА ДАШБОРДЕ' : 'ОБНОВЛЕНИЯ СИСТЕМЫ · ДАШБОРД'}
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-bold"
              style={{
                background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)',
                border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)',
              }}
            >
              {counts.total}
            </span>
          </h3>
          <p className="font-mono text-[10px] mt-1" style={{ color: 'var(--color-text-tertiary)' }}>
            {isCompact
              ? 'Новые записи с датой автоматически появляются на дашборде поверх глобусов'
              : 'Публикуйте фичи, исправления багов и оптимизации — пользователи сразу увидят их на главной странице'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/"
            className="cp-mini-btn nx-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono"
            title="Посмотреть, как окно обновлений выглядит на дашборде"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>ДАШБОРД</span>
          </Link>

          <button
            type="button"
            onClick={() => loadUpdates()}
            disabled={loading}
            className="cp-mini-btn nx-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono disabled:opacity-50"
            title="Обновить список"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {isCompact && onOpenFull && (
            <button
              type="button"
              onClick={onOpenFull}
              className="cp-mini-btn nx-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold"
              style={{ color: 'var(--color-primary)' }}
            >
              <span>ВСЕ ЗАПИСИ</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Stats strip (full mode) */}
      {!isCompact && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {statItems.map((s) => (
            <div
              key={s.label}
              className="nx-panel p-3.5 flex items-center gap-3"
            >
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{
                  background: `color-mix(in srgb, ${s.color} 13%, transparent)`,
                  border: `1px solid color-mix(in srgb, ${s.color} 30%, transparent)`,
                  color: s.color,
                }}
              >
                <s.icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider truncate" style={{ color: 'var(--color-text-tertiary)' }}>
                  {s.label}
                </div>
                <div className="font-mono text-lg font-bold leading-tight" style={{ color: s.color }}>
                  {s.count}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main workspace: Form + List */}
      <div className={isCompact ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-start' : 'space-y-4'}>
        {/* Form card */}
        <div
          ref={formBoxRef}
          className={
            isCompact
              ? 'relative z-30 rounded-xl p-3.5'
              : 'relative z-30 nx-panel p-4 sm:p-5'
          }
          style={
            isCompact
              ? {
                  background: isLight ? 'rgba(15, 118, 110, 0.04)' : 'rgba(0, 0, 0, 0.22)',
                  border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
                }
              : undefined
          }
        >
          {!isCompact && (
            <div className="flex items-center gap-2 mb-3.5">
              <Plus className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
              <h4 className="font-mono text-xs font-bold tracking-wider uppercase" style={{ color: 'var(--color-text-primary)' }}>
                {editingItem ? 'РЕДАКТИРОВАНИЕ ОБНОВЛЕНИЯ' : 'ДОБАВИТЬ НОВОЕ ОБНОВЛЕНИЕ'}
              </h4>
            </div>
          )}
          <SystemUpdateForm
            editingItem={editingItem}
            submitting={submitting}
            onSubmit={handleFormSubmit}
            onCancelEdit={() => setEditingItem(null)}
            compact={isCompact}
          />
        </div>

        {/* List section */}
        <div className={isCompact ? 'relative z-10 space-y-2.5' : 'relative z-10 nx-panel p-4 sm:p-5 space-y-3.5'}>
          {/* Filters & search (full mode) */}
          {!isCompact && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <ListFilterButton
                  label="Все"
                  count={counts.total}
                  active={filter === 'all'}
                  onClick={() => setFilter('all')}
                />
                {SYSTEM_UPDATE_CATEGORIES.map((cat) => {
                  const meta = getUpdateCategoryMeta(cat.id, isLight);
                  const Icon = meta.icon;
                  const c = cat.id === 'feature' ? counts.feature : cat.id === 'bug' ? counts.bug : counts.optimization;
                  return (
                    <ListFilterButton
                      key={cat.id}
                      label={cat.label}
                      count={c}
                      active={filter === cat.id}
                      onClick={() => setFilter(cat.id)}
                      color={meta.color}
                      icon={<Icon className="w-3 h-3" />}
                    />
                  );
                })}
              </div>

              <div className="relative sm:w-60 flex-shrink-0">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--color-text-tertiary)' }}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Поиск по записям…"
                  className="w-full pl-8 pr-7 py-1.5 rounded-xl cp-field text-xs font-mono"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5"
                    style={{ color: 'var(--color-text-tertiary)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {isCompact && (
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--color-text-secondary)' }}>
                ПОСЛЕДНИЕ ЗАПИСИ
              </span>
              {counts.total > 6 && onOpenFull && (
                <button
                  type="button"
                  onClick={onOpenFull}
                  className="font-mono text-[10px] hover:underline"
                  style={{ color: 'var(--color-primary)' }}
                >
                  ещё {counts.total - 6} →
                </button>
              )}
            </div>
          )}

          {/* Entries */}
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-16 rounded-xl animate-pulse"
                  style={{
                    background: isLight ? 'rgba(15, 118, 110, 0.05)' : 'rgba(255, 255, 255, 0.04)',
                  }}
                />
              ))}
            </div>
          ) : filteredUpdates.length === 0 ? (
            <div className="py-8 text-center space-y-1.5">
              <p className="font-mono text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                {updates.length === 0 ? '// обновлений пока нет' : '// по выбранному фильтру ничего не найдено'}
              </p>
              <p className="font-mono text-[10px]" style={{ color: 'var(--color-text-tertiary)' }}>
                {updates.length === 0
                  ? 'Добавьте первую запись в форме слева — она сразу появится на дашборде'
                  : 'Попробуйте сбросить фильтр или изменить запрос'}
              </p>
            </div>
          ) : (
            <div className={`space-y-2 ${isCompact ? 'max-h-[320px]' : 'max-h-[560px]'} overflow-y-auto pr-1`}>
              <AnimatePresence initial={false}>
                {filteredUpdates.map((item) => {
                  const meta = getUpdateCategoryMeta(item.category, isLight);
                  const Icon = meta.icon;
                  const isEditing = editingItem?.id === item.id;
                  const dateLabel = formatUpdateDateLabel(item.updateDate || item.createdAt);
                  const fullDate = formatUpdateFullDate(item.updateDate || item.createdAt);

                  return (
                    <motion.div
                      key={item.id}
                      layout="position"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.18 }}
                      className="relative rounded-xl pl-3.5 pr-3 py-2.5 transition-colors"
                      style={{
                        background: isEditing
                          ? `color-mix(in srgb, var(--color-primary) ${isLight ? '10%' : '12%'}, transparent)`
                          : isLight
                            ? 'rgba(255, 255, 255, 0.86)'
                            : 'rgba(255, 255, 255, 0.03)',
                        border: isEditing
                          ? '1px solid var(--color-primary)'
                          : isLight
                            ? '1px solid rgba(15, 23, 42, 0.09)'
                            : '1px solid rgba(255, 255, 255, 0.07)',
                      }}
                    >
                      {/* Left category stripe */}
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                        style={{ background: meta.color }}
                      />

                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[10px] font-bold uppercase"
                            style={{
                              background: `color-mix(in srgb, ${meta.color} ${isLight ? '13%' : '15%'}, transparent)`,
                              color: meta.color,
                              border: `1px solid color-mix(in srgb, ${meta.color} 32%, transparent)`,
                            }}
                          >
                            <Icon className="w-3 h-3" />
                            {meta.badge}
                          </span>

                          <span
                            className="inline-flex items-center gap-1 font-mono text-[10px]"
                            style={{ color: 'var(--color-text-tertiary)' }}
                            title={fullDate}
                          >
                            <Clock className="w-3 h-3 opacity-75" />
                            {dateLabel}
                          </span>

                          {item.isPinned && (
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[9px] font-bold uppercase"
                              style={{
                                background: 'color-mix(in srgb, var(--color-accent) 12%, transparent)',
                                color: 'var(--color-accent)',
                                border: '1px solid color-mix(in srgb, var(--color-accent) 32%, transparent)',
                              }}
                            >
                              <Pin className="w-2.5 h-2.5" />
                              TOP
                            </span>
                          )}

                          {item.createdByName && !isCompact && (
                            <span className="font-mono text-[10px]" style={{ color: 'var(--color-text-tertiary)' }}>
                              · {item.createdByName}
                            </span>
                          )}
                        </div>

                        {/* Row actions */}
                        <div className="flex items-center gap-1 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTogglePin(item)}
                            className="p-1.5 rounded-lg transition-colors hover:bg-white/10"
                            style={{ color: item.isPinned ? 'var(--color-accent)' : 'var(--color-text-tertiary)' }}
                            title={item.isPinned ? 'Открепить' : 'Закрепить сверху'}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            className="p-1.5 rounded-lg transition-colors hover:bg-white/10"
                            style={{ color: isEditing ? 'var(--color-primary)' : 'var(--color-text-secondary)' }}
                            title="Редактировать"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            className="p-1.5 rounded-lg transition-colors hover:bg-red-500/15 text-red-400 hover:text-red-300"
                            title="Удалить"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <p
                        className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words mt-1.5"
                        style={{ color: 'var(--color-text-primary)', fontFamily: 'var(--font-body)' }}
                      >
                        {item.content}
                      </p>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        type={confirmState.type}
        onConfirm={() => {
          confirmState.onConfirm();
          closeConfirm();
        }}
        onCancel={closeConfirm}
      />
    </div>
  );
}

function ListFilterButton({
  label,
  count,
  active,
  onClick,
  color,
  icon,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  color?: string;
  icon?: React.ReactNode;
}) {
  const accent = color || 'var(--color-primary)';
  return (
    <button
      type="button"
      onClick={onClick}
      className="nx-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-mono text-[11px] font-semibold transition-colors"
      style={{
        background: active
          ? `color-mix(in srgb, ${accent} 15%, transparent)`
          : 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
        color: active ? accent : 'var(--color-text-secondary)',
        border: active
          ? `1px solid color-mix(in srgb, ${accent} 40%, transparent)`
          : '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
      }}
    >
      {icon}
      <span>{label}</span>
      <span className="opacity-75 text-[10px]">({count})</span>
    </button>
  );
}
