import { useState, useEffect, useRef, useMemo, Suspense, lazy, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Calendar,
  Edit,
  Trash,
  X,
  Search,
  LayoutGrid,
  CalendarDays,
  Rows,
  Check,
  Copy,
  CopyCheck,
  Inbox,
} from 'lucide-react';
import { ContentPost, SocialPlatform, ContentStatus } from '../types';
import { contentApi } from '../services/api';
import { ConfirmModal, useNexusConfirm, NexusSpinner, showToast, showUndoToast } from '../components/ui/NexusModal';
import { hasCached } from '../utils/pageCache';
import { useCachedState } from '../hooks/useCachedState';
import EmptyState from '../components/ui/EmptyState';
import ExportMenu from '../components/ui/ExportMenu';
import { exportWeekCsv, exportWeekPdf } from '../utils/contentExport';
import { useAuth } from '../context/AuthContext';
import { getSocket, connectSocket } from '../services/socket';
import { canWriteContent } from '../utils/permissions';
import SmartImage from '../components/ui/SmartImage';
import MonthGridCalendar from '../components/content/MonthGridCalendar';
import PostEditorModal, { clearContentDraft, type PostFormValues } from '../components/content/PostEditorModal';
import {
  ALL_PLATFORMS,
  PLATFORM_CONFIG,
  POST_DND_MIME,
  StatusPill,
  PlatformBadges,
  dayKeyOf,
  formatLocalDate,
  formatShortDateKR,
  formatTimeShort,
  getPostPlatforms,
  getStatusMeta,
  hasExplicitTime,
  matchesPostSearch,
  parseLocalDate,
  stripHtml,
} from '../components/content/contentHelpers';

const FullCalendarView = lazy(() => import('../components/content/FullCalendarView'));
const WeekAccordionView = lazy(() => import('../components/content/WeekAccordionView'));

const STATUS_FILTERS: Array<{ key: ContentStatus | 'all'; label: string; color?: string }> = [
  { key: 'all', label: 'Все' },
  { key: 'черновик', label: 'Черновики', color: '#8b8fa3' },
  { key: 'запланирован', label: 'План', color: '#00b4d8' },
  { key: 'опубликован', label: 'Опубликован', color: '#16a34a' },
];

export default function ContentPlan() {
  const { user } = useAuth();
  const canEdit = canWriteContent(user);

  const [posts, setPosts] = useCachedState<ContentPost[]>('content:posts', []);
  const [isLoading, setIsLoading] = useState(() => !hasCached('content:posts'));

  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(() => new Date());
  const [filterPlatform, setFilterPlatform] = useState<SocialPlatform | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<ContentStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [calendarView, setCalendarView] = useState<'grid' | 'week' | 'full'>(() => {
    try {
      const v = localStorage.getItem('nexus_contentplan_view');
      return v === 'week' || v === 'full' || v === 'grid' ? v : 'grid';
    } catch {
      return 'grid';
    }
  });

  const [showModal, setShowModal] = useState(false);
  const [editingPost, setEditingPost] = useState<ContentPost | null>(null);
  const [duplicateFrom, setDuplicateFrom] = useState<ContentPost | null>(null);
  const [editorInitialDate, setEditorInitialDate] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  const [showDayModal, setShowDayModal] = useState(false);
  const [expandedPost, setExpandedPost] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; date: Date; posts: ContentPost[] } | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const dayModalAtRef = useRef(0);
  const lastLocalMutRef = useRef(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { confirmState, showConfirm, closeConfirm } = useNexusConfirm();

  // ── Data fetching & realtime socket sync ──
  const fetchPosts = useCallback(async () => {
    try {
      const response = await contentApi.getAll();
      if (response.success && response.data) {
        setPosts(response.data);
      }
    } catch (error) {
      console.error('Failed to fetch posts:', error);
      showToast('Ошибка загрузки контент-плана', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [setPosts]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  // Realtime updates from teammates (publish / status / edit / delete)
  useEffect(() => {
    if (!user?.id) return;
    connectSocket(user.id);
    const socket = getSocket();
    let timer: number | null = null;
    const onRemoteChange = () => {
      // skip echo right after our own optimistic mutation
      if (Date.now() - lastLocalMutRef.current < 900) return;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        contentApi.getAll().then((res) => {
          if (res.success && res.data) setPosts(res.data);
        }).catch(() => {});
      }, 250);
    };
    socket.on('content:status', onRemoteChange);
    socket.on('content:updated', onRemoteChange);
    socket.on('content:deleted', onRemoteChange);
    return () => {
      if (timer) window.clearTimeout(timer);
      socket.off('content:status', onRemoteChange);
      socket.off('content:updated', onRemoteChange);
      socket.off('content:deleted', onRemoteChange);
    };
  }, [user?.id, setPosts]);

  // Persist selected view
  useEffect(() => {
    try { localStorage.setItem('nexus_contentplan_view', calendarView); } catch { /* ignore */ }
  }, [calendarView]);

  // Close context menu on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Deep links: /content?new=1 or /content?post=<id>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const postId = params.get('post');
    const isNew = params.get('new') === '1';

    const clearParams = () => {
      params.delete('new');
      params.delete('post');
      const qs = params.toString();
      window.history.replaceState({}, '', qs ? `?${qs}` : window.location.pathname);
    };

    if (isNew) {
      clearParams();
      if (canEdit) {
        setEditingPost(null);
        setEditorInitialDate(undefined);
        setShowModal(true);
      }
      return;
    }

    if (postId) {
      clearParams();
      (async () => {
        try {
          const res = await contentApi.getById(postId);
          if (res.success && res.data) {
            setEditingPost(res.data);
            setEditorInitialDate(undefined);
            setShowModal(true);
          } else {
            showToast('Пост не найден', 'error');
          }
        } catch {
          showToast('Не удалось открыть пост', 'error');
        }
      })();
    }
  }, [canEdit]);

  // ── Filtered data & derived stats (multi-platform aware!) ──
  const platformCounts = useMemo(() => {
    const counts: Record<SocialPlatform | 'all', number> = { all: posts.length, telegram: 0, vk: 0, site: 0, max: 0 };
    for (const post of posts) {
      for (const p of getPostPlatforms(post)) {
        if (p in counts) counts[p] += 1;
      }
    }
    return counts;
  }, [posts]);

  const filteredPosts = useMemo(() => {
    return posts.filter((post) => {
      if (filterPlatform !== 'all' && !getPostPlatforms(post).includes(filterPlatform)) return false;
      if (filterStatus !== 'all' && post.status !== filterStatus) return false;
      if (!matchesPostSearch(post, searchQuery)) return false;
      return true;
    });
  }, [posts, filterPlatform, filterStatus, searchQuery]);

  const statusCounts = useMemo(() => {
    const base = posts.filter((post) =>
      filterPlatform === 'all' ? true : getPostPlatforms(post).includes(filterPlatform)
    );
    let draft = 0;
    let planned = 0;
    let published = 0;
    for (const p of base) {
      if (p.status === 'опубликован') published++;
      else if (p.status === 'запланирован') planned++;
      else draft++;
    }
    return { all: base.length, черновик: draft, запланирован: planned, опубликован: published };
  }, [posts, filterPlatform]);

  // Posts grouped by local calendar day (only scheduled posts appear in calendar/weeks)
  const postsByDate = useMemo(() => {
    const map = new Map<string, ContentPost[]>();
    for (const post of filteredPosts) {
      if (!post.scheduledDate) continue;
      const d = parseLocalDate(post.scheduledDate);
      const key = dayKeyOf(d);
      const bucket = map.get(key);
      if (bucket) bucket.push(post);
      else map.set(key, [post]);
    }
    return map;
  }, [filteredPosts]);

  // Unscheduled posts («Без даты» — пункт 1)
  const unscheduledPosts = useMemo(() => {
    return posts.filter((post) => {
      if (post.scheduledDate) return false;
      if (filterPlatform !== 'all' && !getPostPlatforms(post).includes(filterPlatform)) return false;
      if (filterStatus !== 'all' && post.status !== filterStatus) return false;
      if (!matchesPostSearch(post, searchQuery)) return false;
      return true;
    });
  }, [posts, filterPlatform, filterStatus, searchQuery]);

  // Search / active status filter results across ALL dates
  const isFiltering = Boolean(searchQuery.trim() || filterStatus !== 'all');
  const matchedPosts = useMemo(() => {
    if (!isFiltering) return [];
    return filteredPosts.slice().sort((a, b) => {
      const ta = a.scheduledDate ? parseLocalDate(a.scheduledDate).getTime() : Number.MAX_SAFE_INTEGER;
      const tb = b.scheduledDate ? parseLocalDate(b.scheduledDate).getTime() : Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [isFiltering, filteredPosts]);

  // Posts for selected day
  const selectedDatePosts = useMemo(() => {
    if (!selectedDate) return [];
    return (postsByDate.get(dayKeyOf(selectedDate)) ?? [])
      .slice()
      .sort((a, b) => parseLocalDate(a.scheduledDate!).getTime() - parseLocalDate(b.scheduledDate!).getTime());
  }, [postsByDate, selectedDate]);

  // Month progress stats for currently viewed month
  const monthProgress = useMemo(() => {
    const y = currentDate.getFullYear();
    const m = currentDate.getMonth();
    let draft = 0;
    let planned = 0;
    let published = 0;
    for (const post of filteredPosts) {
      if (!post.scheduledDate) continue;
      const d = parseLocalDate(post.scheduledDate);
      if (d.getFullYear() !== y || d.getMonth() !== m) continue;
      if (post.status === 'опубликован') published++;
      else if (post.status === 'запланирован') planned++;
      else draft++;
    }
    return { total: draft + planned + published, draft, planned, published };
  }, [currentDate, filteredPosts]);

  // ── Handlers ──
  const openCreateModal = (date?: Date) => {
    setEditingPost(null);
    setDuplicateFrom(null);
    setEditorInitialDate(date ? formatLocalDate(date) : undefined);
    setShowModal(true);
  };

  const openEditModal = (post: ContentPost) => {
    setEditingPost(post);
    setDuplicateFrom(null);
    setEditorInitialDate(undefined);
    setShowModal(true);
  };

  const openDayModal = (date: Date) => {
    setSelectedDate(date);
    setShowDayModal(true);
    dayModalAtRef.current = Date.now();
    setContextMenu(null);
  };

  const handleSelectDay = (date: Date) => {
    setSelectedDate(date);
  };

  const handleContextMenu = (e: React.MouseEvent, date: Date) => {
    e.preventDefault();
    const dayPosts = postsByDate.get(dayKeyOf(date)) ?? [];
    setContextMenu({ x: e.clientX, y: e.clientY, date, posts: dayPosts });
  };

  const handleCopyPostText = (post: ContentPost) => {
    const plain = stripHtml(post.content);
    if (!plain) {
      showToast('Текст поста пустой', 'info');
      return;
    }
    navigator.clipboard?.writeText(plain).then(
      () => {
        setCopiedId(post.id);
        window.setTimeout(() => setCopiedId((cur) => (cur === post.id ? null : cur)), 1500);
        showToast('Текст скопирован', 'success');
      },
      () => showToast('Не удалось скопировать', 'error')
    );
  };

  // 1-click status change (пункт 3) with optimistic update + Undo toast
  const handleQuickStatusChange = async (postId: string, nextStatus: ContentStatus) => {
    if (!canEdit) return;
    const target = posts.find((p) => p.id === postId);
    if (!target || target.status === nextStatus) return;
    const prevStatus = target.status;
    const prevPublishedDate = target.publishedDate;

    lastLocalMutRef.current = Date.now();
    setPosts((cur) =>
      cur.map((p) =>
        p.id === postId
          ? {
              ...p,
              status: nextStatus,
              publishedDate:
                nextStatus === 'опубликован'
                  ? (p.status === 'опубликован' ? p.publishedDate : new Date().toISOString())
                  : (p.status === 'опубликован' && nextStatus === 'черновик' ? undefined : p.publishedDate),
            }
          : p
      )
    );

    try {
      const res = await contentApi.update(postId, { status: nextStatus });
      if (res && res.success === false) throw new Error(res.error || 'Ошибка');
      showUndoToast(`Статус: ${getStatusMeta(nextStatus).label}`, async () => {
        lastLocalMutRef.current = Date.now();
        try {
          await contentApi.update(postId, { status: prevStatus });
          setPosts((cur) =>
            cur.map((p) =>
              p.id === postId ? { ...p, status: prevStatus, publishedDate: prevPublishedDate } : p
            )
          );
        } catch {
          showToast('Не удалось отменить', 'error');
        }
      });
    } catch (e: any) {
      setPosts((cur) =>
        cur.map((p) =>
          p.id === postId ? { ...p, status: prevStatus, publishedDate: prevPublishedDate } : p
        )
      );
      showToast(e?.response?.data?.error || 'Не удалось обновить статус', 'error');
    }
  };

  // Drag-and-drop date move (пункт 2) — preserves dropped time in timeGrid views, or existing HH:MM in month view
  const handleMovePostDate = async (postId: string, targetDate: Date, isTimedDrop?: boolean) => {
    if (!canEdit) return;
    const target = posts.find((p) => p.id === postId);
    if (!target) return;

    const hasDroppedTime = isTimedDrop === true || targetDate.getHours() !== 0 || targetDate.getMinutes() !== 0;
    let nextDateStr: string;
    if (hasDroppedTime) {
      const merged = new Date(
        targetDate.getFullYear(),
        targetDate.getMonth(),
        targetDate.getDate(),
        targetDate.getHours(),
        targetDate.getMinutes()
      );
      nextDateStr = formatLocalDate(merged);
    } else if (target.scheduledDate && hasExplicitTime(target.scheduledDate)) {
      const orig = parseLocalDate(target.scheduledDate);
      const merged = new Date(
        targetDate.getFullYear(),
        targetDate.getMonth(),
        targetDate.getDate(),
        orig.getHours(),
        orig.getMinutes()
      );
      nextDateStr = formatLocalDate(merged);
    } else {
      const merged = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 12, 0);
      nextDateStr = formatLocalDate(merged);
    }

    if (target.scheduledDate === nextDateStr) return;
    const prevDateStr = target.scheduledDate;

    lastLocalMutRef.current = Date.now();
    setPosts((cur) =>
      cur.map((p) => (p.id === postId ? { ...p, scheduledDate: nextDateStr } : p))
    );
    setSelectedDate(targetDate);

    try {
      const res = await contentApi.update(postId, { scheduledDate: nextDateStr });
      if (res && res.success === false) throw new Error(res.error || 'Ошибка');
      showUndoToast(`Перенесено на ${formatShortDateKR(targetDate)}`, async () => {
        lastLocalMutRef.current = Date.now();
        try {
          await contentApi.update(postId, { scheduledDate: prevDateStr || (null as any) });
          setPosts((cur) =>
            cur.map((p) => (p.id === postId ? { ...p, scheduledDate: prevDateStr } : p))
          );
        } catch {
          showToast('Не удалось отменить перенос', 'error');
        }
      });
    } catch (e: any) {
      setPosts((cur) =>
        cur.map((p) => (p.id === postId ? { ...p, scheduledDate: prevDateStr } : p))
      );
      showToast(e?.response?.data?.error || 'Не удалось перенести пост', 'error');
    }
  };

  // Save post from PostEditorModal (пункты 5 и 6: честные ошибки, удаление/замена обложки, очистка черновика)
  const handleEditorSubmit = async ({
    form,
    coverFile,
    coverRemoved,
  }: {
    form: PostFormValues;
    coverFile: File | null;
    coverRemoved: boolean;
  }) => {
    setIsSaving(true);
    lastLocalMutRef.current = Date.now();
    try {
      const platforms = form.platforms.length > 0 ? form.platforms : (['telegram'] as SocialPlatform[]);
      const payload: Partial<ContentPost> = {
        title: form.title.trim(),
        content: form.content,
        status: form.status,
        scheduledDate: form.scheduledDate || (null as any),
        platforms,
        platform: platforms[0],
      };
      if (coverRemoved && !coverFile) {
        payload.imageUrl = null;
      }

      let savedId: string | null = editingPost?.id || null;
      if (editingPost) {
        const res = await contentApi.update(editingPost.id, payload);
        if (res && res.success === false) throw new Error(res.error || 'Ошибка обновления');
      } else {
        const res = await contentApi.create(payload);
        if (!res?.success || !res.data?.id) throw new Error(res?.error || 'Ошибка создания');
        savedId = res.data.id;
        clearContentDraft();
      }

      if (savedId && coverFile) {
        try {
          await contentApi.uploadImage(savedId, coverFile);
        } catch {
          showToast('Пост сохранён, но не удалось загрузить обложку', 'error');
        }
      } else {
        showToast(editingPost ? 'Пост обновлён' : 'Пост создан', 'success');
      }

      setShowModal(false);
      setEditingPost(null);
      setDuplicateFrom(null);
      await fetchPosts();
    } catch (e: any) {
      showToast(e?.response?.data?.error || e?.message || 'Ошибка сохранения поста', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Delete + Undo (пункт 5 + пункт 6: восстанавливаем и imageUrl!)
  const handleDelete = (id: string) => {
    const victim = posts.find((p) => p.id === id);
    showConfirm(
      'УДАЛИТЬ ПОСТ?',
      'Есть 5 секунд на «Отменить» после удаления.',
      async () => {
        lastLocalMutRef.current = Date.now();
        try {
          const res = await contentApi.delete(id);
          if (res && res.success === false) throw new Error(res.error || 'Ошибка');
          setPosts((cur) => cur.filter((p) => p.id !== id));
          if (victim) {
            showUndoToast('Пост удалён', async () => {
              lastLocalMutRef.current = Date.now();
              try {
                const restored = await contentApi.create({
                  title: victim.title,
                  content: victim.content,
                  status: victim.status,
                  scheduledDate: victim.scheduledDate,
                  platforms: getPostPlatforms(victim),
                  platform: victim.platform,
                  imageUrl: victim.imageUrl || undefined,
                });
                if (restored?.success) {
                  await fetchPosts();
                  showToast('Пост восстановлен', 'success');
                } else {
                  showToast('Не удалось восстановить', 'error');
                }
              } catch {
                showToast('Не удалось восстановить', 'error');
              }
            });
          }
        } catch (e: any) {
          showToast(e?.response?.data?.error || 'Не удалось удалить пост', 'error');
        }
      },
      'danger'
    );
  };

  const handleDeleteAllForDay = (date: Date) => {
    const dayPosts = postsByDate.get(dayKeyOf(date)) ?? [];
    if (dayPosts.length === 0) return;
    showConfirm(
      'УДАЛИТЬ ВСЕ ПОСТЫ?',
      `${dayPosts.length} постов за ${formatShortDateKR(date)} будут удалены безвозвратно.`,
      async () => {
        lastLocalMutRef.current = Date.now();
        try {
          await Promise.all(dayPosts.map((post) => contentApi.delete(post.id)));
          const idSet = new Set(dayPosts.map((p) => p.id));
          setPosts((cur) => cur.filter((p) => !idSet.has(p.id)));
          setShowDayModal(false);
          setContextMenu(null);
          showToast('Посты за день удалены', 'success');
        } catch {
          showToast('Ошибка при удалении постов', 'error');
        }
      },
      'danger'
    );
  };

  const handleFullCalendarDrop = async (postId: string, newDate: Date, isTimedDrop?: boolean) => {
    await handleMovePostDate(postId, newDate, isTimedDrop);
  };

  return (
    <div className="space-y-4 md:space-y-5">
      {/* ── Editorial Header ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1
            className="text-2xl md:text-3xl font-bold font-mono tracking-tight flex items-center gap-2.5"
            style={{ color: 'var(--color-text-primary)' }}
          >
            <Calendar className="w-6 h-6 md:w-7 md:h-7 flex-shrink-0" style={{ color: 'var(--color-primary)' }} />
            КОНТЕНТ-ПЛАН
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs font-mono" style={{ color: 'var(--color-text-secondary)' }}>
            <span>Всего: {statusCounts.all}</span>
            <span>·</span>
            <span>Черновики: {statusCounts.черновик}</span>
            <span>·</span>
            <span>В плане: {statusCounts.запланирован}</span>
            <span>·</span>
            <span>Опубликовано: {statusCounts.опубликован}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View switcher */}
          <div className="flex rounded-xl p-0.5 cp-segmented">
            <button
              type="button"
              onClick={() => setCalendarView('grid')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[38px] rounded-[10px] font-mono text-[11px] font-semibold transition-colors nx-press ${
                calendarView === 'grid' ? 'is-active' : ''
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> СЕТКА
            </button>
            <button
              type="button"
              onClick={() => setCalendarView('week')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[38px] rounded-[10px] font-mono text-[11px] font-semibold transition-colors nx-press ${
                calendarView === 'week' ? 'is-active' : ''
              }`}
            >
              <Rows className="w-3.5 h-3.5" /> НЕДЕЛИ
            </button>
            <button
              type="button"
              onClick={() => setCalendarView('full')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[38px] rounded-[10px] font-mono text-[11px] font-semibold transition-colors nx-press ${
                calendarView === 'full' ? 'is-active' : ''
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" /> ПОЛНЫЙ
            </button>
          </div>

          <ExportMenu
            items={[
              { key: 'pdf', label: 'PDF', hint: 'неделя' },
              { key: 'csv', label: 'CSV', hint: 'таблица' },
            ]}
            onPick={(key) => {
              const anchor = selectedDate || currentDate;
              if (key === 'pdf') exportWeekPdf(filteredPosts, anchor);
              else if (key === 'csv') exportWeekCsv(filteredPosts, anchor);
            }}
          />

          {canEdit && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="btn-primary nx-press flex items-center justify-center gap-1.5 px-4 min-h-[40px] rounded-xl font-mono text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              НОВЫЙ ПОСТ
            </button>
          )}
        </div>
      </div>

      {/* ── Unified Filter & Search Bar (пункт 1 + пункт 6) ── */}
      <div className="cp-toolbar rounded-2xl border p-2.5 sm:p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
        {/* Search input */}
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--color-text-tertiary)' }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по заголовку и тексту..."
            className="w-full pl-9 pr-8 py-2 rounded-xl cp-field text-xs font-mono"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-white/10 theme-light:hover:bg-black/5"
              style={{ color: 'var(--color-text-tertiary)' }}
              aria-label="Очистить поиск"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Status filter pills */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 lg:pb-0">
          {STATUS_FILTERS.map((item) => {
            const active = filterStatus === item.key;
            const count = statusCounts[item.key as keyof typeof statusCounts] ?? 0;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilterStatus(item.key)}
                className="cp-filter-pill flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-medium whitespace-nowrap border transition-colors nx-press"
                style={
                  active
                    ? {
                        backgroundColor: item.color
                          ? `color-mix(in srgb, ${item.color} 18%, transparent)`
                          : 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                        color: item.color || 'var(--color-primary)',
                        borderColor: item.color
                          ? `color-mix(in srgb, ${item.color} 42%, transparent)`
                          : 'color-mix(in srgb, var(--color-primary) 42%, transparent)',
                      }
                    : undefined
                }
              >
                {item.color && <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: item.color }} />}
                <span>{item.label}</span>
                <span className="opacity-70 text-[10px]">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden lg:block w-px h-6 bg-white/10 theme-light:bg-black/10" />

        {/* Platform filter pills (multi-platform counts!) */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 lg:pb-0">
          <button
            type="button"
            onClick={() => setFilterPlatform('all')}
            className="cp-filter-pill px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold whitespace-nowrap border transition-colors nx-press"
            style={
              filterPlatform === 'all'
                ? {
                    backgroundColor: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                    color: 'var(--color-primary)',
                    borderColor: 'color-mix(in srgb, var(--color-primary) 42%, transparent)',
                  }
                : undefined
            }
          >
            ВСЕ · {platformCounts.all}
          </button>
          {ALL_PLATFORMS.map((platform) => {
            const cfg = PLATFORM_CONFIG[platform];
            const active = filterPlatform === platform;
            return (
              <button
                key={platform}
                type="button"
                onClick={() => setFilterPlatform(platform)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold whitespace-nowrap border transition-colors nx-press ${active ? 'cp-on-accent' : ''}`}
                style={
                  active
                    ? {
                        background: cfg.gradient,
                        color: '#fff',
                        borderColor: 'transparent',
                      }
                    : {
                        color: 'var(--color-text-secondary)',
                        borderColor: 'color-mix(in srgb, var(--color-border) 45%, transparent)',
                      }
                }
              >
                {cfg.icon}
                <span>{cfg.shortLabel}</span>
                <span className={active ? 'text-white/80 text-[10px]' : 'opacity-65 text-[10px]'}>
                  {platformCounts[platform]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Main 2-column Editorial Workspace ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5 items-start">
        {/* Left 8–9 cols: Calendar / Week / FullCalendar */}
        <div className="lg:col-span-8 xl:col-span-9 min-w-0">
          {isLoading ? (
            <div className="nx-panel p-6 space-y-4">
              <div className="h-8 w-48 rounded-lg animate-pulse bg-white/10 theme-light:bg-black/10" />
              <div className="grid grid-cols-7 gap-2">
                {Array.from({ length: 35 }, (_, i) => (
                  <div key={i} className="h-16 md:h-24 rounded-xl animate-pulse bg-white/5 theme-light:bg-black/5" />
                ))}
              </div>
            </div>
          ) : calendarView === 'full' ? (
            <div className="nx-panel p-3 md:p-5 overflow-hidden">
              <Suspense fallback={<div className="h-64 flex items-center justify-center"><NexusSpinner isVisible /></div>}>
                <FullCalendarView
                  posts={posts}
                  filterPlatform={filterPlatform}
                  filterStatus={filterStatus}
                  searchQuery={searchQuery}
                  canEdit={canEdit}
                  onDateClick={(date) => {
                    if (canEdit) openCreateModal(date);
                    else handleSelectDay(date);
                  }}
                  onEventClick={(post) => openEditModal(post)}
                  onEventDrop={handleFullCalendarDrop}
                />
              </Suspense>
            </div>
          ) : calendarView === 'week' ? (
            <div className="nx-panel p-3 md:p-5 overflow-hidden">
              <Suspense fallback={<div className="h-64 flex items-center justify-center"><NexusSpinner isVisible /></div>}>
                <WeekAccordionView
                  posts={posts}
                  filterPlatform={filterPlatform}
                  filterStatus={filterStatus}
                  searchQuery={searchQuery}
                  canEdit={canEdit}
                  onEdit={openEditModal}
                  onDelete={handleDelete}
                  onDuplicate={(post) => {
                    setEditingPost(null);
                    setDuplicateFrom(post);
                    setEditorInitialDate(post.scheduledDate ? post.scheduledDate.slice(0, 16) : undefined);
                    setShowModal(true);
                  }}
                  onCreateForDate={(date) => openCreateModal(date)}
                  onQuickStatusChange={handleQuickStatusChange}
                  onMovePostDate={handleMovePostDate}
                  onCopyText={handleCopyPostText}
                />
              </Suspense>
            </div>
          ) : (
            <MonthGridCalendar
              currentDate={currentDate}
              selectedDate={selectedDate}
              postsByDate={postsByDate}
              canEdit={canEdit}
              onSelectDay={handleSelectDay}
              onOpenDayModal={openDayModal}
              onQuickAddForDate={(date) => openCreateModal(date)}
              onOpenPost={openEditModal}
              onContextMenu={handleContextMenu}
              onMovePostDate={handleMovePostDate}
              onMonthChange={setCurrentDate}
              onGoToToday={() => {
                const now = new Date();
                setCurrentDate(now);
                setSelectedDate(now);
              }}
            />
          )}
        </div>

        {/* Right 3–4 cols: Contextual Desk Sidebar */}
        <aside className="lg:col-span-4 xl:col-span-3 space-y-4 lg:sticky lg:top-4">
          {/* 1. Search / Status Filter Results across ALL dates */}
          {isFiltering && (
            <div className="nx-panel p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider" style={{ color: 'var(--color-primary)' }}>
                  НАЙДЕНО ({matchedPosts.length})
                </h3>
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); setFilterStatus('all'); }}
                  className="text-[11px] font-mono hover:underline"
                  style={{ color: 'var(--color-text-tertiary)' }}
                >
                  Сбросить
                </button>
              </div>

              {matchedPosts.length > 0 ? (
                <div className="space-y-2 max-h-[280px] overflow-y-auto pr-0.5">
                  {matchedPosts.map((post) => {
                    const st = getStatusMeta(post.status);
                    return (
                      <div
                        key={post.id}
                        onClick={() => {
                          if (post.scheduledDate) {
                            const d = parseLocalDate(post.scheduledDate);
                            setCurrentDate(new Date(d.getFullYear(), d.getMonth(), 1));
                            setSelectedDate(d);
                          }
                          openEditModal(post);
                        }}
                        className="cp-post-card rounded-xl border p-2.5 cursor-pointer"
                        style={{
                          borderColor: 'color-mix(in srgb, var(--color-border) 48%, transparent)',
                          borderLeft: `3px solid ${st.color}`,
                        }}
                      >
                        <div className="flex items-center justify-between gap-1.5 mb-1">
                          <PlatformBadges post={post} size="xs" />
                          <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                            {post.scheduledDate ? formatShortDateKR(parseLocalDate(post.scheduledDate)) : 'без даты'}
                          </span>
                        </div>
                        <p className="text-xs font-semibold truncate" style={{ color: 'var(--color-text-primary)' }}>
                          {post.title}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs font-mono py-2" style={{ color: 'var(--color-text-tertiary)' }}>
                  По выбранным фильтрам ничего не найдено
                </p>
              )}
            </div>
          )}

          {/* 2. Unscheduled posts («БЕЗ ДАТЫ» — пункт 1, draggable straight to calendar!) */}
          <div className="nx-panel p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--color-text-secondary)' }}>
                <Inbox className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                БЕЗ ДАТЫ
                <span
                  className="px-1.5 py-0.5 rounded text-[10px]"
                  style={{
                    backgroundColor: unscheduledPosts.length
                      ? 'color-mix(in srgb, var(--color-warning) 18%, transparent)'
                      : 'color-mix(in srgb, var(--color-text-primary) 7%, transparent)',
                    color: unscheduledPosts.length ? 'var(--color-warning)' : 'var(--color-text-tertiary)',
                  }}
                >
                  {unscheduledPosts.length}
                </span>
              </h3>
              {canEdit && unscheduledPosts.length > 0 && (
                <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                  перетащите в календарь
                </span>
              )}
            </div>

            {unscheduledPosts.length > 0 ? (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-0.5">
                {unscheduledPosts.map((post) => (
                  <div
                    key={post.id}
                    draggable={canEdit}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(POST_DND_MIME, post.id);
                      e.dataTransfer.setData('text/plain', post.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    className="cp-post-card rounded-xl border p-2.5 space-y-2"
                    style={{ borderColor: 'color-mix(in srgb, var(--color-border) 50%, transparent)' }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className="min-w-0 flex-1 cursor-pointer"
                        onClick={() => openEditModal(post)}
                      >
                        <PlatformBadges post={post} size="xs" />
                        <p className="text-xs font-semibold mt-1 truncate" style={{ color: 'var(--color-text-primary)' }}>
                          {post.title}
                        </p>
                      </div>
                      <StatusPill
                        status={post.status}
                        canEdit={canEdit}
                        compact
                        onChange={(next) => handleQuickStatusChange(post.id, next)}
                      />
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            const today = new Date();
                            setCurrentDate(new Date(today.getFullYear(), today.getMonth(), 1));
                            handleMovePostDate(post.id, today);
                          }}
                          className="cp-mini-btn flex-1 py-1 px-2 rounded-lg text-[10px] font-mono"
                        >
                          На сегодня
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(post)}
                          className="cp-mini-btn py-1 px-2 rounded-lg text-[10px] font-mono"
                        >
                          Дата…
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                Все посты распределены по датам
              </p>
            )}
          </div>

          {/* 3. Selected day panel (defaults to today!) */}
          <div className="nx-panel p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm md:text-base font-bold font-mono" style={{ color: 'var(--color-text-primary)' }}>
                {selectedDate
                  ? selectedDate.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }).toUpperCase()
                  : 'ВЫБЕРИТЕ ДЕНЬ'}
              </h3>
              {selectedDate && (
                <div className="flex items-center gap-1">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openCreateModal(selectedDate)}
                      className="p-1.5 rounded-lg cp-mini-btn"
                      title="Добавить пост на этот день"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openDayModal(selectedDate)}
                    className="p-1.5 rounded-lg cp-mini-btn"
                    title="Открыть списком"
                  >
                    <Calendar className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDate(null)}
                    className="p-1.5 rounded-lg cp-mini-btn"
                    title="Сбросить выбор"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {selectedDate ? (
              selectedDatePosts.length > 0 ? (
                <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-0.5">
                  {selectedDatePosts.map((post) => {
                    const st = getStatusMeta(post.status);
                    const d = post.scheduledDate ? parseLocalDate(post.scheduledDate) : null;
                    const timeText = d && hasExplicitTime(post.scheduledDate) ? formatTimeShort(d) : null;
                    return (
                      <div
                        key={post.id}
                        draggable={canEdit}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(POST_DND_MIME, post.id);
                          e.dataTransfer.setData('text/plain', post.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        className="cp-post-card rounded-xl border p-3 space-y-2"
                        style={{
                          borderColor: 'color-mix(in srgb, var(--color-border) 52%, transparent)',
                          borderLeft: `3px solid ${st.color}`,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <PlatformBadges post={post} size="xs" />
                            {timeText && (
                              <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                                {timeText}
                              </span>
                            )}
                          </div>
                          <StatusPill
                            status={post.status}
                            canEdit={canEdit}
                            compact
                            onChange={(next) => handleQuickStatusChange(post.id, next)}
                          />
                        </div>

                        <div
                          className="flex items-start gap-2.5 cursor-pointer"
                          onClick={() => openEditModal(post)}
                        >
                          {post.imageUrl && (
                            <SmartImage
                              src={post.thumbnailUrl || post.imageUrl}
                              alt=""
                              className="w-12 h-12 rounded-lg object-cover flex-shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs font-semibold leading-snug" style={{ color: 'var(--color-text-primary)' }}>
                              {post.title}
                            </h4>
                            <p className="text-[11px] line-clamp-2 mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                              {stripHtml(post.content)}
                            </p>
                          </div>
                        </div>

                        {/* Always visible action row (touch-friendly!) */}
                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => handleCopyPostText(post)}
                            className="cp-mini-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono"
                            title="Скопировать чистый текст"
                          >
                            {copiedId === post.id ? <CopyCheck className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            {copiedId === post.id ? 'Скопир.' : 'Текст'}
                          </button>
                          {canEdit && post.status !== 'опубликован' && (
                            <button
                              type="button"
                              onClick={() => handleQuickStatusChange(post.id, 'опубликован')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono font-semibold transition-colors bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25"
                              title="Отметить опубликованным"
                            >
                              <Check className="w-3 h-3" /> Опубл.
                            </button>
                          )}
                          <div className="ml-auto flex items-center gap-1">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(post)}
                                  className="cp-mini-btn p-1.5 rounded-lg"
                                  title="Изменить"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(post.id)}
                                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 transition-colors"
                                  title="Удалить"
                                >
                                  <Trash className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  title="Нет постов"
                  description={canEdit ? 'В этот день публикаций пока нет.' : 'На выбранную дату постов нет.'}
                  actionLabel={canEdit ? 'СОЗДАТЬ ПОСТ' : undefined}
                  onAction={canEdit ? () => openCreateModal(selectedDate) : undefined}
                />
              )
            ) : (
              <div className="text-center py-6">
                <Calendar className="w-8 h-8 mx-auto mb-2 opacity-30" style={{ color: 'var(--color-text-tertiary)' }} />
                <p className="font-mono text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Выберите день в календаре
                </p>
              </div>
            )}
          </div>

          {/* 4. Compact Month Progress (replaces old broken legacy-platform stats) */}
          <div className="nx-panel p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="font-bold" style={{ color: 'var(--color-text-secondary)' }}>
                МЕСЯЦ
              </span>
              <span style={{ color: 'var(--color-text-primary)' }}>
                {monthProgress.published} / {monthProgress.total} опубл.
              </span>
            </div>
            {monthProgress.total > 0 ? (
              <>
                <div className="h-2 rounded-full overflow-hidden flex bg-white/10 theme-light:bg-black/10">
                  {monthProgress.published > 0 && (
                    <div
                      style={{
                        width: `${(monthProgress.published / monthProgress.total) * 100}%`,
                        backgroundColor: '#16a34a',
                      }}
                    />
                  )}
                  {monthProgress.planned > 0 && (
                    <div
                      style={{
                        width: `${(monthProgress.planned / monthProgress.total) * 100}%`,
                        backgroundColor: '#00b4d8',
                      }}
                    />
                  )}
                  {monthProgress.draft > 0 && (
                    <div
                      style={{
                        width: `${(monthProgress.draft / monthProgress.total) * 100}%`,
                        backgroundColor: '#8b8fa3',
                      }}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#8b8fa3]" /> {monthProgress.draft} черн.
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#00b4d8]" /> {monthProgress.planned} план
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16a34a]" /> {monthProgress.published} опубл.
                  </span>
                </div>
              </>
            ) : (
              <p className="text-[11px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                В этом месяце запланированных постов пока нет
              </p>
            )}
          </div>
        </aside>
      </div>

      {/* ── Context Menu (right-click on day) ── */}
      <AnimatePresence>
        {contextMenu && (() => {
          const menuWidth = 220;
          const menuHeight = 180;
          const left = Math.max(8, Math.min(contextMenu.x, window.innerWidth - menuWidth - 8));
          const top = Math.max(8, Math.min(contextMenu.y, window.innerHeight - menuHeight - 8));
          return (
            <motion.div
              ref={contextMenuRef}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              className="fixed z-[100] glass-frost rounded-xl p-1.5 shadow-2xl min-w-[200px]"
              style={{ left, top }}
            >
              <div className="text-[11px] font-mono px-3 py-1.5 mb-0.5" style={{ color: 'var(--color-primary)' }}>
                {contextMenu.date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
              </div>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const d = contextMenu.date;
                    setContextMenu(null);
                    setSelectedDate(d);
                    openCreateModal(d);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-mono hover:bg-white/10 theme-light:hover:bg-black/5 transition-colors"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  <Plus className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                  Добавить пост
                </button>
              )}

              {contextMenu.posts.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => openDayModal(contextMenu.date)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-mono hover:bg-white/10 theme-light:hover:bg-black/5 transition-colors"
                    style={{ color: 'var(--color-text-primary)' }}
                  >
                    <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--color-accent)' }} />
                    Все посты ({contextMenu.posts.length})
                  </button>

                  {canEdit && (
                    <>
                      <div className="h-px my-1 bg-white/10 theme-light:bg-black/10" />
                      <button
                        type="button"
                        onClick={() => handleDeleteAllForDay(contextMenu.date)}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-mono text-red-500 hover:bg-red-500/10 transition-colors"
                      >
                        <Trash className="w-3.5 h-3.5" />
                        Удалить все ({contextMenu.posts.length})
                      </button>
                    </>
                  )}
                </>
              )}
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* ── Day Detail Modal ── */}
      <AnimatePresence>
        {showDayModal && selectedDate && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 flex items-center justify-center z-[100] p-3 sm:p-4"
            style={{ backgroundColor: 'rgba(0,0,0,0.62)', backdropFilter: 'blur(4px)' }}
            onClick={() => {
              if (Date.now() - dayModalAtRef.current > 320) setShowDayModal(false);
            }}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 14 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 10 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="cp-modal-panel rounded-2xl p-4 sm:p-5 w-full max-w-xl max-h-[82vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base sm:text-lg font-bold font-mono flex items-center gap-2" style={{ color: 'var(--color-text-primary)' }}>
                    <Calendar className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
                    {selectedDate.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </h2>
                  <p className="text-xs font-mono mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                    Постов в этот день: {selectedDatePosts.length}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openCreateModal(selectedDate)}
                      className="p-2 rounded-lg cp-mini-btn"
                      title="Добавить пост"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowDayModal(false)}
                    className="p-2 rounded-lg cp-mini-btn"
                    title="Закрыть"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedDatePosts.length > 0 ? (
                <div className="space-y-2">
                  {selectedDatePosts.map((post) => {
                    const isExpanded = expandedPost === post.id;
                    const d = post.scheduledDate ? parseLocalDate(post.scheduledDate) : null;
                    const timeText = d && hasExplicitTime(post.scheduledDate) ? formatTimeShort(d) : null;
                    return (
                      <div
                        key={post.id}
                        className="cp-post-card rounded-xl border overflow-hidden"
                        style={{ borderColor: 'color-mix(in srgb, var(--color-border) 50%, transparent)' }}
                      >
                        <div className="flex items-center gap-2 px-3.5 py-3">
                          <button
                            type="button"
                            onClick={() => setExpandedPost(isExpanded ? null : post.id)}
                            className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                          >
                            <PlatformBadges post={post} size="xs" />
                            {timeText && (
                              <span className="text-[10px] font-mono flex-shrink-0" style={{ color: 'var(--color-text-tertiary)' }}>
                                {timeText}
                              </span>
                            )}
                            <span className="text-sm font-semibold truncate flex-1" style={{ color: 'var(--color-text-primary)' }}>
                              {post.title}
                            </span>
                          </button>
                          <StatusPill
                            status={post.status}
                            canEdit={canEdit}
                            compact
                            onChange={(next) => handleQuickStatusChange(post.id, next)}
                          />
                        </div>

                        <div className={`grid transition-[grid-template-rows] duration-200 ease-out ${isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                          <div className="overflow-hidden min-h-0">
                            <div className="px-3.5 pb-3.5 pt-2 border-t cp-subborder space-y-3">
                              {post.imageUrl && (
                                <SmartImage
                                  src={post.thumbnailUrl || post.imageUrl}
                                  alt=""
                                  className="w-full max-h-44 object-cover rounded-lg"
                                />
                              )}
                              <p className="text-xs leading-relaxed whitespace-pre-wrap" style={{ color: 'var(--color-text-secondary)' }}>
                                {stripHtml(post.content)}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleCopyPostText(post)}
                                  className="cp-mini-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono"
                                >
                                  <Copy className="w-3.5 h-3.5" /> Текст
                                </button>
                                {canEdit && post.status !== 'опубликован' && (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickStatusChange(post.id, 'опубликован')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25"
                                  >
                                    <Check className="w-3.5 h-3.5" /> Опубликовать
                                  </button>
                                )}
                                {canEdit && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowDayModal(false);
                                        openEditModal(post);
                                      }}
                                      className="cp-mini-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono"
                                    >
                                      <Edit className="w-3.5 h-3.5" /> Изменить
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDelete(post.id)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono text-red-500 hover:bg-red-500/10"
                                    >
                                      <Trash className="w-3.5 h-3.5" /> Удалить
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  title="Нет постов"
                  description="На выбранную дату публикаций нет."
                  actionLabel={canEdit ? 'СОЗДАТЬ ПОСТ' : undefined}
                  onAction={canEdit ? () => openCreateModal(selectedDate) : undefined}
                />
              )}

              {canEdit && selectedDatePosts.length > 1 && (
                <div className="mt-4 pt-3 border-t cp-subborder">
                  <button
                    type="button"
                    onClick={() => handleDeleteAllForDay(selectedDate)}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-mono text-red-500 hover:bg-red-500/10 border border-red-500/25 transition-colors"
                  >
                    <Trash className="w-4 h-4" />
                    Удалить все посты за день
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Create / Edit / View Modal ── */}
      <PostEditorModal
        isOpen={showModal}
        editingPost={editingPost}
        duplicateFrom={duplicateFrom}
        initialDate={editorInitialDate}
        canEdit={canEdit}
        isSaving={isSaving}
        onClose={() => {
          setShowModal(false);
          setEditingPost(null);
          setDuplicateFrom(null);
        }}
        onSubmit={handleEditorSubmit}
      />

      {/* ── Confirm Modal ── */}
      <ConfirmModal
        isOpen={confirmState.isOpen}
        onConfirm={() => { confirmState.onConfirm(); closeConfirm(); }}
        onCancel={closeConfirm}
        title={confirmState.title}
        message={confirmState.message}
        type={confirmState.type}
      />

      <NexusSpinner isVisible={isSaving} text="СОХРАНЕНИЕ..." />
    </div>
  );
}
