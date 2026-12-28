import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Calendar, ChevronDown, Check, Send, X, Pin, Clock, Pencil, Sparkles,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import {
  SYSTEM_UPDATE_CATEGORIES,
  getUpdateCategoryMeta,
  formatUpdateFullDate,
  getLocalTimezone,
  toLocalDateInputValue,
} from '../../config/systemUpdates';
import type { SystemUpdate, SystemUpdateCategory } from '../../types';

export interface SystemUpdateFormPayload {
  category: SystemUpdateCategory;
  content: string;
  isPinned: boolean;
  updateDate?: string;
}

interface SystemUpdateFormProps {
  editingItem?: SystemUpdate | null;
  submitting: boolean;
  onSubmit: (payload: SystemUpdateFormPayload) => Promise<void> | void;
  onCancelEdit?: () => void;
  compact?: boolean;
}

const MAX_LENGTH = 2000;

export default function SystemUpdateForm({
  editingItem,
  submitting,
  onSubmit,
  onCancelEdit,
  compact = false,
}: SystemUpdateFormProps) {
  const { themeName } = useTheme();
  const isLight = themeName === 'office-light';

  const [category, setCategory] = useState<SystemUpdateCategory>('feature');
  const [content, setContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [selectOpen, setSelectOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [enableCustomDate, setEnableCustomDate] = useState(false);
  const [customDate, setCustomDate] = useState('');

  const selectRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Keep automatic current date clock fresh while form is open
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Populate when entering edit mode
  useEffect(() => {
    if (editingItem) {
      setCategory(editingItem.category);
      setContent(editingItem.content);
      setIsPinned(Boolean(editingItem.isPinned));
      setEnableCustomDate(false);
      setCustomDate(toLocalDateInputValue(editingItem.updateDate || editingItem.createdAt));
      setTimeout(() => textareaRef.current?.focus(), 40);
    } else {
      setContent('');
      setIsPinned(false);
      setEnableCustomDate(false);
      setCustomDate('');
    }
  }, [editingItem]);

  // Close dropdown on click outside or Escape
  useEffect(() => {
    if (!selectOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (selectRef.current && !selectRef.current.contains(e.target as Node)) {
        setSelectOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [selectOpen]);

  const selectedMeta = getUpdateCategoryMeta(category, isLight);
  const SelectedIcon = selectedMeta.icon;

  const autoDateDisplay = editingItem
    ? formatUpdateFullDate(editingItem.updateDate || editingItem.createdAt)
    : now.toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: getLocalTimezone(),
      });

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || submitting) return;
    await onSubmit({
      category,
      content: trimmed,
      isPinned,
      updateDate: editingItem && enableCustomDate && customDate ? customDate : undefined,
    });
    if (!editingItem) {
      setContent('');
      setIsPinned(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={compact ? 'space-y-3' : 'space-y-4'}
    >
      {/* Top row: Auto Date + Category Dropdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* 1. ДАТА — АВТОМАТИЧЕСКИ */}
        <div>
          <label
            className="flex items-center justify-between font-mono text-[10px] font-semibold tracking-wider uppercase mb-1.5"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            <span>ДАТА</span>
            <span
              className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider"
              style={{
                background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)',
                color: 'var(--color-primary)',
                border: '1px solid color-mix(in srgb, var(--color-primary) 32%, transparent)',
              }}
            >
              АВТОМАТИЧЕСКИ
            </span>
          </label>

          <div
            className="min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-2"
            style={{
              background: isLight ? 'rgba(15, 118, 110, 0.06)' : 'rgba(0, 0, 0, 0.28)',
              border: '1px solid color-mix(in srgb, var(--color-border) 48%, transparent)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Calendar className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--color-primary)' }} />
              {editingItem && enableCustomDate ? (
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="cp-field rounded-lg px-2 py-1 text-xs font-mono w-full"
                />
              ) : (
                <span
                  className="font-mono text-xs truncate"
                  style={{ color: 'var(--color-text-primary)' }}
                  title={`Часовой пояс: ${getLocalTimezone()}`}
                >
                  {autoDateDisplay}
                </span>
              )}
            </div>

            {editingItem ? (
              <button
                type="button"
                onClick={() => setEnableCustomDate((v) => !v)}
                className="font-mono text-[10px] flex-shrink-0 hover:underline"
                style={{ color: 'var(--color-primary)' }}
              >
                {enableCustomDate ? 'Вернуть' : 'Изменить'}
              </button>
            ) : (
              <Clock className="w-3.5 h-3.5 flex-shrink-0 opacity-50" style={{ color: 'var(--color-text-tertiary)' }} />
            )}
          </div>
        </div>

        {/* 2. ТЕМА — ВЫПАДАЮЩИЙ СПИСОК (Фича / Баг / Оптимизация) */}
        <div ref={selectRef} className="relative">
          <label
            id="update-category-label"
            className="block font-mono text-[10px] font-semibold tracking-wider uppercase mb-1.5"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            ТЕМА
          </label>

          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={selectOpen}
            aria-labelledby="update-category-label"
            onClick={() => setSelectOpen((v) => !v)}
            className="w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-2 nx-press transition-colors"
            style={{
              background: isLight ? '#ffffff' : 'rgba(0, 0, 0, 0.34)',
              border: selectOpen
                ? `1px solid ${selectedMeta.color}`
                : '1px solid color-mix(in srgb, var(--color-border) 52%, transparent)',
              boxShadow: selectOpen ? `0 0 14px color-mix(in srgb, ${selectedMeta.color} 22%, transparent)` : 'none',
            }}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0"
                style={{
                  background: `color-mix(in srgb, ${selectedMeta.color} 16%, transparent)`,
                  color: selectedMeta.color,
                }}
              >
                <SelectedIcon className="w-3.5 h-3.5" />
              </span>
              <span
                className="font-mono text-xs font-bold truncate"
                style={{ color: selectedMeta.color }}
              >
                {selectedMeta.label}
              </span>
              <span
                className="font-mono text-[10px] truncate hidden sm:inline"
                style={{ color: 'var(--color-text-tertiary)' }}
              >
                — {selectedMeta.hint}
              </span>
            </span>
            <ChevronDown
              className={`w-4 h-4 flex-shrink-0 transition-transform duration-200 ${selectOpen ? 'rotate-180' : ''}`}
              style={{ color: 'var(--color-text-secondary)' }}
            />
          </button>

          <AnimatePresence>
            {selectOpen && (
              <motion.div
                role="listbox"
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={{ duration: 0.15 }}
                className="cp-status-menu absolute left-0 right-0 top-full mt-1.5 rounded-xl p-1.5 z-50 shadow-2xl"
              >
                {SYSTEM_UPDATE_CATEGORIES.map((cat) => {
                  const meta = getUpdateCategoryMeta(cat.id, isLight);
                  const Icon = meta.icon;
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        setCategory(cat.id);
                        setSelectOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-left transition-colors"
                      style={{
                        background: active
                          ? `color-mix(in srgb, ${meta.color} ${isLight ? '12%' : '15%'}, transparent)`
                          : 'transparent',
                      }}
                    >
                      <span
                        className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{
                          background: `color-mix(in srgb, ${meta.color} 15%, transparent)`,
                          color: meta.color,
                          border: `1px solid color-mix(in srgb, ${meta.color} 30%, transparent)`,
                        }}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div
                          className="font-mono text-xs font-bold leading-tight"
                          style={{ color: active ? meta.color : 'var(--color-text-primary)' }}
                        >
                          {meta.label}
                        </div>
                        <div
                          className="font-mono text-[10px] truncate mt-0.5"
                          style={{ color: 'var(--color-text-tertiary)' }}
                        >
                          {meta.hint}
                        </div>
                      </div>
                      {active && <Check className="w-4 h-4 flex-shrink-0" style={{ color: meta.color }} />}
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* 3. ЧТО БЫЛО СДЕЛАНО */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label
            htmlFor="system-update-content"
            className="font-mono text-[10px] font-semibold tracking-wider uppercase"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            ЧТО БЫЛО СДЕЛАНО
          </label>
          <span className="font-mono text-[10px]" style={{ color: 'var(--color-text-tertiary)' }}>
            {content.length}/{MAX_LENGTH}
          </span>
        </div>
        <textarea
          id="system-update-content"
          ref={textareaRef}
          value={content}
          onChange={(e) => setContent(e.target.value.slice(0, MAX_LENGTH))}
          onKeyDown={handleKeyDown}
          rows={compact ? 3 : 4}
          required
          placeholder="Например: Исправлена фильтрация заявок по дате, добавлена кнопка быстрого экспорта в PDF…"
          className="w-full px-3.5 py-2.5 rounded-xl text-sm resize-y outline-none transition-colors"
          style={{
            background: isLight ? '#ffffff' : 'rgba(0, 0, 0, 0.32)',
            border: '1px solid color-mix(in srgb, var(--color-border) 52%, transparent)',
            color: 'var(--color-text-primary)',
            fontFamily: 'var(--font-body)',
            minHeight: compact ? '84px' : '104px',
          }}
        />
      </div>

      {/* Footer: Pin toggle + Submit */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
        <button
          type="button"
          onClick={() => setIsPinned((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-mono text-[11px] transition-colors nx-press"
          style={{
            background: isPinned
              ? 'color-mix(in srgb, var(--color-accent) 14%, transparent)'
              : isLight
                ? 'rgba(15, 118, 110, 0.06)'
                : 'rgba(255, 255, 255, 0.04)',
            color: isPinned ? 'var(--color-accent)' : 'var(--color-text-secondary)',
            border: isPinned
              ? '1px solid color-mix(in srgb, var(--color-accent) 38%, transparent)'
              : '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
          }}
          title="Закрепить запись в самом верху окна обновлений на дашборде"
        >
          <Pin className="w-3.5 h-3.5" />
          <span>{isPinned ? 'Закреплено сверху' : 'Закрепить сверху'}</span>
        </button>

        <div className="flex items-center gap-2">
          {editingItem && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              disabled={submitting}
              className="btn-ghost px-3.5 py-2 rounded-xl text-xs"
            >
              <X className="w-3.5 h-3.5" />
              ОТМЕНА
            </button>
          )}
          <button
            type="submit"
            disabled={submitting || !content.trim()}
            className="btn-primary nx-press px-4 py-2 rounded-xl text-xs font-mono font-bold inline-flex items-center gap-2 disabled:opacity-45"
          >
            {editingItem ? (
              <>
                <Pencil className="w-3.5 h-3.5" />
                {submitting ? 'СОХРАНЕНИЕ…' : 'СОХРАНИТЬ'}
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'ПУБЛИКАЦИЯ…' : 'ДОБАВИТЬ НА ДАШБОРД'}
              </>
            )}
          </button>
        </div>
      </div>

      {!compact && (
        <p className="font-mono text-[10px] flex items-center gap-1.5" style={{ color: 'var(--color-text-tertiary)' }}>
          <Sparkles className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--color-primary)' }} />
          Запись сразу появится на главном дашборде поверх глобусов у всех пользователей · Ctrl+Enter для отправки
        </p>
      )}
    </form>
  );
}
