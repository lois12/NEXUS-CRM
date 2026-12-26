import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  KeyRound, RefreshCw, Search, Users, Monitor, Smartphone, Tablet, Terminal,
  LogOut, ShieldAlert, Globe, Clock, Trash2, X, QrCode, AlertTriangle,
  CheckCircle2, HardDrive, Radio, Pause, ArrowUp, Filter, UserCircle,
} from 'lucide-react';
import { sessionsApi, UserSessionItem, SessionUserSummary, SessionsResponse } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { getSocket } from '../services/socket';
import { showToast, useNexusConfirm, ConfirmModal } from '../components/ui/NexusModal';
import EmptyState from '../components/ui/EmptyState';
import UserDossierModal from '../components/admin/UserDossierModal';

const DEFAULT_TZ = 'Asia/Krasnoyarsk';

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

function parseUtc(raw?: string | null): Date | null {
  if (!raw) return null;
  const iso = /[TzZ]/.test(raw) ? raw : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateTimeTz(raw: string | null | undefined, tz: string): string {
  const d = parseUtc(raw);
  if (!d) return '—';
  return d.toLocaleString('ru-RU', {
    timeZone: tz,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRelativeTz(raw: string | null | undefined, tz: string): string {
  const d = parseUtc(raw);
  if (!d) return '—';
  const diff = Date.now() - d.getTime();
  if (diff >= 0 && diff < 60_000) return 'только что';
  if (diff >= 0 && diff < 3_600_000) return `${Math.floor(diff / 60_000)} мин назад`;
  if (diff >= 0 && diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} ч назад`;
  return formatDateTimeTz(raw, tz);
}

function getInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0]?.[0] || '?').toUpperCase();
}

function deviceIcon(type: UserSessionItem['deviceType']) {
  if (type === 'mobile') return Smartphone;
  if (type === 'tablet') return Tablet;
  if (type === 'api') return Terminal;
  return Monitor;
}

type StatusTab = 'active' | 'revoked' | 'expired' | 'all';

export default function AdminSessions() {
  const { themeName } = useTheme();
  const { logout } = useAuth();
  const [searchParams] = useSearchParams();
  const colorScheme: React.CSSProperties['colorScheme'] = themeName === 'office-light' ? 'light' : 'dark';
  const { confirmState, showConfirm, closeConfirm } = useNexusConfirm();

  const initialUserParam = searchParams.get('userId') || 'all';

  const [data, setData] = useState<SessionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingUserId, setRevokingUserId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  // Live Socket.IO state
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [pendingLiveSessions, setPendingLiveSessions] = useState<UserSessionItem[]>([]);
  const [pendingRefreshCount, setPendingRefreshCount] = useState(0);
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(() => new Set());

  // Employee dossier modal
  const [dossierUserId, setDossierUserId] = useState<string | null>(null);

  // Filters
  const [statusTab, setStatusTab] = useState<StatusTab>('active');
  const [userId, setUserId] = useState<string>(initialUserParam);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [mobileUsersOpen, setMobileUsersOpen] = useState(false);

  const tz = data?.timezone || DEFAULT_TZ;
  const requestSeq = useRef(0);
  const silentDebounceRef = useRef<number | null>(null);
  const highlightTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      if (silentDebounceRef.current) window.clearTimeout(silentDebounceRef.current);
      for (const t of highlightTimersRef.current) window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 280);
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

  const fetchSessions = useCallback(async (silent = false) => {
    const seq = ++requestSeq.current;
    if (!silent) setLoading(true);
    try {
      const res = await sessionsApi.getAll({
        status: statusTab,
        userId: userId !== 'all' ? userId : undefined,
        search: search || undefined,
        limit: 200,
        offset: 0,
      });
      if (seq !== requestSeq.current) return;
      const payload = res.data;
      if (res.success && payload) {
        setData(payload);
        if (!silent) {
          setPendingLiveSessions([]);
          setPendingRefreshCount(0);
        }
      }
    } catch (err: any) {
      if (seq !== requestSeq.current) return;
      if (!silent) showToast(err?.response?.data?.error || 'Не удалось загрузить сессии', 'error');
    } finally {
      if (seq === requestSeq.current && !silent) setLoading(false);
    }
  }, [statusTab, userId, search]);

  useEffect(() => {
    fetchSessions(false);
  }, [fetchSessions]);

  // Helper: check whether a live session event matches current filters
  const sessionMatchesFilters = useCallback(
    (sess: UserSessionItem): boolean => {
      if (statusTab === 'revoked' || statusTab === 'expired') return false;
      if (userId !== 'all' && sess.userId !== userId) return false;
      if (search) {
        const q = search.toLowerCase();
        const hay = `${sess.userName} ${sess.username} ${sess.deviceLabel} ${sess.browser} ${sess.os} ${sess.ip}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    },
    [statusTab, userId, search],
  );

  // Live Socket.IO subscription (admin:sessions:changed + users:online)
  useEffect(() => {
    const socket = getSocket();
    setSocketConnected(socket.connected);
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);

    const scheduleSilentRefresh = () => {
      if (silentDebounceRef.current) window.clearTimeout(silentDebounceRef.current);
      silentDebounceRef.current = window.setTimeout(() => {
        fetchSessions(true);
      }, 450);
    };

    const onSessionChanged = (payload: { reason?: string; userId?: string; sessionId?: string | null; session?: UserSessionItem }) => {
      const reason = payload?.reason || '';

      if (reason === 'login' && payload.session) {
        const incoming = payload.session;
        const matches = sessionMatchesFilters(incoming);
        const atTop = typeof window === 'undefined' || window.scrollY < 140;

        if (liveEnabled && matches && atTop) {
          setData((prev) => {
            if (!prev) return prev;
            const exists = prev.sessions.some((x) => x.id === incoming.id);
            if (exists) return prev;
            return {
              ...prev,
              total: prev.total + 1,
              sessions: [incoming, ...prev.sessions],
              stats: {
                ...prev.stats,
                activeSessions: prev.stats.activeSessions + 1,
                onlineNow: incoming.isOnline ? prev.stats.onlineNow + 1 : prev.stats.onlineNow,
              },
            };
          });
          markHighlighted([incoming.id]);
          scheduleSilentRefresh();
        } else if (matches) {
          setPendingLiveSessions((prev) => (prev.some((x) => x.id === incoming.id) ? prev : [incoming, ...prev]));
        }
        return;
      }

      // Revocation / logout / cleanup
      if (!liveEnabled || (typeof window !== 'undefined' && window.scrollY >= 180)) {
        setPendingRefreshCount((n) => n + 1);
        return;
      }

      if (reason === 'revoked' && payload.sessionId && statusTab === 'active') {
        setData((prev) => {
          if (!prev) return prev;
          const target = prev.sessions.find((x) => x.id === payload.sessionId);
          if (!target) return prev;
          return {
            ...prev,
            total: Math.max(0, prev.total - 1),
            sessions: prev.sessions.filter((x) => x.id !== payload.sessionId),
            stats: {
              ...prev.stats,
              activeSessions: Math.max(0, prev.stats.activeSessions - 1),
              revokedToday: prev.stats.revokedToday + 1,
            },
          };
        });
      }
      scheduleSilentRefresh();
    };

    const onOnlineUsers = (ids: string[]) => {
      const onlineSet = new Set(Array.isArray(ids) ? ids : []);
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          byUser: prev.byUser.map((u) => ({ ...u, online: onlineSet.has(u.userId) })),
          sessions: prev.sessions.map((s) => ({
            ...s,
            isOnline: s.isActive && onlineSet.has(s.userId),
          })),
        };
      });
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('admin:sessions:changed', onSessionChanged);
    socket.on('users:online', onOnlineUsers);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('admin:sessions:changed', onSessionChanged);
      socket.off('users:online', onOnlineUsers);
    };
  }, [liveEnabled, sessionMatchesFilters, statusTab, fetchSessions, markHighlighted]);

  const applyPendingSessions = () => {
    if (!liveEnabled || pendingRefreshCount > 0) {
      setLiveEnabled(true);
      fetchSessions(false);
      return;
    }
    if (pendingLiveSessions.length > 0) {
      const ids = pendingLiveSessions.map((s) => s.id);
      setData((prev) => {
        if (!prev) return prev;
        const existing = new Set(prev.sessions.map((s) => s.id));
        const fresh = pendingLiveSessions.filter((s) => !existing.has(s.id));
        return {
          ...prev,
          total: prev.total + fresh.length,
          sessions: [...fresh, ...prev.sessions],
        };
      });
      setPendingLiveSessions([]);
      markHighlighted(ids);
      fetchSessions(true);
    }
  };

  // Revoke single session
  const handleRevokeSingle = (session: UserSessionItem) => {
    const isSelf = session.isCurrent;
    const msg = isSelf
      ? 'Это ваша текущая сессия — после завершения вы сразу выйдете из системы. Продолжить?'
      : `Завершить сессию «${session.deviceLabel}» пользователя ${session.userName}? Пользователь будет немедленно отключён.`;
    showConfirm(
      isSelf ? 'ЗАВЕРШИТЬ ТЕКУЩУЮ СЕССИЮ?' : 'ЗАВЕРШИТЬ СЕССИЮ?',
      msg,
      async () => {
        setRevokingId(session.id);
        try {
          await sessionsApi.revoke(session.id);
          if (isSelf) {
            showToast('Ваша текущая сессия завершена', 'success');
            logout({ skipServer: true });
            return;
          }
          showToast('Сессия принудительно завершена', 'success');
          fetchSessions(false);
        } catch (err: any) {
          showToast(err?.response?.data?.error || 'Не удалось завершить сессию', 'error');
        } finally {
          setRevokingId(null);
        }
      },
      'danger',
    );
  };

  // Revoke all sessions of a specific user
  const handleRevokeUser = (u: SessionUserSummary, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const isSelf = u.userId === data?.sessions.find((s) => s.isCurrent)?.userId;
    const keepCurrent = isSelf;
    const msg = isSelf
      ? `Завершить все остальные ваши сессии на других устройствах? Текущая сессия останется активной.`
      : `Принудительно завершить все активные сессии пользователя «${u.fullName}» (${u.activeCount})? Все его устройства будут немедленно отключены.`;
    showConfirm(
      'ЗАВЕРШИТЬ ВСЕ СЕССИИ ПОЛЬЗОВАТЕЛЯ?',
      msg,
      async () => {
        setRevokingUserId(u.userId);
        try {
          const res = await sessionsApi.revokeUser(u.userId, keepCurrent);
          showToast(res.message || 'Сессии пользователя завершены', 'success');
          fetchSessions(false);
        } catch (err: any) {
          showToast(err?.response?.data?.error || 'Ошибка завершения сессий', 'error');
        } finally {
          setRevokingUserId(null);
        }
      },
      'danger',
    );
  };

  // Revoke all other sessions across all users
  const handleRevokeAllOthers = () => {
    showConfirm(
      'ЗАВЕРШИТЬ ВСЕ ЧУЖИЕ СЕССИИ?',
      'Все активные сессии всех пользователей (кроме вашей текущей) будут немедленно завершены. Пользователям придётся войти заново.',
      async () => {
        setRevokingAll(true);
        try {
          const res = await sessionsApi.revokeAllOthers();
          showToast(res.message || 'Все чужие сессии завершены', 'success');
          fetchSessions(false);
        } catch (err: any) {
          showToast(err?.response?.data?.error || 'Ошибка массового завершения сессий', 'error');
        } finally {
          setRevokingAll(false);
        }
      },
      'danger',
    );
  };

  // Cleanup old revoked/expired records
  const handleCleanupHistory = () => {
    showConfirm(
      'ОЧИСТИТЬ ИСТОРИЮ СЕССИЙ?',
      'Удалить из журнала завершённые и истёкшие записи старше 7 дней? Активные сессии затронуты не будут.',
      async () => {
        setCleaning(true);
        try {
          const res = await sessionsApi.cleanup(7);
          const cnt = res.data?.deletedCount || 0;
          showToast(cnt > 0 ? `Удалено старых записей: ${cnt}` : 'Старых записей для очистки нет', 'success');
          fetchSessions(false);
        } catch (err: any) {
          showToast(err?.response?.data?.error || 'Ошибка очистки истории', 'error');
        } finally {
          setCleaning(false);
        }
      },
      'danger',
    );
  };

  const filteredUsers = useMemo(() => {
    const list = [...(data?.byUser || [])];
    const q = userSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.position || '').toLowerCase().includes(q) ||
        (ROLE_LABELS[u.role] || u.role || '').toLowerCase().includes(q),
    );
  }, [data?.byUser, userSearch]);

  const selectedUserObj = useMemo(() => {
    if (userId === 'all') return null;
    return (data?.byUser || []).find((u) => u.userId === userId) || null;
  }, [data?.byUser, userId]);

  const stats = data?.stats;
  const sessions = data?.sessions || [];

  const inputStyle: React.CSSProperties = {
    background: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
    border: '1px solid color-mix(in srgb, var(--color-border) 50%, transparent)',
    color: 'var(--color-text-primary)',
  };

  const optionStyle: React.CSSProperties = {
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text-primary)',
  };

  return (
    <div className="space-y-4 pb-8">
      <ConfirmModal
        isOpen={confirmState.isOpen}
        onConfirm={() => {
          confirmState.onConfirm();
          closeConfirm();
        }}
        onCancel={closeConfirm}
        title={confirmState.title}
        message={confirmState.message}
        type={confirmState.type}
      />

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
                <KeyRound className="w-5 h-5" />
              </span>
              АКТИВНЫЕ СЕССИИ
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
            Управление устройствами и входами пользователей: просмотр активных сессий и принудительное завершение любого аккаунта
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => fetchSessions(false)}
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
            onClick={handleRevokeAllOthers}
            disabled={revokingAll || !stats || stats.activeSessions <= 1}
            className="nx-press inline-flex items-center justify-center gap-2 px-3.5 py-2.5 min-h-[40px] rounded-xl text-xs font-mono font-bold transition-colors disabled:opacity-45"
            style={{
              background: 'color-mix(in srgb, #ef4444 12%, transparent)',
              color: '#ef4444',
              border: '1px solid color-mix(in srgb, #ef4444 32%, transparent)',
            }}
            title="Завершить все активные сессии всех пользователей, кроме вашей"
          >
            <ShieldAlert className="w-4 h-4" />
            Завершить все чужие
          </button>
        </div>
      </div>

      {/* ── Active user filter banner ── */}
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
              Сессии пользователя: <span className="font-semibold">{selectedUserObj.fullName}</span>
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
              <Users className="w-3.5 h-3.5" /> Все аккаунты
            </button>
          </div>
        </div>
      )}

      {/* ── KPI Strip ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => setStatusTab('active')}
          className="glass rounded-xl p-3.5 text-left flex items-center gap-3 nx-press"
          style={{
            borderColor: statusTab === 'active' ? 'color-mix(in srgb, var(--color-primary) 45%, transparent)' : undefined,
          }}
        >
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{
              background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)',
              border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)',
              color: 'var(--color-primary)',
            }}
          >
            <KeyRound className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-wider truncate" style={{ color: 'var(--color-text-tertiary)' }}>
              Активных сессий
            </div>
            <div className="text-xl font-mono font-bold leading-tight" style={{ color: 'var(--color-text-primary)' }}>
              {(stats?.activeSessions ?? 0).toLocaleString('ru-RU')}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusTab('active')}
          className="glass rounded-xl p-3.5 text-left flex items-center gap-3 nx-press"
        >
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{
              background: 'color-mix(in srgb, #10b981 14%, transparent)',
              border: '1px solid color-mix(in srgb, #10b981 30%, transparent)',
              color: '#10b981',
            }}
          >
            <Globe className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-wider truncate" style={{ color: 'var(--color-text-tertiary)' }}>
              Сейчас в сети
            </div>
            <div className="text-xl font-mono font-bold leading-tight" style={{ color: '#10b981' }}>
              {(stats?.onlineNow ?? 0).toLocaleString('ru-RU')}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setUserId('all')}
          className="glass rounded-xl p-3.5 text-left flex items-center gap-3 nx-press"
        >
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{
              background: 'color-mix(in srgb, #06b6d4 14%, transparent)',
              border: '1px solid color-mix(in srgb, #06b6d4 30%, transparent)',
              color: '#06b6d4',
            }}
          >
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-wider truncate" style={{ color: 'var(--color-text-tertiary)' }}>
              Аккаунтов с сессиями
            </div>
            <div className="text-xl font-mono font-bold leading-tight" style={{ color: 'var(--color-text-primary)' }}>
              {(stats?.uniqueUsers ?? 0).toLocaleString('ru-RU')}
              <span className="text-xs font-normal ml-1" style={{ color: 'var(--color-text-tertiary)' }}>
                / {stats?.totalUsers ?? 0}
              </span>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusTab('revoked')}
          className="glass rounded-xl p-3.5 text-left flex items-center gap-3 nx-press"
          style={{
            borderColor: statusTab === 'revoked' ? 'color-mix(in srgb, #f59e0b 45%, transparent)' : undefined,
          }}
        >
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{
              background: 'color-mix(in srgb, #f59e0b 14%, transparent)',
              border: '1px solid color-mix(in srgb, #f59e0b 30%, transparent)',
              color: '#f59e0b',
            }}
          >
            <LogOut className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-wider truncate" style={{ color: 'var(--color-text-tertiary)' }}>
              Завершено сегодня
            </div>
            <div className="text-xl font-mono font-bold leading-tight" style={{ color: 'var(--color-text-primary)' }}>
              {(stats?.revokedToday ?? 0).toLocaleString('ru-RU')}
            </div>
          </div>
        </button>
      </div>

      {/* ── Main 2-column layout ── */}
      <div className="grid grid-cols-1 xl:grid-cols-[310px_1fr] gap-4 items-start">
        {/* Left column: Accounts list */}
        <aside className="glass rounded-2xl p-3.5 space-y-3 xl:sticky xl:top-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
                Аккаунты ({data?.byUser.length || 0})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setMobileUsersOpen((v) => !v)}
              className="xl:hidden nx-press px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-mono"
              style={{
                background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                color: 'var(--color-text-secondary)',
              }}
            >
              {mobileUsersOpen ? 'Скрыть' : 'Показать'}
            </button>
          </div>

          <div className={`${mobileUsersOpen ? 'block' : 'hidden'} xl:block space-y-2.5`}>
            <div className="relative">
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

            {/* All accounts */}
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
                    Все аккаунты
                  </div>
                  <div className="text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                    Все устройства системы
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
                {stats?.activeSessions ?? 0}
              </span>
            </button>

            {/* Users list */}
            <div className="space-y-1.5 max-h-[560px] overflow-y-auto pr-1">
              {filteredUsers.length === 0 ? (
                <div className="text-center py-6 text-xs font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                  Сотрудники не найдены
                </div>
              ) : (
                filteredUsers.map((u) => {
                  const isSelected = userId === u.userId;
                  const roleLabel = ROLE_LABELS[u.role] || u.role || '';
                  const hasActive = u.activeCount > 0;
                  return (
                    <div
                      key={u.userId}
                      className="w-full text-left p-2.5 rounded-xl transition-all"
                      style={{
                        background: isSelected
                          ? 'color-mix(in srgb, var(--color-primary) 12%, transparent)'
                          : 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                        border: isSelected
                          ? '1px solid color-mix(in srgb, var(--color-primary) 42%, transparent)'
                          : '1px solid color-mix(in srgb, var(--color-border) 30%, transparent)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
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
                                title="Сейчас в сети"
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
                            <div className="text-[10px] font-mono truncate" style={{ color: 'var(--color-text-tertiary)' }}>
                              {u.position || roleLabel || u.username}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 flex-shrink-0">
                          <span
                            className="px-2 py-0.5 rounded-md font-mono text-[11px] font-bold"
                            style={{
                              background: hasActive
                                ? 'color-mix(in srgb, var(--color-primary) 14%, transparent)'
                                : 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                              color: hasActive ? 'var(--color-primary)' : 'var(--color-text-tertiary)',
                            }}
                            title="Активных сессий"
                          >
                            {u.activeCount}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setUserId(isSelected ? 'all' : u.userId);
                              setMobileUsersOpen(false);
                            }}
                            title={isSelected ? 'Снять фильтр по аккаунту' : `Фильтровать сессии: ${u.fullName}`}
                            aria-label={isSelected ? 'Снять фильтр по аккаунту' : `Фильтровать сессии: ${u.fullName}`}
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
                          {hasActive && (
                            <button
                              type="button"
                              onClick={(e) => handleRevokeUser(u, e)}
                              disabled={revokingUserId === u.userId}
                              title={`Завершить все сессии: ${u.fullName}`}
                              aria-label={`Завершить все сессии: ${u.fullName}`}
                              className="p-1.5 min-w-[30px] min-h-[30px] rounded-lg inline-flex items-center justify-center transition-colors disabled:opacity-40"
                              style={{
                                background: 'color-mix(in srgb, #ef4444 10%, transparent)',
                                color: '#ef4444',
                                border: '1px solid color-mix(in srgb, #ef4444 25%, transparent)',
                              }}
                            >
                              <LogOut className={`w-3.5 h-3.5 ${revokingUserId === u.userId ? 'animate-pulse' : ''}`} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                        <span>
                          {u.online ? (
                            <span style={{ color: '#10b981' }}>онлайн</span>
                          ) : u.lastActiveAt ? (
                            formatRelativeTz(u.lastActiveAt, tz)
                          ) : (
                            'не заходил'
                          )}
                        </span>
                        <span>{roleLabel}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        {/* Right column: Sessions cards */}
        <section className="glass rounded-2xl p-3.5 sm:p-4 space-y-3.5 min-w-0">
          {/* Status tabs + search */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['active', 'Активные'],
                    ['revoked', 'Завершённые'],
                    ['expired', 'Истёкшие'],
                    ['all', 'Все'],
                  ] as [StatusTab, string][]
                ).map(([tab, label]) => {
                  const active = statusTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setStatusTab(tab)}
                      className="nx-press px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-mono transition-all"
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
                      {label}
                    </button>
                  );
                })}
              </div>

              {(statusTab === 'revoked' || statusTab === 'expired' || statusTab === 'all') && (
                <button
                  type="button"
                  onClick={handleCleanupHistory}
                  disabled={cleaning}
                  className="nx-press inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg text-[11px] font-mono disabled:opacity-50"
                  style={{
                    background: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
                    color: 'var(--color-text-secondary)',
                    border: '1px solid color-mix(in srgb, var(--color-border) 40%, transparent)',
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Очистить старше 7 дней
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_210px] gap-2">
              <div className="relative">
                <Search
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--color-text-tertiary)' }}
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Поиск по имени, устройству, браузеру, ОС или IP..."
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

              <select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                aria-label="Фильтр по аккаунту"
                className="w-full px-3 py-2 min-h-[40px] rounded-xl text-xs font-mono outline-none cursor-pointer"
                style={{ ...inputStyle, colorScheme }}
              >
                <option value="all" style={optionStyle}>Все аккаунты</option>
                {(data?.byUser || []).map((u) => (
                  <option key={u.userId} value={u.userId} style={optionStyle}>
                    {u.fullName} ({u.activeCount})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Counter */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-[11px] font-mono"
            style={{
              borderColor: 'color-mix(in srgb, var(--color-border) 35%, transparent)',
              color: 'var(--color-text-tertiary)',
            }}
          >
            <span>
              Сессий найдено: <strong style={{ color: 'var(--color-text-primary)' }}>{data?.total ?? 0}</strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <HardDrive className="w-3 h-3" /> Время: Красноярск (UTC+7)
            </span>
          </div>

          {(pendingLiveSessions.length > 0 || pendingRefreshCount > 0) && (
            <button
              type="button"
              onClick={applyPendingSessions}
              className="nx-press w-full py-2.5 px-4 rounded-xl text-xs font-mono font-bold inline-flex items-center justify-center gap-2 transition-all"
              style={{
                background: 'color-mix(in srgb, #10b981 14%, transparent)',
                color: '#10b981',
                border: '1px solid color-mix(in srgb, #10b981 36%, transparent)',
                boxShadow: '0 0 16px color-mix(in srgb, #10b981 12%, transparent)',
              }}
            >
              <ArrowUp className="w-4 h-4" />
              {pendingLiveSessions.length > 0
                ? `Новые сессии (+${pendingLiveSessions.length}) · Показать`
                : `Список сессий обновился (+${pendingRefreshCount}) · Обновить`}
            </button>
          )}

          {/* List */}
          {loading ? (
            <div className="space-y-2.5 py-1">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-24 rounded-xl animate-pulse"
                  style={{ background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)' }}
                />
              ))}
            </div>
          ) : sessions.length === 0 ? (
            <EmptyState
              title={
                statusTab === 'active'
                  ? 'Активных сессий не найдено'
                  : 'Записей по выбранным фильтрам нет'
              }
              description={
                statusTab === 'active'
                  ? 'Как только пользователи войдут в CRM, их устройства и сессии появятся здесь.'
                  : 'Попробуйте изменить фильтр или сбросить поисковый запрос.'
              }
              icon={<KeyRound className="w-7 h-7" style={{ color: 'var(--color-primary)' }} />}
            />
          ) : (
            <div className="space-y-2.5">
              {sessions.map((s) => {
                const DevIcon = deviceIcon(s.deviceType);
                const roleLabel = s.role ? ROLE_LABELS[s.role] || s.role : '';
                const methodLabel =
                  s.loginMethod === 'qr'
                    ? 'QR-вход'
                    : s.loginMethod === 'legacy'
                      ? 'Ранее выданный токен'
                      : 'Пароль';

                const iconColor = !s.isActive
                  ? 'var(--color-text-tertiary)'
                  : s.isCurrent
                    ? 'var(--color-primary)'
                    : s.deviceType === 'mobile' || s.deviceType === 'tablet'
                      ? '#06b6d4'
                      : '#10b981';

                const isHighlighted = highlightedIds.has(s.id);

                return (
                  <div
                    key={s.id}
                    className="rounded-xl p-3.5 transition-all duration-300"
                    style={{
                      background: isHighlighted
                        ? 'color-mix(in srgb, #10b981 10%, transparent)'
                        : s.isCurrent
                          ? 'color-mix(in srgb, var(--color-primary) 6%, transparent)'
                          : 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                      border: isHighlighted
                        ? '1px solid color-mix(in srgb, #10b981 48%, transparent)'
                        : s.isCurrent
                          ? '1px solid color-mix(in srgb, var(--color-primary) 38%, transparent)'
                          : '1px solid color-mix(in srgb, var(--color-border) 30%, transparent)',
                      opacity: s.isActive ? 1 : 0.78,
                    }}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      {/* Left: Device + User */}
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div
                          className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5"
                          style={{
                            background: `color-mix(in srgb, ${iconColor} 13%, transparent)`,
                            border: `1px solid color-mix(in srgb, ${iconColor} 28%, transparent)`,
                            color: iconColor,
                          }}
                        >
                          <DevIcon className="w-5 h-5" />
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold break-words" style={{ color: 'var(--color-text-primary)' }}>
                              {s.deviceLabel}
                            </span>

                            {s.isCurrent && (
                              <span
                                className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold"
                                style={{
                                  background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                                  color: 'var(--color-primary)',
                                  border: '1px solid color-mix(in srgb, var(--color-primary) 35%, transparent)',
                                }}
                              >
                                Текущая сессия
                              </span>
                            )}

                            {s.isActive && s.isOnline && !s.isCurrent && (
                              <span
                                className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold inline-flex items-center gap-1"
                                style={{
                                  background: 'color-mix(in srgb, #10b981 14%, transparent)',
                                  color: '#10b981',
                                  border: '1px solid color-mix(in srgb, #10b981 28%, transparent)',
                                }}
                              >
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: '#10b981' }} />
                                В сети
                              </span>
                            )}

                            <span
                              className="px-2 py-0.5 rounded-md text-[10px] font-mono inline-flex items-center gap-1"
                              style={{
                                background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                                color: 'var(--color-text-secondary)',
                                border: '1px solid color-mix(in srgb, var(--color-border) 35%, transparent)',
                              }}
                            >
                              {s.loginMethod === 'qr' && <QrCode className="w-3 h-3" />}
                              {methodLabel}
                            </span>

                            <span
                              className="px-2 py-0.5 rounded-md text-[10px] font-mono"
                              style={{
                                background: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
                                color: 'var(--color-text-tertiary)',
                              }}
                            >
                              {s.rememberMe ? 'Запомнено' : 'До закрытия вкладки'}
                            </span>
                          </div>

                          {/* User + IP + times */}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDossier(s.userId);
                              }}
                              className="inline-flex items-center gap-1.5 hover:underline"
                              style={{ color: 'var(--color-text-primary)' }}
                              title={`Открыть карточку сотрудника: ${s.userName}`}
                            >
                              <span
                                className="w-5 h-5 rounded-full overflow-hidden inline-flex items-center justify-center text-[10px] font-bold flex-shrink-0"
                                style={{
                                  background: 'color-mix(in srgb, var(--color-primary) 15%, transparent)',
                                  color: 'var(--color-primary)',
                                }}
                              >
                                {s.avatar ? (
                                  <img src={s.avatar} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  getInitials(s.userName)
                                )}
                              </span>
                              <span className="font-semibold">{s.userName}</span>
                              {roleLabel && (
                                <span style={{ color: 'var(--color-text-tertiary)' }}>· {roleLabel}</span>
                              )}
                            </button>

                            {s.ip && (
                              <span
                                className="inline-flex items-center gap-1"
                                style={{ color: 'var(--color-text-secondary)' }}
                                title="IP-адрес"
                              >
                                <Globe className="w-3.5 h-3.5" /> {s.ip}
                              </span>
                            )}
                          </div>

                          {/* Timestamps & revocation info */}
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                            <span>Вход: {formatDateTimeTz(s.createdAt, tz)}</span>
                            {s.isActive ? (
                              <span>Активность: {formatRelativeTz(s.lastActiveAt, tz)}</span>
                            ) : s.revokedAt ? (
                              <span style={{ color: '#f59e0b' }}>
                                Завершена: {formatDateTimeTz(s.revokedAt, tz)}
                                {s.revokeReasonLabel ? ` · ${s.revokeReasonLabel}` : ''}
                                {s.revokedByName ? ` (${s.revokedByName})` : ''}
                              </span>
                            ) : s.isExpired ? (
                              <span style={{ color: 'var(--color-text-tertiary)' }}>
                                Истекла: {formatDateTimeTz(s.expiresAt, tz)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {/* Right: Action button */}
                      <div className="flex sm:flex-col items-end justify-end gap-2 flex-shrink-0">
                        {s.isActive ? (
                          <button
                            type="button"
                            onClick={() => handleRevokeSingle(s)}
                            disabled={revokingId === s.id}
                            className="nx-press inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-mono font-semibold transition-colors disabled:opacity-50"
                            style={{
                              background: 'color-mix(in srgb, #ef4444 12%, transparent)',
                              color: '#ef4444',
                              border: '1px solid color-mix(in srgb, #ef4444 30%, transparent)',
                            }}
                          >
                            <LogOut className={`w-3.5 h-3.5 ${revokingId === s.id ? 'animate-pulse' : ''}`} />
                            {revokingId === s.id ? 'Завершение...' : 'Завершить'}
                          </button>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-mono"
                            style={{
                              background: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
                              color: 'var(--color-text-tertiary)',
                            }}
                          >
                            {s.revokedAt ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" /> Завершена
                              </>
                            ) : (
                              <>
                                <AlertTriangle className="w-3.5 h-3.5" /> Истекла
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Unified employee dossier modal */}
      <UserDossierModal
        userId={dossierUserId}
        onClose={() => setDossierUserId(null)}
        onDataChanged={() => fetchSessions(true)}
      />
    </div>
  );
}
