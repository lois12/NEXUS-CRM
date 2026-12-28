import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, KeyRound, Clock, Radio, Pause } from 'lucide-react';
import { sessionsApi } from '../services/api';
import { useTheme } from '../context/ThemeContext';
import { getSocket } from '../services/socket';
import ActivityLogPanel from '../components/admin/ActivityLogPanel';
import SessionsPanel from '../components/admin/SessionsPanel';
import UserDossierModal from '../components/admin/UserDossierModal';
import { CRUMB_RESET_EVENT, emitCrumbDetail } from '../utils/breadcrumbs';

const DEFAULT_TZ = 'Asia/Krasnoyarsk';

export type AdminActivityTab = 'activity' | 'sessions';

function parseInitialTab(raw: string | null): AdminActivityTab {
  return raw === 'sessions' ? 'sessions' : 'activity';
}

export default function AdminActivity() {
  const { themeName } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const colorScheme: React.CSSProperties['colorScheme'] = themeName === 'office-light' ? 'light' : 'dark';

  const [activeTab, setActiveTab] = useState<AdminActivityTab>(() => parseInitialTab(searchParams.get('tab')));
  const [selectedUserId, setSelectedUserId] = useState<string>(() => searchParams.get('userId') || 'all');
  const [dossierUserId, setDossierUserId] = useState<string | null>(null);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);

  // Live counters for the tab switcher badges
  const [totalActionsCount, setTotalActionsCount] = useState<number | null>(null);
  const [activeSessionsCount, setActiveSessionsCount] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Keep URL synced without reloading or polluting history
  const syncUrl = useCallback(
    (nextTab: AdminActivityTab, nextUserId: string) => {
      const params = new URLSearchParams();
      if (nextTab === 'sessions') params.set('tab', 'sessions');
      if (nextUserId && nextUserId !== 'all') params.set('userId', nextUserId);
      setSearchParams(params, { replace: true });
    },
    [setSearchParams],
  );

  const handleSwitchTab = useCallback(
    (nextTab: AdminActivityTab) => {
      setActiveTab(nextTab);
      syncUrl(nextTab, selectedUserId);
    },
    [selectedUserId, syncUrl],
  );

  const handleSelectUser = useCallback(
    (nextUserId: string) => {
      setSelectedUserId(nextUserId);
      syncUrl(activeTab, nextUserId);
    },
    [activeTab, syncUrl],
  );

  const handleOpenDossier = useCallback((id?: string | null) => {
    if (!id) return;
    setDossierUserId(id);
  }, []);

  useEffect(() => {
    const onReset = () => {
      setActiveTab('activity');
      setSelectedUserId('all');
      setDossierUserId(null);
      syncUrl('activity', 'all');
    };
    window.addEventListener(CRUMB_RESET_EVENT, onReset);
    return () => window.removeEventListener(CRUMB_RESET_EVENT, onReset);
  }, [syncUrl]);

  useEffect(() => {
    emitCrumbDetail('/admin/activity', activeTab === 'sessions' ? 'Сессии пользователей' : null);
    return () => emitCrumbDetail('/admin/activity', null);
  }, [activeTab]);

  // Fetch initial active sessions count for the tab badge & listen to socket status
  useEffect(() => {
    sessionsApi
      .getAll({ status: 'active', limit: 1, offset: 0 })
      .then((res) => {
        if (res.success && res.data?.stats) {
          setActiveSessionsCount(res.data.stats.activeSessions);
        }
      })
      .catch(() => {});

    const socket = getSocket();
    setSocketConnected(socket.connected);
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    const onSessionChanged = () => {
      sessionsApi
        .getAll({ status: 'active', limit: 1, offset: 0 })
        .then((res) => {
          if (res.success && res.data?.stats) {
            setActiveSessionsCount(res.data.stats.activeSessions);
          }
        })
        .catch(() => {});
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('admin:sessions:changed', onSessionChanged);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('admin:sessions:changed', onSessionChanged);
    };
  }, []);

  const handleActivityStats = useCallback((info: { total: number }) => {
    setTotalActionsCount(info.total);
  }, []);

  const handleSessionsStats = useCallback((info: { activeSessions: number }) => {
    setActiveSessionsCount(info.activeSessions);
  }, []);

  return (
    <div className="space-y-4 pb-8" style={{ colorScheme }}>
      {/* ── Unified Header ── */}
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
              АКТИВНОСТЬ И СЕССИИ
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
              <Clock className="w-3 h-3" /> {DEFAULT_TZ}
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
            Единый центр контроля команды: полный журнал действий по сотрудникам и управление активными сессиями
          </p>
        </div>

        {/* ── Main tab switcher ── */}
        <div
          className="inline-flex items-center p-1 rounded-xl gap-1 flex-shrink-0 self-start sm:self-auto"
          style={{
            background: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
            border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
          }}
          role="tablist"
          aria-label="Разделы активности и сессий"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'activity'}
            onClick={() => handleSwitchTab('activity')}
            className="nx-press inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-mono font-bold transition-all"
            style={{
              background:
                activeTab === 'activity'
                  ? 'color-mix(in srgb, var(--color-primary) 16%, transparent)'
                  : 'transparent',
              color: activeTab === 'activity' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
              border:
                activeTab === 'activity'
                  ? '1px solid color-mix(in srgb, var(--color-primary) 38%, transparent)'
                  : '1px solid transparent',
            }}
          >
            <Activity className="w-4 h-4" />
            <span>Журнал действий</span>
            {totalActionsCount !== null && (
              <span
                className="px-1.5 py-0.5 rounded text-[10px] font-mono"
                style={{
                  background:
                    activeTab === 'activity'
                      ? 'color-mix(in srgb, var(--color-primary) 18%, transparent)'
                      : 'color-mix(in srgb, var(--color-text-primary) 8%, transparent)',
                  color: activeTab === 'activity' ? 'var(--color-primary)' : 'var(--color-text-tertiary)',
                }}
              >
                {totalActionsCount.toLocaleString('ru-RU')}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sessions'}
            onClick={() => handleSwitchTab('sessions')}
            className="nx-press inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-mono font-bold transition-all"
            style={{
              background:
                activeTab === 'sessions'
                  ? 'color-mix(in srgb, var(--color-primary) 16%, transparent)'
                  : 'transparent',
              color: activeTab === 'sessions' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
              border:
                activeTab === 'sessions'
                  ? '1px solid color-mix(in srgb, var(--color-primary) 38%, transparent)'
                  : '1px solid transparent',
            }}
          >
            <KeyRound className="w-4 h-4" />
            <span>Активные сессии</span>
            {activeSessionsCount !== null && (
              <span
                className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold"
                style={{
                  background:
                    activeSessionsCount > 0
                      ? 'color-mix(in srgb, #10b981 16%, transparent)'
                      : 'color-mix(in srgb, var(--color-text-primary) 8%, transparent)',
                  color:
                    activeSessionsCount > 0
                      ? '#10b981'
                      : 'var(--color-text-tertiary)',
                }}
              >
                {activeSessionsCount.toLocaleString('ru-RU')}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ── Active Panel ── */}
      {activeTab === 'activity' ? (
        <ActivityLogPanel
          selectedUserId={selectedUserId}
          onSelectUser={handleSelectUser}
          onOpenDossier={handleOpenDossier}
          onSwitchTab={handleSwitchTab}
          liveEnabled={liveEnabled}
          onEnableLive={() => setLiveEnabled(true)}
          onStatsChange={handleActivityStats}
          refreshKey={refreshKey}
        />
      ) : (
        <SessionsPanel
          selectedUserId={selectedUserId}
          onSelectUser={handleSelectUser}
          onOpenDossier={handleOpenDossier}
          onSwitchTab={handleSwitchTab}
          liveEnabled={liveEnabled}
          onEnableLive={() => setLiveEnabled(true)}
          onStatsChange={handleSessionsStats}
          refreshKey={refreshKey}
        />
      )}

      {/* Unified employee dossier modal */}
      <UserDossierModal
        userId={dossierUserId}
        onClose={() => setDossierUserId(null)}
        onDataChanged={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
}
