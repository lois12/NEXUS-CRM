import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles, ChevronUp, ChevronDown, RefreshCw, Pin,
  Plus, CheckCheck, Clock, ArrowUpRight, Radio,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { systemUpdatesApi } from '../../services/api';
import { getSocket } from '../../services/socket';
import { showToast } from '../ui/NexusModal';
import {
  SYSTEM_UPDATE_CATEGORIES,
  getUpdateCategoryMeta,
  formatUpdateDateLabel,
  formatUpdateFullDate,
  isUpdateUnread,
  getLastSeenUpdateIso,
  markUpdatesAsSeen,
} from '../../config/systemUpdates';
import type { SystemUpdate, SystemUpdateCategory, SystemUpdateCounts } from '../../types';

type FilterTab = 'all' | SystemUpdateCategory;

const COLLAPSED_KEY = 'nexus_updates_window_collapsed';

const EMPTY_COUNTS: SystemUpdateCounts = { total: 0, feature: 0, bug: 0, optimization: 0 };

function readCollapsedPref(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

interface SystemUpdatesWindowProps {
  playIntro?: boolean;
}

/**
 * Translucent cyberpunk glass changelog window overlaid directly onto
 * the Dashboard hero globes («красивые глобы сверху»).
 */
export default function SystemUpdatesWindow({ playIntro = false }: SystemUpdatesWindowProps) {
  const { user, hasRole } = useAuth();
  const { themeName } = useTheme();
  const isLight = themeName === 'office-light';
  const isSuperAdmin = hasRole('super_admin');

  const [updates, setUpdates] = useState<SystemUpdate[]>([]);
  const [counts, setCounts] = useState<SystemUpdateCounts>(EMPTY_COUNTS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsedPref);

  // Snapshot of last-seen timestamp when this dashboard visit opened
  // so new items stay visibly marked NEW while the user reads them.
  const [initialSeenIso, setInitialSeenIso] = useState<string | null>(() => getLastSeenUpdateIso(user?.id));
  const markedRef = useRef(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const updatesRef = useRef<SystemUpdate[]>(updates);
  const userIdRef = useRef<string | undefined>(user?.id);
  useEffect(() => { updatesRef.current = updates; }, [updates]);
  useEffect(() => { userIdRef.current = user?.id; }, [user?.id]);

  const loadUpdates = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await systemUpdatesApi.getAll({ limit: 100 });
      if (res.success && res.data) {
        setUpdates(res.data.updates || []);
        setCounts(res.data.counts || EMPTY_COUNTS);
        setError(false);
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Initial fetch + realtime Socket.IO subscription
  useEffect(() => {
    setInitialSeenIso(getLastSeenUpdateIso(user?.id));
    markedRef.current = false;
    loadUpdates(true);

    const socket = getSocket();
    const onChanged = () => {
      loadUpdates(true);
    };
    socket.on('system-updates:changed', onChanged);
    return () => {
      socket.off('system-updates:changed', onChanged);
    };
  }, [user?.id, loadUpdates]);

  const unreadIds = useMemo(() => {
    const set = new Set<string>();
    for (const u of updates) {
      if (isUpdateUnread(u, initialSeenIso)) set.add(u.id);
    }
    return set;
  }, [updates, initialSeenIso]);

  const unreadCount = unreadIds.size;

  // Mark as seen in localStorage once user sees the window (after 4s),
  // collapses, scrolls the list, or leaves the dashboard — keeping NEW highlights
  // visible during the current viewing session so users notice what changed.
  const persistSeen = useCallback(() => {
    if (markedRef.current || updates.length === 0) return;
    markedRef.current = true;
    markUpdatesAsSeen(user?.id, updates);
  }, [user?.id, updates]);

  useEffect(() => {
    if (updates.length === 0 || unreadCount === 0) return;
    const timer = setTimeout(persistSeen, 4000);
    return () => clearTimeout(timer);
  }, [updates, unreadCount, persistSeen]);

  useEffect(() => {
    return () => {
      if (!markedRef.current && updatesRef.current.length > 0) {
        markUpdatesAsSeen(userIdRef.current, updatesRef.current);
      }
    };
  }, []);

  const handleMarkAllRead = () => {
    const iso = markUpdatesAsSeen(user?.id, updates);
    if (iso) setInitialSeenIso(iso);
    markedRef.current = true;
    showToast('Все обновления отмечены прочитанными', 'success');
  };

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
      } catch { /* ignore */ }
      if (next) persistSeen();
      return next;
    });
  };

  const filteredUpdates = useMemo(() => {
    if (filter === 'all') return updates;
    return updates.filter((u) => u.category === filter);
  }, [updates, filter]);

  const latestUpdate = updates[0] || null;

  const catCounts: Record<FilterTab, number> = {
    all: counts.total,
    feature: counts.feature,
    bug: counts.bug,
    optimization: counts.optimization,
  };

  const windowSurfaceStyle: React.CSSProperties = isLight
    ? {
        background: 'linear-gradient(150deg, rgba(255, 255, 255, 0.86) 0%, rgba(244, 248, 250, 0.78) 100%)',
        border: '1px solid color-mix(in srgb, var(--color-primary) 28%, rgba(15, 23, 42, 0.14))',
        boxShadow: '0 20px 48px -14px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
        backdropFilter: 'blur(18px) saturate(1.25)',
        WebkitBackdropFilter: 'blur(18px) saturate(1.25)',
      }
    : {
        background:
          'linear-gradient(145deg, color-mix(in srgb, var(--color-card) 62%, transparent) 0%, color-mix(in srgb, var(--color-bg) 44%, transparent) 100%)',
        border: '1px solid color-mix(in srgb, var(--color-primary) 28%, var(--color-border))',
        boxShadow:
          '0 22px 52px -14px rgba(0, 0, 0, 0.58), 0 0 36px -10px var(--color-glow), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
        backdropFilter: 'blur(18px) saturate(1.35)',
        WebkitBackdropFilter: 'blur(18px) saturate(1.35)',
      };

  const getCountText = (id: SystemUpdateCategory) => {
    if (id === 'feature') return counts.feature;
    if (id === 'bug') return counts.bug;
    return counts.optimization;
  };

  return (
    <motion.div
      initial={playIntro ? { opacity: 0, y: 16, scale: 0.97 } : { opacity: 0.9, y: 6 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: playIntro ? 0.65 : 0.28, delay: playIntro ? 0.45 : 0, ease: [0.16, 1, 0.3, 1] }}
      className="pointer-events-auto relative w-full max-w-[740px] max-h-full flex flex-col min-h-0 mx-auto"
    >
      {/* Main frosted glass shell overlaid on the hero globes */}
      <div
        className="relative rounded-2xl overflow-hidden transition-[border-color,box-shadow] duration-300 flex flex-col min-h-0 max-h-full"
        style={windowSurfaceStyle}
      >
        {/* Top glowing hairline */}
        <div
          className="absolute top-0 inset-x-0 h-[1.5px] pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--color-primary) 80%, transparent) 30%, color-mix(in srgb, var(--color-accent) 75%, transparent) 70%, transparent 100%)',
          }}
        />

        {/* Subtle cyberpunk corner brackets */}
        <span
          aria-hidden="true"
          className="absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t border-l rounded-tl-[4px] pointer-events-none"
          style={{ borderColor: 'color-mix(in srgb, var(--color-primary) 65%, transparent)' }}
        />
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t border-r rounded-tr-[4px] pointer-events-none"
          style={{ borderColor: 'color-mix(in srgb, var(--color-primary) 65%, transparent)' }}
        />
        {!collapsed && (
          <>
            <span
              aria-hidden="true"
              className="absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b border-l rounded-bl-[4px] pointer-events-none"
              style={{ borderColor: 'color-mix(in srgb, var(--color-primary) 55%, transparent)' }}
            />
            <span
              aria-hidden="true"
              className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b border-r rounded-br-[4px] pointer-events-none"
              style={{ borderColor: 'color-mix(in srgb, var(--color-primary) 55%, transparent)' }}
            />
          </>
        )}

        {/* ── Window Header ── */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-4 py-2.5 sm:py-3">
          <button
            type="button"
            onClick={toggleCollapsed}
            className="flex items-center gap-2.5 min-w-0 text-left group focus-visible:outline-none"
            title={collapsed ? 'Развернуть окно обновлений' : 'Свернуть окно обновлений'}
          >
            <span
              className="relative w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-transform duration-200 group-hover:scale-105"
              style={{
                background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)',
                border: '1px solid color-mix(in srgb, var(--color-primary) 36%, transparent)',
                boxShadow: '0 0 14px color-mix(in srgb, var(--color-primary) 22%, transparent)',
                color: 'var(--color-primary)',
              }}
            >
              <Radio className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              {unreadCount > 0 && (
                <span
                  className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full online-pulse"
                  style={{ background: 'var(--color-primary)', boxShadow: '0 0 8px var(--color-primary)' }}
                />
              )}
            </span>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="font-mono text-[11px] sm:text-xs font-bold tracking-[0.14em] uppercase truncate"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  ОБНОВЛЕНИЯ СИСТЕМЫ
                </span>

                {unreadCount > 0 ? (
                  <span
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-mono text-[9px] font-bold tracking-wider uppercase"
                    style={{
                      background: 'color-mix(in srgb, var(--color-primary) 18%, transparent)',
                      color: 'var(--color-primary)',
                      border: '1px solid color-mix(in srgb, var(--color-primary) 42%, transparent)',
                      boxShadow: '0 0 12px var(--color-glow)',
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full online-pulse"
                      style={{ background: 'var(--color-primary)' }}
                    />
                    НОВОЕ · {unreadCount}
                  </span>
                ) : counts.total > 0 ? (
                  <span
                    className="px-1.5 py-0.5 rounded-md font-mono text-[10px] font-semibold"
                    style={{
                      background: isLight ? 'rgba(15, 118, 110, 0.1)' : 'rgba(255, 255, 255, 0.07)',
                      color: 'var(--color-text-secondary)',
                      border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
                    }}
                  >
                    {counts.total}
                  </span>
                ) : null}
              </div>

              {collapsed && latestUpdate && (
                <p
                  className="font-body text-[11px] truncate max-w-[220px] sm:max-w-[360px] mt-0.5"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  {latestUpdate.content}
                </p>
              )}
            </div>
          </button>

          {/* Right controls */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {isSuperAdmin && (
              <Link
                to="/admin/monitoring?tab=updates"
                className="nx-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-mono text-[10px] font-bold tracking-wider uppercase transition-colors"
                style={{
                  background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                  color: 'var(--color-primary)',
                  border: '1px solid color-mix(in srgb, var(--color-primary) 32%, transparent)',
                }}
                title="Добавить обновление в окне супер-админа"
              >
                <Plus className="w-3 h-3" />
                <span className="hidden sm:inline">ДОБАВИТЬ</span>
              </Link>
            )}

            {unreadCount > 0 && !collapsed && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="nx-press inline-flex items-center gap-1 px-2 py-1.5 rounded-lg font-mono text-[10px] font-semibold tracking-wider uppercase transition-colors"
                style={{
                  background: isLight ? 'rgba(15, 118, 110, 0.08)' : 'rgba(255, 255, 255, 0.06)',
                  color: 'var(--color-text-secondary)',
                  border: '1px solid color-mix(in srgb, var(--color-border) 48%, transparent)',
                }}
                title="Отметить все обновления прочитанными"
              >
                <CheckCheck className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                <span className="hidden sm:inline">ПРОЧИТАНО</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => loadUpdates(false)}
              disabled={refreshing}
              className="nx-press p-1.5 rounded-lg transition-colors disabled:opacity-50"
              style={{
                color: 'var(--color-text-secondary)',
                background: isLight ? 'rgba(15, 118, 110, 0.06)' : 'rgba(255, 255, 255, 0.05)',
                border: '1px solid color-mix(in srgb, var(--color-border) 40%, transparent)',
              }}
              title="Обновить список"
              aria-label="Обновить список обновлений"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={toggleCollapsed}
              className="nx-press p-1.5 rounded-lg transition-colors"
              style={{
                color: 'var(--color-text-secondary)',
                background: isLight ? 'rgba(15, 118, 110, 0.06)' : 'rgba(255, 255, 255, 0.05)',
                border: '1px solid color-mix(in srgb, var(--color-border) 40%, transparent)',
              }}
              title={collapsed ? 'Развернуть' : 'Свернуть'}
              aria-label={collapsed ? 'Развернуть окно обновлений' : 'Свернуть окно обновлений'}
            >
              {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* ── Expanded Content ── */}
        <AnimatePresence initial={false}>
          {!collapsed && (
            <motion.div
              key="updates-body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
              className="overflow-hidden"
            >
              <div
                className="h-px mx-3.5 sm:mx-4"
                style={{
                  background: isLight
                    ? 'linear-gradient(90deg, transparent, rgba(15,118,110,0.18), transparent)'
                    : 'linear-gradient(90deg, transparent, rgba(255,255,255,0.1), transparent)',
                }}
              />

              {/* Filter strip */}
              {counts.total > 0 && (
                <div className="flex items-center gap-1.5 px-3.5 sm:px-4 pt-2.5 pb-1 overflow-x-auto">
                  <FilterChip
                    label="Все"
                    count={catCounts.all}
                    active={filter === 'all'}
                    onClick={() => setFilter('all')}
                    isLight={isLight}
                  />
                  {SYSTEM_UPDATE_CATEGORIES.map((cat) => {
                    const meta = getUpdateCategoryMeta(cat.id, isLight);
                    const Icon = meta.icon;
                    return (
                      <FilterChip
                        key={cat.id}
                        label={cat.label}
                        count={getCountText(cat.id)}
                        active={filter === cat.id}
                        onClick={() => setFilter(cat.id)}
                        accentColor={meta.color}
                        icon={<Icon className="w-3 h-3" />}
                        isLight={isLight}
                      />
                    );
                  })}
                </div>
              )}

              {/* Updates scrollable list */}
              <div
                ref={feedRef}
                onScroll={persistSeen}
                className="px-3.5 sm:px-4 pt-2 pb-3.5 sm:pb-4 flex-1 min-h-0 max-h-[195px] sm:max-h-[235px] md:max-h-[280px] overflow-y-auto overscroll-contain space-y-2"
              >
                {loading ? (
                  <div className="space-y-2 py-1">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="h-14 rounded-xl animate-pulse"
                        style={{
                          background: isLight ? 'rgba(15, 118, 110, 0.06)' : 'rgba(255, 255, 255, 0.04)',
                          border: '1px solid color-mix(in srgb, var(--color-border) 30%, transparent)',
                        }}
                      />
                    ))}
                  </div>
                ) : error ? (
                  <div className="py-5 text-center space-y-2">
                    <p className="font-mono text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
                      // не удалось загрузить обновления
                    </p>
                    <button
                      type="button"
                      onClick={() => loadUpdates(false)}
                      className="btn-ghost text-[11px] px-3 py-1.5"
                    >
                      Повторить
                    </button>
                  </div>
                ) : updates.length === 0 ? (
                  <div className="py-6 sm:py-7 text-center space-y-2.5">
                    <div
                      className="w-10 h-10 mx-auto rounded-xl flex items-center justify-center"
                      style={{
                        background: 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
                        border: '1px solid color-mix(in srgb, var(--color-primary) 25%, transparent)',
                        color: 'var(--color-primary)',
                      }}
                    >
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <p
                        className="font-mono text-xs font-bold tracking-wider uppercase"
                        style={{ color: 'var(--color-text-primary)' }}
                      >
                        Обновлений пока нет
                      </p>
                      <p
                        className="font-mono text-[11px] mt-1"
                        style={{ color: 'var(--color-text-secondary)' }}
                      >
                        Здесь будет отображаться список изменений в системе
                      </p>
                    </div>
                    {isSuperAdmin && (
                      <Link
                        to="/admin/monitoring?tab=updates"
                        className="btn-primary nx-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-mono font-bold mt-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        ДОБАВИТЬ ПЕРВОЕ ОБНОВЛЕНИЕ
                      </Link>
                    )}
                  </div>
                ) : filteredUpdates.length === 0 ? (
                  <div className="py-5 text-center space-y-2">
                    <p className="font-mono text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
                      // в этой категории пока нет записей
                    </p>
                    <button
                      type="button"
                      onClick={() => setFilter('all')}
                      className="btn-ghost text-[10px] px-3 py-1.5"
                    >
                      Показать все ({counts.total})
                    </button>
                  </div>
                ) : (
                  <AnimatePresence initial={false}>
                    {filteredUpdates.map((item, idx) => {
                      const meta = getUpdateCategoryMeta(item.category, isLight);
                      const Icon = meta.icon;
                      const isNew = unreadIds.has(item.id);
                      const dateLabel = formatUpdateDateLabel(item.updateDate || item.createdAt);
                      const fullDate = formatUpdateFullDate(item.updateDate || item.createdAt);

                      return (
                        <motion.article
                          key={item.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.98 }}
                          transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.18) }}
                          title={item.createdByName ? `${fullDate} · добавил: ${item.createdByName}` : fullDate}
                          className="group relative rounded-xl pl-3.5 pr-3 py-2.5 transition-colors duration-200"
                          style={{
                            background: isNew
                              ? isLight
                                ? `color-mix(in srgb, ${meta.color} 7%, rgba(255, 255, 255, 0.92))`
                                : `color-mix(in srgb, ${meta.color} 8%, color-mix(in srgb, var(--color-bg) 56%, transparent))`
                              : isLight
                                ? 'rgba(255, 255, 255, 0.72)'
                                : 'color-mix(in srgb, var(--color-text-primary) 3.5%, transparent)',
                            border: isNew
                              ? `1px solid color-mix(in srgb, ${meta.color} 36%, transparent)`
                              : isLight
                                ? '1px solid rgba(15, 23, 42, 0.08)'
                                : '1px solid rgba(255, 255, 255, 0.07)',
                          }}
                        >
                          {/* Left semantic accent bar */}
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                            style={{
                              background: meta.color,
                              boxShadow: isNew && !isLight ? `0 0 10px ${meta.color}` : 'none',
                            }}
                          />

                          {/* Meta row: Category + Auto Date + Pin/NEW */}
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[10px] font-bold tracking-wider uppercase"
                                style={{
                                  background: `color-mix(in srgb, ${meta.color} ${isLight ? '13%' : '15%'}, transparent)`,
                                  color: meta.color,
                                  border: `1px solid color-mix(in srgb, ${meta.color} 34%, transparent)`,
                                }}
                              >
                                <Icon className="w-3 h-3" />
                                {meta.badge}
                              </span>

                              {item.isPinned && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-mono text-[9px] font-semibold uppercase"
                                  style={{
                                    background: 'color-mix(in srgb, var(--color-accent) 12%, transparent)',
                                    color: 'var(--color-accent)',
                                    border: '1px solid color-mix(in srgb, var(--color-accent) 30%, transparent)',
                                  }}
                                  title="Закреплено"
                                >
                                  <Pin className="w-2.5 h-2.5" />
                                  TOP
                                </span>
                              )}

                              {isNew && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-mono text-[9px] font-bold tracking-wider uppercase"
                                  style={{
                                    background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                                    color: 'var(--color-primary)',
                                    border: '1px solid color-mix(in srgb, var(--color-primary) 36%, transparent)',
                                  }}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full"
                                    style={{ background: 'var(--color-primary)' }}
                                  />
                                  NEW
                                </span>
                              )}
                            </div>

                            <span
                              className="inline-flex items-center gap-1 font-mono text-[10px] sm:text-[11px] flex-shrink-0"
                              style={{ color: 'var(--color-text-tertiary)' }}
                            >
                              <Clock className="w-3 h-3 opacity-75" />
                              {dateLabel}
                            </span>
                          </div>

                          {/* What was done */}
                          <p
                            className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words"
                            style={{ color: 'var(--color-text-primary)', fontFamily: 'var(--font-body)' }}
                          >
                            {item.content}
                          </p>
                        </motion.article>
                      );
                    })}
                  </AnimatePresence>
                )}
              </div>

              {/* Subtle bottom hint when super admin & has entries */}
              {isSuperAdmin && updates.length > 0 && (
                <div
                  className="px-3.5 sm:px-4 py-2 flex items-center justify-between text-[10px] font-mono"
                  style={{
                    borderTop: isLight ? '1px solid rgba(15, 118, 110, 0.1)' : '1px solid rgba(255, 255, 255, 0.06)',
                    color: 'var(--color-text-tertiary)',
                  }}
                >
                  <span className="truncate">// синхронизировано с управлением NEXUS</span>
                  <Link
                    to="/admin/monitoring?tab=updates"
                    className="inline-flex items-center gap-1 hover:underline flex-shrink-0 ml-2 transition-colors"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    Управление
                    <ArrowUpRight className="w-3 h-3" />
                  </Link>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

function FilterChip({
  label,
  count,
  active,
  onClick,
  accentColor,
  icon,
  isLight,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  accentColor?: string;
  icon?: React.ReactNode;
  isLight: boolean;
}) {
  const activeColor = accentColor || 'var(--color-primary)';
  return (
    <button
      type="button"
      onClick={onClick}
      className="nx-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-[10px] font-semibold tracking-wider uppercase whitespace-nowrap transition-all flex-shrink-0"
      style={{
        background: active
          ? `color-mix(in srgb, ${activeColor} ${isLight ? '15%' : '18%'}, transparent)`
          : isLight
            ? 'rgba(15, 118, 110, 0.06)'
            : 'rgba(255, 255, 255, 0.04)',
        color: active ? activeColor : 'var(--color-text-secondary)',
        border: active
          ? `1px solid color-mix(in srgb, ${activeColor} 42%, transparent)`
          : isLight
            ? '1px solid rgba(15, 118, 110, 0.12)'
            : '1px solid rgba(255, 255, 255, 0.07)',
      }}
    >
      {icon && <span style={{ color: active ? activeColor : accentColor }}>{icon}</span>}
      <span>{label}</span>
      <span
        className="px-1 py-0.2 rounded text-[9px]"
        style={{
          background: active
            ? `color-mix(in srgb, ${activeColor} 20%, transparent)`
            : isLight
              ? 'rgba(15, 23, 42, 0.06)'
              : 'rgba(255, 255, 255, 0.06)',
          color: active ? activeColor : 'var(--color-text-tertiary)',
        }}
      >
        {count}
      </span>
    </button>
  );
}
