import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity, RefreshCw, Download, Search, Users, LogIn, LogOut,
  Upload, ClipboardCheck, FileText, ClipboardList, Brain, CheckSquare,
  Calendar, Rocket, BookOpen, ShieldCheck, SlidersHorizontal, Database,
  Trash2, Pencil, UserPlus, UserCog, Wrench, Zap, Globe,
  ChevronDown, RotateCcw, Clock, X, Radio, Pause, ArrowUp, Filter, UserCircle,
} from 'lucide-react';
import { dashboardApi, ActivityLogItem, ActivityUserSummary, ActivityLogResponse } from '../services/api';
import { useTheme } from '../context/ThemeContext';
import { getSocket } from '../services/socket';
import { showToast } from '../components/ui/NexusModal';
import EmptyState from '../components/ui/EmptyState';
import UserDossierModal from '../components/admin/UserDossierModal';

const DEFAULT_TZ = 'Asia/Krasnoyarsk';
const PAGE_SIZE = 50;

// ── Labels & metadata ──

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Супер-админ',
  руководитель: 'Руководитель',
  информационный: 'Информационный',
  туризм: 'Туризм',
  редактор: 'Редактор',
  smm: 'SMM',
  документовед: 'Документовед',
  мол: 'МОЛ',
};

const MODULE_CHIPS: { id: string; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'auth', label: 'Вход / выход' },
  { id: 'materials', label: 'Файлы' },
  { id: 'registrations', label: 'Регистрации' },
  { id: 'content', label: 'Посты' },
  { id: 'surveys', label: 'Опросы' },
  { id: 'quizzes', label: 'Квизы' },
  { id: 'kanban', label: 'Задачи' },
  { id: 'projects', label: 'Проекты' },
  { id: 'events', label: 'Мероприятия' },
  { id: 'knowledge', label: 'База знаний' },
  { id: 'lists', label: 'Списки' },
  { id: 'widgets', label: 'Виджеты' },
  { id: 'users', label: 'Пользователи' },
  { id: 'admin', label: 'Админка' },
];

const MODULE_LABELS: Record<string, string> = {
  auth: 'Вход / выход',
  materials: 'Файлы',
  registrations: 'Регистрации',
  content: 'Контент-план',
  surveys: 'Опросы',
  quizzes: 'Квизы',
  kanban: 'Задачи',
  events: 'Мероприятия',
  projects: 'Проекты',
  knowledge: 'База знаний',
  lists: 'Списки',
  widgets: 'Виджеты',
  users: 'Пользователи',
  admin: 'Админка',
  ideas: 'Идеи',
  partners: 'Партнёры',
  brand: 'Банк промо',
  inventory: 'Оборудование',
  vacations: 'Отпуска',
  tools: 'Инструменты',
  chat: 'Чат',
  links: 'Ссылки',
  collage: 'Коллаж',
  other: 'Другое',
};

const ACTION_META: Record<string, { label: string; color: string; icon: typeof Activity }> = {
  user_login: { label: 'Вход в систему', color: '#10b981', icon: LogIn },
  user_logout: { label: 'Выход из системы', color: '#f59e0b', icon: LogOut },
  user_created: { label: 'Создан пользователь', color: '#8b5cf6', icon: UserPlus },
  user_updated: { label: 'Обновлён пользователь', color: '#3b82f6', icon: UserCog },
  user_deleted: { label: 'Удалён пользователь', color: '#ef4444', icon: Trash2 },
  file_uploaded: { label: 'Загрузка файла', color: '#06b6d4', icon: Upload },
  file_updated: { label: 'Обновление файла', color: '#3b82f6', icon: Pencil },
  file_deleted: { label: 'Удаление файла', color: '#ef4444', icon: Trash2 },
  post_created: { label: 'Создание поста', color: '#ec4899', icon: FileText },
  post_updated: { label: 'Обновление поста', color: '#3b82f6', icon: Pencil },
  post_published: { label: 'Публикация поста', color: '#10b981', icon: FileText },
  post_deleted: { label: 'Удаление поста', color: '#ef4444', icon: Trash2 },
  registration_created: { label: 'Создание регистрации', color: '#8b5cf6', icon: ClipboardCheck },
  registration_updated: { label: 'Обновление регистрации', color: '#3b82f6', icon: ClipboardCheck },
  registration_deleted: { label: 'Удаление регистрации', color: '#ef4444', icon: Trash2 },
  registration_duplicated: { label: 'Дублирование регистрации', color: '#8b5cf6', icon: ClipboardCheck },
  submission_created: { label: 'Добавлена заявка', color: '#8b5cf6', icon: UserPlus },
  submission_updated: { label: 'Обновление заявки', color: '#3b82f6', icon: ClipboardCheck },
  submission_cancelled: { label: 'Отмена заявки', color: '#f59e0b', icon: X },
  submission_deleted: { label: 'Удаление заявки', color: '#ef4444', icon: Trash2 },
  submission_attended: { label: 'Отметка посещения', color: '#10b981', icon: ClipboardCheck },
  survey_created: { label: 'Создание опроса', color: '#14b8a6', icon: ClipboardList },
  survey_updated: { label: 'Обновление опроса', color: '#3b82f6', icon: ClipboardList },
  survey_deleted: { label: 'Удаление опроса', color: '#ef4444', icon: Trash2 },
  survey_duplicated: { label: 'Дублирование опроса', color: '#14b8a6', icon: ClipboardList },
  quiz_created: { label: 'Создание квиза', color: '#6366f1', icon: Brain },
  quiz_updated: { label: 'Обновление квиза', color: '#3b82f6', icon: Brain },
  quiz_deleted: { label: 'Удаление квиза', color: '#ef4444', icon: Trash2 },
  list_created: { label: 'Создание списка', color: '#06b6d4', icon: ClipboardList },
  list_updated: { label: 'Обновление списка', color: '#3b82f6', icon: ClipboardList },
  list_deleted: { label: 'Удаление списка', color: '#ef4444', icon: Trash2 },
  widget_created: { label: 'Создание виджета', color: '#06b6d4', icon: Zap },
  widget_updated: { label: 'Обновление виджета', color: '#3b82f6', icon: Zap },
  widget_deleted: { label: 'Удаление виджета', color: '#ef4444', icon: Trash2 },
  kanban_created: { label: 'Создание задачи', color: '#f97316', icon: CheckSquare },
  kanban_updated: { label: 'Обновление задачи', color: '#3b82f6', icon: CheckSquare },
  kanban_deleted: { label: 'Удаление задачи', color: '#ef4444', icon: Trash2 },
  event_created: { label: 'Создание мероприятия', color: '#eab308', icon: Calendar },
  event_updated: { label: 'Обновление мероприятия', color: '#3b82f6', icon: Calendar },
  event_deleted: { label: 'Удаление мероприятия', color: '#ef4444', icon: Trash2 },
  project_created: { label: 'Создание проекта', color: '#06b6d4', icon: Rocket },
  project_updated: { label: 'Обновление проекта', color: '#3b82f6', icon: Rocket },
  project_deleted: { label: 'Удаление проекта', color: '#ef4444', icon: Trash2 },
  knowledge_created: { label: 'Создание статьи', color: '#10b981', icon: BookOpen },
  knowledge_updated: { label: 'Обновление статьи', color: '#3b82f6', icon: BookOpen },
  knowledge_deleted: { label: 'Удаление статьи', color: '#ef4444', icon: Trash2 },
  effects_updated: { label: 'Эффекты сайта', color: '#a855f7', icon: SlidersHorizontal },
  maintenance_updated: { label: 'Техработы', color: '#f59e0b', icon: Wrench },
  backup_created: { label: 'Бэкап БД', color: '#10b981', icon: Database },
  session_revoked: { label: 'Завершена сессия', color: '#ef4444', icon: LogOut },
  user_sessions_revoked: { label: 'Сброс сессий пользователя', color: '#ef4444', icon: LogOut },
  all_sessions_revoked: { label: 'Массовый сброс сессий', color: '#ef4444', icon: LogOut },
  sessions_cleaned: { label: 'Очистка истории сессий', color: '#f59e0b', icon: Database },
};

function getActionMeta(type: string): { label: string; color: string; icon: typeof Activity } {
  if (ACTION_META[type]) return ACTION_META[type];
  const t = String(type || '').toLowerCase();
  if (t.includes('delete')) return { label: type, color: '#ef4444', icon: Trash2 };
  if (t.includes('upload')) return { label: type, color: '#06b6d4', icon: Upload };
  if (t.includes('create') || t.endsWith('_post')) return { label: type, color: '#10b981', icon: Activity };
  if (t.includes('update') || t.endsWith('_put') || t.endsWith('_patch')) return { label: type, color: '#3b82f6', icon: Pencil };
  return { label: type || 'Действие', color: 'var(--color-primary)', icon: Zap };
}

// ── Timezone-safe UTC helpers (Asia/Krasnoyarsk) ──

function parseSqliteUtc(raw?: string | null): Date | null {
  if (!raw) return null;
  const iso = /[TzZ]/.test(raw) ? raw : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function ymdInTz(date: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value || '1970';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

function offsetYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function formatTimeSecTz(d: Date, tz: string): string {
  return d.toLocaleTimeString('ru-RU', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatShortDateTimeTz(raw: string | null, tz: string): string {
  const d = parseSqliteUtc(raw);
  if (!d) return 'нет данных';
  const now = Date.now();
  const diff = now - d.getTime();
  if (diff >= 0 && diff < 60_000) return 'только что';
  if (diff >= 0 && diff < 3_600_000) return `${Math.floor(diff / 60_000)} мин назад`;
  if (diff >= 0 && diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} ч назад`;
  return d.toLocaleString('ru-RU', {
    timeZone: tz,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDayHeading(ymd: string, todayYmd: string, yesterdayYmd: string): string {
  if (ymd === todayYmd) return 'Сегодня';
  if (ymd === yesterdayYmd) return 'Вчера';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const sameYear = ymd.slice(0, 4) === todayYmd.slice(0, 4);
  return dt.toLocaleDateString('ru-RU', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

function getInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0]?.[0] || '?').toUpperCase();
}

type DatePreset = 'all' | 'today' | 'yesterday' | '7d' | '30d' | 'custom';

type UserSortMode = 'activity' | 'alpha' | 'online';

export default function AdminActivity() {
  const { themeName } = useTheme();
  const [searchParams] = useSearchParams();
  const colorScheme: React.CSSProperties['colorScheme'] = themeName === 'office-light' ? 'light' : 'dark';

  const initialUserParam = searchParams.get('userId') || 'all';

  const [data, setData] = useState<ActivityLogResponse | null>(null);
  const [items, setItems] = useState<ActivityLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Live Socket.IO state
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [pendingLiveItems, setPendingLiveItems] = useState<ActivityLogItem[]>([]);
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(() => new Set());

  // Employee dossier modal
  const [dossierUserId, setDossierUserId] = useState<string | null>(null);

  // Filters
  const [userId, setUserId] = useState<string>(initialUserParam);
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');

  // Left panel controls
  const [userSearch, setUserSearch] = useState('');
  const [userSort, setUserSort] = useState<UserSortMode>('activity');
  const [mobileUsersOpen, setMobileUsersOpen] = useState(false);

  const tz = data?.timezone || DEFAULT_TZ;
  const requestSeq = useRef(0);
  const itemsCountRef = useRef(0);
  const highlightTimersRef = useRef<number[]>([]);
  const todayYmd = useMemo(() => ymdInTz(new Date(), tz), [tz]);
  const yesterdayYmd = useMemo(() => offsetYmd(todayYmd, -1), [todayYmd]);

  useEffect(() => {
    itemsCountRef.current = items.length;
  }, [items.length]);

  useEffect(() => {
    return () => {
      for (const t of highlightTimersRef.current) window.clearTimeout(t);
    };
  }, []);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const markHighlighted = useCallback((ids: string[]) => {
    if (!ids.length) return;
    setHighlightedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
    const timer = window.setTimeout(() => {
      setHighlightedIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    }, 2200);
    highlightTimersRef.current.push(timer);
  }, []);

  const openDossier = useCallback((id?: string | null) => {
    if (!id) {
      showToast('Карточка для этой записи недоступна', 'error');
      return;
    }
    setDossierUserId(id);
  }, []);

  const fetchPage = useCallback(
    async (offset: number, append: boolean) => {
      const seq = ++requestSeq.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await dashboardApi.getActivityLog({
          userId: userId !== 'all' ? userId : undefined,
          module: moduleFilter !== 'all' ? moduleFilter : undefined,
          type: typeFilter !== 'all' ? typeFilter : undefined,
          search: search || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          limit: PAGE_SIZE,
          offset,
        });
        if (seq !== requestSeq.current) return;
        const payload = res.data;
        if (res.success && payload) {
          setData(payload);
          setTotal(payload.total);
          setItems((prev) => (append ? [...prev, ...payload.items] : payload.items));
          if (!append) setPendingLiveItems([]);
        }
      } catch (err: any) {
        if (seq !== requestSeq.current) return;
        const msg = err?.response?.data?.error || 'Не удалось загрузить журнал активности';
        showToast(msg, 'error');
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [userId, moduleFilter, typeFilter, search, fromDate, toDate],
  );

  useEffect(() => {
    fetchPage(0, false);
  }, [fetchPage]);

  // Helper: check whether an incoming live activity matches current filters
  const matchesCurrentFilters = useCallback(
    (ev: ActivityLogItem): boolean => {
      if (userId !== 'all' && ev.userId !== userId) return false;
      if (typeFilter !== 'all' && ev.type !== typeFilter) return false;
      if (moduleFilter !== 'all') {
        if (moduleFilter === 'auth' && ev.module !== 'auth' && ev.type !== 'user_login' && ev.type !== 'user_logout') return false;
        else if (moduleFilter === 'materials' && ev.module !== 'materials' && !ev.type.startsWith('material_') && !ev.type.startsWith('file_')) return false;
        else if (moduleFilter === 'content' && ev.module !== 'content' && !ev.type.startsWith('post_')) return false;
        else if (moduleFilter === 'registrations' && ev.module !== 'registrations' && !ev.type.startsWith('registration_') && !ev.type.startsWith('submission_')) return false;
        else if (moduleFilter === 'users' && ev.module !== 'users' && !(ev.type.startsWith('user_') && ev.type !== 'user_login' && ev.type !== 'user_logout')) return false;
        else if (moduleFilter === 'admin' && ev.module !== 'admin' && !ev.type.startsWith('effects_') && !ev.type.startsWith('maintenance_') && !ev.type.startsWith('backup_') && !ev.type.includes('session')) return false;
        else if (!['auth', 'materials', 'content', 'registrations', 'users', 'admin'].includes(moduleFilter) && ev.module !== moduleFilter) return false;
      }
      if (search) {
        const q = search.toLowerCase();
        const hay = `${ev.description} ${ev.userName} ${ev.username || ''} ${ev.ip || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (fromDate || toDate) {
        const dt = parseSqliteUtc(ev.createdAt);
        if (dt) {
          const ymd = ymdInTz(dt, tz);
          if (fromDate && ymd < fromDate) return false;
          if (toDate && ymd > toDate) return false;
        }
      }
      return true;
    },
    [userId, moduleFilter, typeFilter, search, fromDate, toDate, tz],
  );

  // Live Socket.IO subscription (admin:activity:new + users:online)
  useEffect(() => {
    const socket = getSocket();
    setSocketConnected(socket.connected);
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);

    const onNewActivity = (ev: ActivityLogItem) => {
      if (!ev || !ev.id) return;
      if (!liveEnabled) {
        if (matchesCurrentFilters(ev)) {
          setPendingLiveItems((prev) => (prev.some((x) => x.id === ev.id) ? prev : [ev, ...prev]));
        }
        return;
      }

      const matches = matchesCurrentFilters(ev);
      const canPrependImmediately =
        matches &&
        itemsCountRef.current <= PAGE_SIZE &&
        (typeof window === 'undefined' || window.scrollY < 140);

      // Live-update KPI stats & per-user counters
      const ymd = ev.createdAt ? ymdInTz(parseSqliteUtc(ev.createdAt) || new Date(), tz) : '';
      const withinDateRange = (!fromDate || ymd >= fromDate) && (!toDate || ymd <= toDate);
      if (withinDateRange && (userId === 'all' || userId === ev.userId)) {
        setData((prev) => {
          if (!prev) return prev;
          const s = prev.stats;
          const nextStats = {
            ...s,
            total: s.total + 1,
            logins: s.logins + (ev.type === 'user_login' ? 1 : 0),
            logouts: s.logouts + (ev.type === 'user_logout' ? 1 : 0),
            uploads: s.uploads + (['file_uploaded', 'material_uploaded', 'file_deleted', 'material_deleted'].includes(ev.type) ? 1 : 0),
            registrations: s.registrations + (ev.module === 'registrations' || ev.type.startsWith('registration_') || ev.type.startsWith('submission_') ? 1 : 0),
            posts: s.posts + (ev.module === 'content' || ev.type.startsWith('post_') ? 1 : 0),
          };
          const nextByUser = prev.byUser.map((u) => {
            if (u.userId !== ev.userId) return u;
            return {
              ...u,
              totalCount: u.totalCount + 1,
              loginCount: u.loginCount + (ev.type === 'user_login' ? 1 : 0),
              logoutCount: u.logoutCount + (ev.type === 'user_logout' ? 1 : 0),
              uploadCount: u.uploadCount + (['file_uploaded', 'material_uploaded'].includes(ev.type) ? 1 : 0),
              regCount: u.regCount + (ev.module === 'registrations' || ev.type.startsWith('registration_') || ev.type.startsWith('submission_') ? 1 : 0),
              postCount: u.postCount + (ev.module === 'content' || ev.type.startsWith('post_') ? 1 : 0),
              lastActionAt: ev.createdAt,
            };
          });
          return { ...prev, stats: nextStats, byUser: nextByUser };
        });
      } else if (withinDateRange) {
        setData((prev) => {
          if (!prev) return prev;
          const nextByUser = prev.byUser.map((u) =>
            u.userId === ev.userId ? { ...u, totalCount: u.totalCount + 1, lastActionAt: ev.createdAt } : u,
          );
          return { ...prev, byUser: nextByUser };
        });
      }

      if (!matches) return;

      if (canPrependImmediately) {
        setItems((prev) => (prev.some((x) => x.id === ev.id) ? prev : [ev, ...prev]));
        setTotal((t) => t + 1);
        markHighlighted([ev.id]);
      } else {
        setPendingLiveItems((prev) => (prev.some((x) => x.id === ev.id) ? prev : [ev, ...prev]));
      }
    };

    const onOnlineUsers = (ids: string[]) => {
      const onlineSet = new Set(Array.isArray(ids) ? ids : []);
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          byUser: prev.byUser.map((u) => ({ ...u, online: onlineSet.has(u.userId) })),
        };
      });
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('admin:activity:new', onNewActivity);
    socket.on('users:online', onOnlineUsers);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('admin:activity:new', onNewActivity);
      socket.off('users:online', onOnlineUsers);
    };
  }, [liveEnabled, matchesCurrentFilters, fromDate, toDate, userId, tz, markHighlighted]);

  const applyPendingLive = () => {
    if (!pendingLiveItems.length) return;
    if (!liveEnabled || items.length > PAGE_SIZE) {
      setLiveEnabled(true);
      fetchPage(0, false);
      return;
    }
    const toAdd = pendingLiveItems.filter((ev) => matchesCurrentFilters(ev));
    const ids = toAdd.map((x) => x.id);
    setItems((prev) => {
      const existing = new Set(prev.map((x) => x.id));
      const fresh = toAdd.filter((x) => !existing.has(x.id));
      return [...fresh, ...prev];
    });
    setTotal((t) => t + ids.length);
    setPendingLiveItems([]);
    markHighlighted(ids);
  };

  // Date preset application
  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    const nowYmd = ymdInTz(new Date(), tz);
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'today') {
      setFromDate(nowYmd);
      setToDate(nowYmd);
    } else if (preset === 'yesterday') {
      const y = offsetYmd(nowYmd, -1);
      setFromDate(y);
      setToDate(y);
    } else if (preset === '7d') {
      setFromDate(offsetYmd(nowYmd, -6));
      setToDate(nowYmd);
    } else if (preset === '30d') {
      setFromDate(offsetYmd(nowYmd, -29));
      setToDate(nowYmd);
    }
  };

  const resetFilters = () => {
    setUserId('all');
    setModuleFilter('all');
    setTypeFilter('all');
    setSearchInput('');
    setSearch('');
    setFromDate('');
    setToDate('');
    setDatePreset('all');
  };

  const hasActiveFilters =
    userId !== 'all' ||
    moduleFilter !== 'all' ||
    typeFilter !== 'all' ||
    Boolean(search) ||
    Boolean(fromDate) ||
    Boolean(toDate);

  // KPI click shortcuts
  const handleKpiClick = (kind: 'total' | 'logins' | 'logouts' | 'uploads' | 'registrations' | 'posts') => {
    if (kind === 'total') {
      setModuleFilter('all');
      setTypeFilter('all');
    } else if (kind === 'logins') {
      setModuleFilter('auth');
      setTypeFilter((prev) => (prev === 'user_login' ? 'all' : 'user_login'));
    } else if (kind === 'logouts') {
      setModuleFilter('auth');
      setTypeFilter((prev) => (prev === 'user_logout' ? 'all' : 'user_logout'));
    } else if (kind === 'uploads') {
      setTypeFilter('all');
      setModuleFilter((prev) => (prev === 'materials' ? 'all' : 'materials'));
    } else if (kind === 'registrations') {
      setTypeFilter('all');
      setModuleFilter((prev) => (prev === 'registrations' ? 'all' : 'registrations'));
    } else if (kind === 'posts') {
      setTypeFilter('all');
      setModuleFilter((prev) => (prev === 'content' ? 'all' : 'content'));
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const blob = await dashboardApi.exportActivityCsv({
        userId: userId !== 'all' ? userId : undefined,
        module: moduleFilter !== 'all' ? moduleFilter : undefined,
        type: typeFilter !== 'all' ? typeFilter : undefined,
        search: search || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexus-activity-${ymdInTz(new Date(), tz)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Журнал действий выгружен в CSV', 'success');
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Ошибка экспорта CSV', 'error');
    } finally {
      setExporting(false);
    }
  };

  // Filter & sort left-hand user list
  const filteredUsers = useMemo(() => {
    const list = [...(data?.byUser || [])];
    const q = userSearch.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (u) =>
            u.fullName.toLowerCase().includes(q) ||
            u.username.toLowerCase().includes(q) ||
            (u.position || '').toLowerCase().includes(q) ||
            (ROLE_LABELS[u.role] || u.role || '').toLowerCase().includes(q),
        )
      : list;

    filtered.sort((a, b) => {
      if (userSort === 'alpha') return a.fullName.localeCompare(b.fullName, 'ru');
      if (userSort === 'online') {
        if (a.online !== b.online) return a.online ? -1 : 1;
        if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
        return a.fullName.localeCompare(b.fullName, 'ru');
      }
      if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.fullName.localeCompare(b.fullName, 'ru');
    });
    return filtered;
  }, [data?.byUser, userSearch, userSort]);

  const selectedUserObj: ActivityUserSummary | null = useMemo(() => {
    if (userId === 'all') return null;
    return (data?.byUser || []).find((u) => u.userId === userId) || null;
  }, [data?.byUser, userId]);

  // Group activity items by Krasnoyarsk date
  const groupedDays = useMemo(() => {
    const groups: { dayKey: string; heading: string; rows: ActivityLogItem[] }[] = [];
    const indexMap = new Map<string, number>();
    for (const item of items) {
      const dt = parseSqliteUtc(item.createdAt);
      const key = dt ? ymdInTz(dt, tz) : 'unknown';
      let idx = indexMap.get(key);
      if (idx === undefined) {
        idx = groups.length;
        indexMap.set(key, idx);
        groups.push({
          dayKey: key,
          heading: dt ? formatDayHeading(key, todayYmd, yesterdayYmd) : 'Без даты',
          rows: [],
        });
      }
      groups[idx].rows.push(item);
    }
    return groups;
  }, [items, tz, todayYmd, yesterdayYmd]);

  const stats = data?.stats;
  const totalTeamActions = useMemo(
    () => (data?.byUser || []).reduce((s, u) => s + u.totalCount, 0),
    [data?.byUser],
  );

  const inputStyle: React.CSSProperties = {
    background: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
    border: '1px solid color-mix(in srgb, var(--color-border) 50%, transparent)',
    color: 'var(--color-text-primary)',
  };

  const optionStyle: React.CSSProperties = {
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text-primary)',
  };

  const dateInputStyle: React.CSSProperties = {
    ...inputStyle,
    colorScheme,
  };

  return (
    <div className="space-y-4 pb-8">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1
              className="text-xl sm:text-2xl font-bold font-mono tracking-wide flex items-center gap-2.5"
              style={{ color: 'var(--color-text-primary)' }}
            >
              <span
                className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{
                  background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)',
                  border: '1px solid color-mix(in srgb, var(--color-primary) 32%, transparent)',
                  color: 'var(--color-primary)',
                }}
              >
                <Activity className="w-5 h-5" />
              </span>
              АКТИВНОСТЬ ПОЛЬЗОВАТЕЛЕЙ
            </h1>
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold uppercase tracking-wider"
              style={{
                background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                color: 'var(--color-primary)',
                border: '1px solid color-mix(in srgb, var(--color-primary) 28%, transparent)',
              }}
            >
              SUPER ADMIN
            </span>
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-mono inline-flex items-center gap-1"
              style={{
                background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                color: 'var(--color-text-secondary)',
                border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
              }}
            >
              <Clock className="w-3 h-3" /> {tz}
            </span>
            <button
              type="button"
              onClick={() => setLiveEnabled((v) => !v)}
              title={liveEnabled ? 'Живое обновление включено (нажмите, чтобы поставить на паузу)' : 'Живое обновление на паузе (нажмите, чтобы включить)'}
              className="nx-press px-2.5 py-1 rounded-md text-[10px] font-mono font-semibold inline-flex items-center gap-1.5 transition-colors"
              style={{
                background: liveEnabled
                  ? 'color-mix(in srgb, #10b981 13%, transparent)'
                  : 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                color: liveEnabled ? '#10b981' : 'var(--color-text-secondary)',
                border: liveEnabled
                  ? '1px solid color-mix(in srgb, #10b981 34%, transparent)'
                  : '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
              }}
            >
              {liveEnabled ? (
                <>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${socketConnected ? 'animate-pulse' : ''}`}
                    style={{
                      backgroundColor: socketConnected ? '#10b981' : '#f59e0b',
                      boxShadow: socketConnected ? '0 0 6px rgba(16,185,129,0.8)' : 'none',
                    }}
                  />
                  <Radio className="w-3 h-3" /> LIVE
                </>
              ) : (
                <>
                  <Pause className="w-3 h-3" /> ПАУЗА
                </>
              )}
            </button>
          </div>
          <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--color-text-secondary)' }}>
            Журнал действий по каждому сотруднику: входы, выходы, загрузка файлов, регистрации, посты и все изменения в CRM
          </p>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => fetchPage(0, false)}
            disabled={loading}
            className="nx-press inline-flex items-center justify-center gap-2 px-3.5 py-2.5 min-h-[40px] rounded-xl text-xs font-mono font-semibold transition-colors disabled:opacity-50"
            style={{
              background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
              border: '1px solid color-mix(in srgb, var(--color-border) 55%, transparent)',
              color: 'var(--color-text-primary)',
            }}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Обновить
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || !data}
            className="btn-primary nx-press inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl text-xs font-mono font-bold disabled:opacity-50"
          >
            <Download className={`w-4 h-4 ${exporting ? 'animate-bounce' : ''}`} />
            Экспорт CSV
          </button>
        </div>
      </div>

      {/* ── Active user context banner ── */}
      {selectedUserObj && (
        <div
          className="glass rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'color-mix(in srgb, var(--color-primary) 40%, transparent)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-7 h-7 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center text-xs font-mono font-bold"
              style={{
                background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                color: 'var(--color-primary)',
              }}
            >
              {selectedUserObj.avatar ? (
                <img src={selectedUserObj.avatar} alt="" className="w-full h-full object-cover" />
              ) : (
                getInitials(selectedUserObj.fullName)
              )}
            </div>
            <div className="text-xs sm:text-sm truncate" style={{ color: 'var(--color-text-primary)' }}>
              Фильтр по пользователю: <span className="font-semibold">{selectedUserObj.fullName}</span>
              {selectedUserObj.position ? (
                <span style={{ color: 'var(--color-text-secondary)' }}> · {selectedUserObj.position}</span>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openDossier(selectedUserObj.userId)}
              className="nx-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-semibold"
              style={{
                background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                color: 'var(--color-primary)',
                border: '1px solid color-mix(in srgb, var(--color-primary) 36%, transparent)',
              }}
            >
              <UserCircle className="w-3.5 h-3.5" /> Карточка сотрудника
            </button>
            <button
              type="button"
              onClick={() => setUserId('all')}
              className="nx-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono"
              style={{
                background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                color: 'var(--color-text-secondary)',
                border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
              }}
            >
              <Users className="w-3.5 h-3.5" /> Все пользователи
            </button>
          </div>
        </div>
      )}

      {/* ── KPI Strip ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
        {[
          {
            key: 'total' as const,
            label: 'Всего действий',
            value: stats?.total ?? 0,
            color: 'var(--color-primary)',
            icon: Activity,
            active: moduleFilter === 'all' && typeFilter === 'all',
          },
          {
            key: 'logins' as const,
            label: 'Входы',
            value: stats?.logins ?? 0,
            color: '#10b981',
            icon: LogIn,
            active: typeFilter === 'user_login',
          },
          {
            key: 'logouts' as const,
            label: 'Выходы',
            value: stats?.logouts ?? 0,
            color: '#f59e0b',
            icon: LogOut,
            active: typeFilter === 'user_logout',
          },
          {
            key: 'uploads' as const,
            label: 'Загрузки файлов',
            value: stats?.uploads ?? 0,
            color: '#06b6d4',
            icon: Upload,
            active: moduleFilter === 'materials',
          },
          {
            key: 'registrations' as const,
            label: 'Регистрации',
            value: stats?.registrations ?? 0,
            color: '#8b5cf6',
            icon: ClipboardCheck,
            active: moduleFilter === 'registrations',
          },
          {
            key: 'posts' as const,
            label: 'Посты',
            value: stats?.posts ?? 0,
            color: '#ec4899',
            icon: FileText,
            active: moduleFilter === 'content',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.key}
              type="button"
              onClick={() => handleKpiClick(kpi.key)}
              className="glass rounded-xl p-3 text-left flex items-center gap-2.5 transition-all duration-200 nx-press"
              style={{
                borderColor: kpi.active
                  ? 'color-mix(in srgb, var(--color-primary) 45%, transparent)'
                  : undefined,
              }}
            >
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                style={{
                  background: `color-mix(in srgb, ${kpi.color} 14%, transparent)`,
                  border: `1px solid color-mix(in srgb, ${kpi.color} 30%, transparent)`,
                  color: kpi.color,
                }}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div
                  className="text-[10px] font-mono uppercase tracking-wider truncate"
                  style={{ color: 'var(--color-text-tertiary)' }}
                >
                  {kpi.label}
                </div>
                <div
                  className="text-lg font-mono font-bold leading-tight"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  {kpi.value.toLocaleString('ru-RU')}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* ── Main 2-column workspace: Users + Activity Feed ── */}
      <div className="grid grid-cols-1 xl:grid-cols-[320px_1fr] gap-4 items-start">
        {/* Left column: Per-user breakdown */}
        <aside className="glass rounded-2xl p-3.5 space-y-3 xl:sticky xl:top-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
                Пользователи ({data?.byUser.length || 0})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setMobileUsersOpen((v) => !v)}
              className="xl:hidden nx-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono"
              style={{
                background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                color: 'var(--color-text-secondary)',
              }}
            >
              {mobileUsersOpen ? 'Скрыть' : 'Показать'}
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${mobileUsersOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          <div className={`${mobileUsersOpen ? 'block' : 'hidden'} xl:block space-y-2.5`}>
            {/* Search & sort users */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--color-text-tertiary)' }}
                />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Найти сотрудника..."
                  className="w-full pl-8 pr-2.5 py-2 min-h-[38px] rounded-lg text-xs outline-none font-mono"
                  style={inputStyle}
                />
              </div>
              <select
                value={userSort}
                onChange={(e) => setUserSort(e.target.value as UserSortMode)}
                aria-label="Сортировка пользователей"
                className="px-2 py-2 min-h-[38px] rounded-lg text-[11px] font-mono outline-none cursor-pointer"
                style={{ ...inputStyle, colorScheme }}
              >
                <option value="activity" style={optionStyle}>По числу</option>
                <option value="online" style={optionStyle}>Онлайн</option>
                <option value="alpha" style={optionStyle}>А-Я</option>
              </select>
            </div>

            {/* All users row */}
            <button
              type="button"
              onClick={() => {
                setUserId('all');
                setMobileUsersOpen(false);
              }}
              className="w-full nx-press flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-left transition-all"
              style={{
                background:
                  userId === 'all'
                    ? 'color-mix(in srgb, var(--color-primary) 12%, transparent)'
                    : 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                border:
                  userId === 'all'
                    ? '1px solid color-mix(in srgb, var(--color-primary) 40%, transparent)'
                    : '1px solid color-mix(in srgb, var(--color-border) 35%, transparent)',
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{
                    background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)',
                    color: 'var(--color-primary)',
                  }}
                >
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate" style={{ color: 'var(--color-text-primary)' }}>
                    Все пользователи
                  </div>
                  <div className="text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                    Общий журнал команды
                  </div>
                </div>
              </div>
              <span
                className="px-2 py-0.5 rounded-md font-mono text-xs font-bold flex-shrink-0"
                style={{
                  background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)',
                  color: 'var(--color-primary)',
                }}
              >
                {totalTeamActions.toLocaleString('ru-RU')}
              </span>
            </button>

            {/* User list */}
            <div className="space-y-1.5 max-h-[560px] overflow-y-auto pr-1">
              {filteredUsers.length === 0 ? (
                <div className="text-center py-6 text-xs font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                  Сотрудники не найдены
                </div>
              ) : (
                filteredUsers.map((u) => {
                  const isSelected = userId === u.userId;
                  const roleLabel = ROLE_LABELS[u.role] || u.role || '';
                  const lastTime = u.lastActionAt || u.lastSeen;
                  return (
                    <div
                      key={u.userId}
                      className="w-full text-left p-2.5 min-h-[52px] rounded-xl transition-all"
                      style={{
                        background: isSelected
                          ? 'color-mix(in srgb, var(--color-primary) 12%, transparent)'
                          : 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                        border: isSelected
                          ? '1px solid color-mix(in srgb, var(--color-primary) 42%, transparent)'
                          : '1px solid color-mix(in srgb, var(--color-border) 30%, transparent)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        {/* Clicking user opens unified employee dossier */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDossier(u.userId);
                          }}
                          className="nx-press flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                          title={`Открыть карточку сотрудника: ${u.fullName}`}
                        >
                          <div className="relative flex-shrink-0">
                            <div
                              className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center text-xs font-mono font-bold"
                              style={{
                                background: isSelected
                                  ? 'color-mix(in srgb, var(--color-primary) 22%, transparent)'
                                  : 'color-mix(in srgb, var(--color-text-primary) 8%, transparent)',
                                color: isSelected ? 'var(--color-primary)' : 'var(--color-text-primary)',
                                border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
                              }}
                            >
                              {u.avatar ? (
                                <img src={u.avatar} alt="" className="w-full h-full object-cover" />
                              ) : (
                                getInitials(u.fullName)
                              )}
                            </div>
                            {u.online && (
                              <span
                                className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full"
                                style={{
                                  backgroundColor: '#10b981',
                                  boxShadow: '0 0 6px rgba(16,185,129,0.8)',
                                  border: '2px solid var(--color-bg)',
                                }}
                                title="Сейчас онлайн"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div
                              className="text-xs font-semibold truncate group-hover:underline flex items-center gap-1"
                              style={{ color: isSelected ? 'var(--color-primary)' : 'var(--color-text-primary)' }}
                            >
                              <span className="truncate">{u.fullName}</span>
                              <UserCircle className="w-3 h-3 opacity-45 group-hover:opacity-100 flex-shrink-0" />
                            </div>
                            <div
                              className="text-[10px] font-mono truncate"
                              style={{ color: 'var(--color-text-tertiary)' }}
                            >
                              {u.position || roleLabel || u.username}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 flex-shrink-0">
                          <span
                            className="px-2 py-0.5 rounded-md font-mono text-[11px] font-bold"
                            style={{
                              background:
                                u.totalCount > 0
                                  ? 'color-mix(in srgb, var(--color-primary) 14%, transparent)'
                                  : 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                              color: u.totalCount > 0 ? 'var(--color-primary)' : 'var(--color-text-tertiary)',
                            }}
                          >
                            {u.totalCount}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setUserId(isSelected ? 'all' : u.userId);
                              setMobileUsersOpen(false);
                            }}
                            title={isSelected ? 'Снять фильтр по пользователю' : `Фильтровать журнал: ${u.fullName}`}
                            aria-label={isSelected ? 'Снять фильтр по пользователю' : `Фильтровать журнал: ${u.fullName}`}
                            className="p-1.5 min-w-[30px] min-h-[30px] rounded-lg inline-flex items-center justify-center transition-colors"
                            style={{
                              background: isSelected
                                ? 'color-mix(in srgb, var(--color-primary) 20%, transparent)'
                                : 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
                              color: isSelected ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                              border: isSelected
                                ? '1px solid color-mix(in srgb, var(--color-primary) 38%, transparent)'
                                : '1px solid color-mix(in srgb, var(--color-border) 32%, transparent)',
                            }}
                          >
                            <Filter className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Mini breakdown per user */}
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono">
                        <span style={{ color: 'var(--color-text-tertiary)' }}>
                          {u.online ? (
                            <span style={{ color: '#10b981' }}>онлайн</span>
                          ) : lastTime ? (
                            formatShortDateTimeTz(lastTime, tz)
                          ) : (
                            'нет действий'
                          )}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {u.loginCount > 0 && (
                            <span style={{ color: '#10b981' }} title="Входов">↪{u.loginCount}</span>
                          )}
                          {u.uploadCount > 0 && (
                            <span style={{ color: '#06b6d4' }} title="Загрузок файлов">↑{u.uploadCount}</span>
                          )}
                          {u.regCount > 0 && (
                            <span style={{ color: '#8b5cf6' }} title="Действий в регистрациях">рег.{u.regCount}</span>
                          )}
                          {u.postCount > 0 && (
                            <span style={{ color: '#ec4899' }} title="Действий с постами">пост.{u.postCount}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        {/* Right column: Activity log */}
        <section className="glass rounded-2xl p-3.5 sm:p-4 space-y-3.5 min-w-0">
          {/* Filters bar */}
          <div className="space-y-2.5">
            {/* Row 1: Search + user select + action type */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_200px_210px] gap-2">
              <div className="relative">
                <Search
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--color-text-tertiary)' }}
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Поиск по действию, файлу, имени или IP..."
                  className="w-full pl-9 pr-8 py-2 min-h-[40px] rounded-xl text-xs outline-none"
                  style={inputStyle}
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    aria-label="Очистить поиск"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md opacity-60 hover:opacity-100"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Mobile-friendly & quick user dropdown */}
              <select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                aria-label="Фильтр по пользователю"
                className="w-full px-3 py-2 min-h-[40px] rounded-xl text-xs font-mono outline-none cursor-pointer"
                style={{ ...inputStyle, colorScheme }}
              >
                <option value="all" style={optionStyle}>Все пользователи</option>
                {(data?.byUser || []).map((u) => (
                  <option key={u.userId} value={u.userId} style={optionStyle}>
                    {u.fullName} ({u.totalCount})
                  </option>
                ))}
              </select>

              {/* Action type select */}
              <select
                value={typeFilter}
                onChange={(e) => {
                  const next = e.target.value;
                  setTypeFilter(next);
                  if (next !== 'all') setModuleFilter('all');
                }}
                aria-label="Тип действия"
                className="w-full px-3 py-2 min-h-[40px] rounded-xl text-xs font-mono outline-none cursor-pointer"
                style={{ ...inputStyle, colorScheme }}
              >
                <option value="all" style={optionStyle}>Все типы действий</option>
                {(data?.availableTypes || []).map((t) => (
                  <option key={t} value={t} style={optionStyle}>
                    {ACTION_META[t]?.label || t}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 2: Module chips (scrollable) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-0.5 px-0.5">
              {MODULE_CHIPS.map((chip) => {
                const active = moduleFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setModuleFilter(chip.id);
                      setTypeFilter('all');
                    }}
                    className="nx-press px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-mono whitespace-nowrap transition-all flex-shrink-0"
                    style={{
                      background: active
                        ? 'color-mix(in srgb, var(--color-primary) 15%, transparent)'
                        : 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
                      color: active ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                      border: active
                        ? '1px solid color-mix(in srgb, var(--color-primary) 38%, transparent)'
                        : '1px solid color-mix(in srgb, var(--color-border) 35%, transparent)',
                    }}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {/* Row 3: Date range presets & inputs */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'Всё время'],
                    ['today', 'Сегодня'],
                    ['yesterday', 'Вчера'],
                    ['7d', '7 дней'],
                    ['30d', '30 дней'],
                  ] as [DatePreset, string][]
                ).map(([key, label]) => {
                  const active = datePreset === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyDatePreset(key)}
                      className="nx-press px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-mono transition-all"
                      style={{
                        background: active
                          ? 'color-mix(in srgb, var(--color-primary) 14%, transparent)'
                          : 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
                        color: active ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                        border: active
                          ? '1px solid color-mix(in srgb, var(--color-primary) 36%, transparent)'
                          : '1px solid color-mix(in srgb, var(--color-border) 32%, transparent)',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}

                <div className="flex items-center gap-1.5 ml-1">
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setDatePreset(e.target.value || toDate ? 'custom' : 'all');
                    }}
                    aria-label="Дата от"
                    className="px-2 py-1.5 min-h-[34px] rounded-lg text-[11px] font-mono outline-none"
                    style={dateInputStyle}
                  />
                  <span className="text-[11px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>—</span>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setDatePreset(e.target.value || fromDate ? 'custom' : 'all');
                    }}
                    aria-label="Дата до"
                    className="px-2 py-1.5 min-h-[34px] rounded-lg text-[11px] font-mono outline-none"
                    style={dateInputStyle}
                  />
                </div>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="nx-press inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-mono transition-colors"
                  style={{
                    background: 'color-mix(in srgb, #ef4444 10%, transparent)',
                    color: '#ef4444',
                    border: '1px solid color-mix(in srgb, #ef4444 28%, transparent)',
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Сбросить фильтры
                </button>
              )}
            </div>
          </div>

          {/* Counter summary + live pending banner */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-[11px] font-mono"
            style={{
              borderColor: 'color-mix(in srgb, var(--color-border) 35%, transparent)',
              color: 'var(--color-text-tertiary)',
            }}
          >
            <span>
              Записей найдено: <strong style={{ color: 'var(--color-text-primary)' }}>{total.toLocaleString('ru-RU')}</strong>
              {items.length > 0 && total > items.length ? ` · показано ${items.length}` : ''}
            </span>
            <span className="inline-flex items-center gap-1">
              <Globe className="w-3 h-3" /> Время: Красноярск (UTC+7)
            </span>
          </div>

          {pendingLiveItems.length > 0 && (
            <button
              type="button"
              onClick={applyPendingLive}
              className="nx-press w-full py-2.5 px-4 rounded-xl text-xs font-mono font-bold inline-flex items-center justify-center gap-2 transition-all"
              style={{
                background: 'color-mix(in srgb, #10b981 14%, transparent)',
                color: '#10b981',
                border: '1px solid color-mix(in srgb, #10b981 36%, transparent)',
                boxShadow: '0 0 16px color-mix(in srgb, #10b981 12%, transparent)',
              }}
            >
              <ArrowUp className="w-4 h-4" />
              Показать новые действия (+{pendingLiveItems.length})
            </button>
          )}

          {/* Feed content */}
          {loading ? (
            <div className="space-y-2 py-2">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-14 rounded-xl animate-pulse"
                  style={{ background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)' }}
                />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              title={hasActiveFilters ? 'Ничего не найдено' : 'Журнал действий пуст'}
              description={
                hasActiveFilters
                  ? 'По выбранным фильтрам нет записей. Попробуйте изменить период, пользователя или поисковый запрос.'
                  : 'Действия пользователей (входы, выходы, файлы, регистрации, посты и другие операции) будут записываться сюда автоматически.'
              }
              icon={<ShieldCheck className="w-7 h-7" style={{ color: 'var(--color-primary)' }} />}
            />
          ) : (
            <div className="space-y-4">
              {groupedDays.map((group) => (
                <div key={group.dayKey} className="space-y-1.5">
                  {/* Day separator */}
                  <div className="flex items-center gap-2.5 pt-1">
                    <span
                      className="text-[11px] font-mono font-bold uppercase tracking-wider"
                      style={{ color: 'var(--color-primary)' }}
                    >
                      {group.heading}
                    </span>
                    <div
                      className="flex-1 h-px"
                      style={{ background: 'color-mix(in srgb, var(--color-border) 40%, transparent)' }}
                    />
                    <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                      {group.rows.length}
                    </span>
                  </div>

                  {/* Rows for this day */}
                  <div className="space-y-1.5">
                    {group.rows.map((item) => {
                      const meta = getActionMeta(item.type);
                      const Icon = meta.icon;
                      const dt = parseSqliteUtc(item.createdAt);
                      const roleLabel = item.role ? ROLE_LABELS[item.role] || item.role : '';
                      const isHighlighted = highlightedIds.has(item.id);

                      return (
                        <div
                          key={item.id}
                          className="rounded-xl px-3 py-2.5 flex items-start justify-between gap-3 transition-all duration-300"
                          style={{
                            background: isHighlighted
                              ? 'color-mix(in srgb, #10b981 10%, transparent)'
                              : 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                            border: isHighlighted
                              ? '1px solid color-mix(in srgb, #10b981 45%, transparent)'
                              : '1px solid color-mix(in srgb, var(--color-border) 28%, transparent)',
                          }}
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            {/* Action icon */}
                            <div
                              className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5"
                              style={{
                                background: `color-mix(in srgb, ${meta.color} 14%, transparent)`,
                                border: `1px solid color-mix(in srgb, ${meta.color} 28%, transparent)`,
                                color: meta.color,
                              }}
                            >
                              <Icon className="w-4 h-4" />
                            </div>

                            {/* Details */}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold"
                                  style={{
                                    background: `color-mix(in srgb, ${meta.color} 12%, transparent)`,
                                    color: meta.color,
                                    border: `1px solid color-mix(in srgb, ${meta.color} 25%, transparent)`,
                                  }}
                                >
                                  {meta.label}
                                </span>
                                <span
                                  className="text-sm font-medium break-words"
                                  style={{ color: 'var(--color-text-primary)' }}
                                >
                                  {item.description}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
                                {/* Clickable user pill -> opens employee dossier */}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openDossier(item.userId);
                                  }}
                                  className="inline-flex items-center gap-1.5 hover:underline transition-colors"
                                  style={{
                                    color: 'var(--color-text-secondary)',
                                  }}
                                  title={`Открыть карточку сотрудника: ${item.userName}`}
                                >
                                  <span
                                    className="w-4 h-4 rounded-full overflow-hidden inline-flex items-center justify-center text-[9px] font-bold flex-shrink-0"
                                    style={{
                                      background: 'color-mix(in srgb, var(--color-primary) 15%, transparent)',
                                      color: 'var(--color-primary)',
                                    }}
                                  >
                                    {item.avatar ? (
                                      <img src={item.avatar} alt="" className="w-full h-full object-cover" />
                                    ) : (
                                      getInitials(item.userName)
                                    )}
                                  </span>
                                  <span className="font-semibold">{item.userName}</span>
                                  {roleLabel ? (
                                    <span style={{ color: 'var(--color-text-tertiary)' }}>· {roleLabel}</span>
                                  ) : null}
                                </button>

                                <span style={{ color: 'var(--color-text-tertiary)' }}>
                                  {MODULE_LABELS[item.module] || item.module}
                                </span>

                                {item.ip && (
                                  <span
                                    className="inline-flex items-center gap-1"
                                    style={{ color: 'var(--color-text-tertiary)' }}
                                    title="IP-адрес"
                                  >
                                    <Globe className="w-3 h-3" /> {item.ip}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Timestamp right */}
                          <div className="text-right flex-shrink-0 font-mono">
                            <div className="text-xs font-bold" style={{ color: 'var(--color-text-primary)' }}>
                              {dt ? formatTimeSecTz(dt, tz) : '—'}
                            </div>
                            <div className="text-[10px] mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                              {formatShortDateTimeTz(item.createdAt, tz)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Load more / collapse */}
              {total > PAGE_SIZE && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  {items.length < total && (
                    <button
                      type="button"
                      onClick={() => fetchPage(items.length, true)}
                      disabled={loadingMore}
                      className="nx-press inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl text-xs font-mono font-semibold disabled:opacity-50"
                      style={{
                        background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                        color: 'var(--color-primary)',
                        border: '1px solid color-mix(in srgb, var(--color-primary) 32%, transparent)',
                      }}
                    >
                      <ChevronDown className={`w-4 h-4 ${loadingMore ? 'animate-bounce' : ''}`} />
                      {loadingMore
                        ? 'Загрузка...'
                        : `Показать ещё (${Math.min(PAGE_SIZE, total - items.length)} из ${total - items.length})`}
                    </button>
                  )}
                  {items.length > PAGE_SIZE && (
                    <button
                      type="button"
                      onClick={() => fetchPage(0, false)}
                      className="nx-press inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl text-xs font-mono"
                      style={{
                        background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                        color: 'var(--color-text-secondary)',
                        border: '1px solid color-mix(in srgb, var(--color-border) 40%, transparent)',
                      }}
                    >
                      Свернуть до {PAGE_SIZE}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Unified employee dossier modal */}
      <UserDossierModal
        userId={dossierUserId}
        onClose={() => setDossierUserId(null)}
        onDataChanged={() => fetchPage(0, false)}
      />
    </div>
  );
}
