import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Server, Cpu, HardDrive, Database, Clock, Activity,
  RefreshCw, MemoryStick, Globe, Zap, Wrench, AlertTriangle,
  CheckSquare, Square, Save, Download, Archive,
  Signal, Sparkles, Shield, ScrollText,
} from 'lucide-react';
import { dashboardApi, systemUpdatesApi } from '../services/api';
import { MAINT_PAGES } from '../config/maintPages';
import { showToast } from '../components/ui/NexusModal';
import { formatLastSeenKR } from '../utils/timezone';
import { FeedbackInbox, RoleMatrixEditor } from '../components/admin/RoleFeedbackPanels';
import AdminEffectsPanel from '../components/admin/AdminEffectsPanel';
import AdminSystemUpdatesPanel from '../components/admin/AdminSystemUpdatesPanel';
import { getEffectMeta, getActiveEffects, readCachedSiteEffects } from '../config/siteEffects';

type AdminTab = 'monitoring' | 'updates' | 'effects' | 'maintenance';

function readInitialAdminTab(): AdminTab {
  try {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t === 'effects' || t === 'maintenance' || t === 'updates' || t === 'monitoring') return t;
  } catch { /* ignore */ }
  return 'monitoring';
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function StatCard({ icon: Icon, label, value, color }: { icon: any; label: string; value: string; color: string }) {
  return (
    <div className="glass rounded-xl p-4 flex items-center gap-3">
      <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${color}15`, border: `1px solid ${color}30` }}>
        <Icon className="w-5 h-5" style={{ color }} />
      </div>
      <div>
        <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: '#6b7280' }}>{label}</div>
        <div className="text-sm font-mono font-bold" style={{ color }}>{value}</div>
      </div>
    </div>
  );
}

function ProgressBar({ value, max, color, label }: { value: number; max: number; color: string; label: string }) {
  const pct = Math.min((value / max) * 100, 100);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[10px] font-mono">
        <span style={{ color: '#6b7280' }}>{label}</span>
        <span style={{ color }}>{pct.toFixed(1)}%</span>
      </div>
      <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 1, ease: 'easeOut' }}
          className="h-full rounded-full"
          style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}40` }}
        />
      </div>
    </div>
  );
}

/** Project quality grade card (audited 26.12.2026, with live health metrics) */
function ProjectGradeCard({ health }: { health?: any }) {
  const AUDIT_DATE = '26.12.2026';
  const PREV_TOTAL = 78;

  const dims = [
    { label: 'Функциональность', score: 93, delta: 3, note: '50 страниц, 25 эффектов, локальный U2Net-P, журнал действий и сессии' },
    { label: 'UI / UX', score: 84, delta: 14, note: 'Плавные переходы, SWR-кеш, префетч, 6 тем (5 cyber + office-light)' },
    { label: 'Архитектура', score: 83, delta: 3, note: 'Модульные панели, раздельные трекеры сессий/активности и Socket.IO' },
    { label: 'Тесты', score: 76, delta: 21, note: '177 серверных тестов (19 файлов, vitest); клиентские тесты в планах' },
    { label: 'Безопасность', score: 89, delta: 11, note: 'Мгновенный отзыв сессий HTTP+WS, аудит с IP, строгий RBAC, rate limit' },
    { label: 'Надёжность данных', score: 94, delta: 2, note: '38 аддитивных миграций, WAL, авто-бэкапы 09:00, откат деплоя' },
    { label: 'Dev-процесс', score: 90, delta: 5, note: 'Автодеплой с бэкапом и smoke-проверкой, tsc + vitest перед коммитом' },
    { label: 'Производительность', score: 84, delta: 4, note: 'Ленивые чанки, префетч, SWR-кеш, low-fx, локальный ONNX' },
    { label: 'Документация', score: 86, delta: 1, note: 'AGENTS.md, README.md, PROJECT_HISTORY.md, Swagger /api/docs' },
    { label: 'Масштабируемость', score: 77, delta: 7, note: 'Индексы БД, комната admin:live, пагинация и троттлинг' },
  ];
  const total = Math.round(dims.reduce((s, d) => s + d.score, 0) / dims.length);
  const totalDelta = total - PREV_TOTAL;
  const gradeLetter = total >= 90 ? 'A+' : total >= 85 ? 'A' : total >= 78 ? 'B+' : 'B';
  const gradeColor = total >= 85 ? '#00ff88' : total >= 75 ? '#eab308' : '#ff6b6b';

  const tables = health?.database?.tables || {};
  const dbSize = typeof health?.database?.size === 'number' ? formatBytes(health.database.size) : null;
  const uploadsCount = typeof health?.uploads?.count === 'number' ? health.uploads.count : null;
  const uptime = health?.uptime?.formatted || null;

  return (
    <div className="glass rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-mono text-xs font-bold tracking-wider" style={{ color: 'var(--color-text-secondary)' }}>
            ГРЕЙД ПРОЕКТА
          </h3>
          <span
            className="px-1.5 py-0.5 rounded text-[9px] font-mono"
            style={{
              background: 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
              color: 'var(--color-text-tertiary)',
              border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
            }}
          >
            аудит {AUDIT_DATE}
          </span>
          <span
            className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold"
            style={{
              background: 'color-mix(in srgb, #10b981 13%, transparent)',
              color: '#10b981',
              border: '1px solid color-mix(in srgb, #10b981 28%, transparent)',
            }}
            title={`Предыдущая оценка (окт. 2026): ${PREV_TOTAL}/100`}
          >
            +{totalDelta} с окт.
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span
            className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold"
            style={{
              background: `color-mix(in srgb, ${gradeColor} 14%, transparent)`,
              color: gradeColor,
              border: `1px solid color-mix(in srgb, ${gradeColor} 30%, transparent)`,
            }}
          >
            {gradeLetter}
          </span>
          <span className="text-2xl font-bold font-mono" style={{ color: gradeColor, textShadow: `0 0 16px ${gradeColor}50` }}>
            {total}
          </span>
          <span className="text-xs font-mono" style={{ color: 'var(--color-text-tertiary)' }}>/100</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
        {dims.map((d) => (
          <div key={d.label} className="flex items-center gap-2" title={d.note}>
            <div className="flex-1">
              <div className="flex justify-between items-center text-[10px] font-mono mb-0.5 gap-1">
                <span className="truncate" style={{ color: 'var(--color-text-secondary)' }}>{d.label}</span>
                <span className="inline-flex items-center gap-1 flex-shrink-0">
                  {d.delta > 0 && (
                    <span className="text-[9px]" style={{ color: '#10b981' }}>+{d.delta}</span>
                  )}
                  <span style={{ color: d.score >= 80 ? '#10b981' : d.score >= 60 ? '#eab308' : '#ef4444' }}>
                    {d.score}
                  </span>
                </span>
              </div>
              <div
                className="h-1.5 rounded-full overflow-hidden"
                style={{ background: 'color-mix(in srgb, var(--color-text-primary) 8%, transparent)' }}
              >
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${d.score}%` }}
                  transition={{ duration: 0.6 }}
                  className="h-full rounded-full"
                  style={{ background: d.score >= 80 ? '#10b981' : d.score >= 60 ? '#eab308' : '#ef4444' }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Live system metrics from /api/dashboard/health */}
      <div
        className="pt-2.5 border-t grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center font-mono"
        style={{ borderColor: 'color-mix(in srgb, var(--color-border) 35%, transparent)' }}
      >
        {[
          { label: 'Модулей', value: '50' },
          { label: 'Тестов', value: '177' },
          { label: 'Юзеров', value: tables.users ?? '—' },
          { label: 'Сессий', value: tables.user_sessions ?? '—' },
          { label: 'Логов', value: tables.activities ?? '—' },
          { label: dbSize ? `БД · ${dbSize}` : 'Файлов', value: dbSize ? (uploadsCount ?? 0) : '—' },
        ].map((m) => (
          <div
            key={m.label}
            className="rounded-lg py-1.5 px-1"
            style={{
              background: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
              border: '1px solid color-mix(in srgb, var(--color-border) 30%, transparent)',
            }}
          >
            <div className="text-xs font-bold leading-tight" style={{ color: 'var(--color-text-primary)' }}>
              {typeof m.value === 'number' ? m.value.toLocaleString('ru-RU') : m.value}
            </div>
            <div className="text-[9px] truncate mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
              {m.label}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-0.5 text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
        <p>// точки роста: клиентские тесты · декомпозиция крупных страниц · 2FA</p>
        {uptime && (
          <p>// сервер онлайн: {uptime} · постов в БД: {tables.content_posts ?? 0} · миграций: 38</p>
        )}
      </div>
    </div>
  );
}

/** Live presence — who is online now / active in the last hour (Team Pulse) */
function TeamPulseCard({ pulse }: {
  pulse: { online: { id: string; fullName: string; avatar?: string; position?: string; role: string; lastSeen: string }[];
           recent: { id: string; fullName: string; avatar?: string; position?: string; role: string; lastSeen: string }[];
           totalUsers: number } | null;
}) {
  const online = pulse?.online || [];
  const recent = pulse?.recent || [];
  const total = pulse?.totalUsers || 0;

  return (
    <div className="glass rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-mono text-xs font-bold tracking-wider flex items-center gap-2" style={{ color: '#00ff88' }}>
          <Signal className="w-4 h-4" /> ПУЛЬС КОМАНДЫ
        </h3>
        <div className="flex items-center gap-2 font-mono text-[10px]" style={{ color: '#6b7280' }}>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full online-pulse" style={{ background: '#00ff88', boxShadow: '0 0 6px rgba(0,255,136,0.6)' }} />
            {online.length} СЕЙЧАС
          </span>
          <span>·</span>
          <span>{recent.length} ЗА ЧАС</span>
          {total > 0 && (<><span>·</span><span>{total} ВСЕГО</span></>)}
        </div>
      </div>

      {online.length === 0 && recent.length === 0 ? (
        <p className="font-mono text-[10px]" style={{ color: '#4a4a60' }}>
          // никто не был активен за последний час
        </p>
      ) : (
        <>
          {/* Онлайн сейчас — glowing avatars */}
          {online.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {online.map((u) => (
                <motion.div
                  key={u.id}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.25 }}
                  className="flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-full"
                  style={{
                    background: 'rgba(0,255,136,0.08)',
                    border: '1px solid rgba(0,255,136,0.25)',
                    boxShadow: '0 0 12px rgba(0,255,136,0.12)',
                  }}
                  title={`${u.position ? u.position + ' · ' : ''}онлайн`}
                >
                  <div className="relative w-6 h-6 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center"
                    style={{ border: '1px solid rgba(0,255,136,0.4)', background: 'rgba(255,255,255,0.05)' }}>
                    {u.avatar
                      ? <img loading="lazy" decoding="async" src={u.avatar} alt="" className="w-full h-full object-cover" />
                      : <span className="text-[10px] font-mono font-bold" style={{ color: '#00ff88' }}>{u.fullName?.charAt(0) || '?'}</span>}
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] leading-tight truncate max-w-32" style={{ color: '#e8e8ec' }}>{u.fullName}</div>
                    <div className="font-mono text-[8px] leading-tight truncate max-w-32" style={{ color: '#00ff88' }}>
                      {u.position || 'онлайн'}
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          )}

          {/* Активен за час — dimmer list */}
          {recent.length > 0 && (
            <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
              {recent.map((u) => (
                <div key={u.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div className="w-5 h-5 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
                    {u.avatar
                      ? <img loading="lazy" decoding="async" src={u.avatar} alt="" className="w-full h-full object-cover" />
                      : <span className="text-[8px] font-mono font-bold" style={{ color: '#5a5a70' }}>{u.fullName?.charAt(0) || '?'}</span>}
                  </div>
                  <span className="font-mono text-[11px] truncate flex-1" style={{ color: '#9ca3af' }}>{u.fullName}</span>
                  <span className="font-mono text-[9px] flex-shrink-0" style={{ color: '#5a5a70' }}>{formatLastSeenKR(u.lastSeen)}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function AdminMonitoring() {
  const [activeTab, setActiveTab] = useState<AdminTab>(readInitialAdminTab);
  const [effectsSummary, setEffectsSummary] = useState(() => readCachedSiteEffects());
  const [health, setHealth] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  /** selected page paths for maintenance */
  const [maintSel, setMaintSel] = useState<string[]>([]);
  const [maintSaved, setMaintSaved] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [backups, setBackups] = useState<{ name: string; size: number; at: number }[]>([]);
  const [backupDir, setBackupDir] = useState('');
  const [backingUp, setBackingUp] = useState(false);
  const [autoInfo, setAutoInfo] = useState<{ lastDay: string | null; nextAt: string } | null>(null);
  const [pulse, setPulse] = useState<{
    online: { id: string; fullName: string; avatar?: string; position?: string; role: string; lastSeen: string }[];
    recent: { id: string; fullName: string; avatar?: string; position?: string; role: string; lastSeen: string }[];
    totalUsers: number;
  } | null>(null);
  const [updatesCount, setUpdatesCount] = useState<number | null>(null);

  const switchTab = (tab: AdminTab) => {
    setActiveTab(tab);
    try {
      const url = new URL(window.location.href);
      if (tab === 'monitoring') url.searchParams.delete('tab');
      else url.searchParams.set('tab', tab);
      window.history.replaceState({}, '', url.pathname + url.search);
    } catch { /* ignore */ }
    if (tab !== 'effects') {
      dashboardApi.getEffects().then((res) => {
        if (res?.success && res.data) setEffectsSummary(res.data);
      }).catch(() => {});
    }
  };

  const fetchHealth = async () => {
    try {
      setLoading(true);
      const [healthRes, maintRes] = await Promise.all([
        dashboardApi.getHealth(),
        dashboardApi.getMaintenance(),
      ]);
      if (healthRes.success) setHealth(healthRes.data);
      else setError('Ошибка загрузки');
      if (maintRes.success && maintRes.data) {
        setMaintSel(maintRes.data.pages || []);
        setMaintSaved(maintRes.data.pages || []);
      }
      try {
        const [b, p, fx, su] = await Promise.all([
          dashboardApi.listBackups(),
          dashboardApi.getOnline(),
          dashboardApi.getEffects(),
          systemUpdatesApi.getAll({ limit: 1 }),
        ]);
        if (b.success && b.data) {
          setBackups(b.data.files || []);
          setBackupDir(b.data.dir || '');
          if (b.data.auto) setAutoInfo(b.data.auto);
        }
        if (p.success && p.data) {
          setPulse({ online: p.data.online || [], recent: p.data.recent || [], totalUsers: p.data.totalUsers || 0 });
        }
        if (fx.success && fx.data) {
          setEffectsSummary(fx.data);
        }
        if (su.success && su.data?.counts) {
          setUpdatesCount(su.data.counts.total);
        }
      } catch { /* backup list + pulse + effects + updates are optional */ }
    } catch {
      setError('Нет доступа или сервер недоступен');
    } finally {
      setLoading(false);
    }
  };

  const createBackup = async () => {
    setBackingUp(true);
    try {
      const res = await dashboardApi.createBackup();
      if (res.success && res.data) {
        setBackups(res.data.files || []);
        setBackupDir(res.data.dir || backupDir);
        showToast(`Бэкап ${res.data.name} · ${formatBytes(res.data.size)}`, 'success');
      } else {
        showToast('Не удалось создать бэкап', 'error');
      }
    } catch {
      showToast('Ошибка бэкапа', 'error');
    } finally {
      setBackingUp(false);
    }
  };

  const togglePage = (path: string) => {
    setMaintSel(prev => prev.includes(path) ? prev.filter(p => p !== path) : [...prev, path]);
  };

  const saveMaintenance = async () => {
    setSaving(true);
    try {
      const res = await dashboardApi.setMaintenancePages(maintSel);
      if (res.success && res.data) {
        setMaintSel(res.data.pages);
        setMaintSaved(res.data.pages);
        showToast(res.data.pages.length ? `ТО: ${res.data.pages.length} стр.` : 'ТО выключено', 'success');
      } else {
        showToast('Не удалось сохранить', 'error');
      }
    } catch {
      showToast('Ошибка сохранения', 'error');
    } finally {
      setSaving(false);
    }
  };

  const clearAll = () => setMaintSel([]);

  const selectAll = () => setMaintSel(MAINT_PAGES.map(p => p.path));

  useEffect(() => {
    fetchHealth();
    const onSaved = (e: Event) => {
      const detail = (e as CustomEvent<any>).detail;
      if (detail) setEffectsSummary(detail);
    };
    window.addEventListener('nexus:effects-saved', onSaved as EventListener);
    const interval = setInterval(fetchHealth, 10000);
    return () => {
      clearInterval(interval);
      window.removeEventListener('nexus:effects-saved', onSaved as EventListener);
    };
  }, []);

  if (loading && !health) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-8 w-full max-w-64 rounded-lg animate-pulse" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }} />
          <div className="h-4 w-full max-w-96 rounded-lg animate-pulse" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl animate-pulse" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }} />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-12">
        <Server className="w-16 h-16 mx-auto mb-4 text-gray-500" />
        <p className="font-mono text-sm text-red-400">{error}</p>
      </div>
    );
  }

  if (!health) return null;

  const activeEffects = getActiveEffects(effectsSummary);
  const firstEffectMeta = activeEffects.length > 0 ? getEffectMeta(activeEffects[0]) : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold font-mono neon-text flex items-center gap-3" style={{ color: 'var(--color-primary)' }}>
            <Activity className="w-7 h-7 md:w-8 md:h-8" />
            УПРАВЛЕНИЕ NEXUS
          </h1>
          <p className="text-gray-400 mt-1 font-mono text-xs sm:text-sm">// МОНИТОРИНГ СЕРВЕРА, ЭФФЕКТЫ И СИСТЕМА</p>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          <button
            onClick={fetchHealth}
            className="p-2 rounded-lg transition-colors"
            style={{ backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
            title="Обновить данные"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} style={{ color: 'var(--color-primary)' }} />
          </button>
        </div>
      </div>

      {/* Admin tabs bar */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl cp-segmented">
        <button
          type="button"
          onClick={() => switchTab('monitoring')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-[10px] font-mono text-xs font-semibold transition-colors nx-press ${
            activeTab === 'monitoring' ? 'is-active' : ''
          }`}
        >
          <Server className="w-3.5 h-3.5" />
          <span>МОНИТОРИНГ</span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('updates')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-[10px] font-mono text-xs font-semibold transition-colors nx-press ${
            activeTab === 'updates' ? 'is-active' : ''
          }`}
        >
          <ScrollText className="w-3.5 h-3.5" />
          <span>ОБНОВЛЕНИЯ</span>
          {updatesCount !== null && updatesCount > 0 && (
            <span
              className="px-1.5 py-0.5 rounded-md text-[10px] font-bold"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                color: 'var(--color-primary)',
              }}
            >
              {updatesCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => switchTab('effects')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-[10px] font-mono text-xs font-semibold transition-colors nx-press ${
            activeTab === 'effects' ? 'is-active' : ''
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>ЭФФЕКТЫ</span>
          {activeEffects.length > 0 && firstEffectMeta && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold"
              style={{
                backgroundColor: `color-mix(in srgb, ${firstEffectMeta.accent} 18%, transparent)`,
                color: firstEffectMeta.accent,
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: firstEffectMeta.accent }} />
              {activeEffects.length === 1 ? firstEffectMeta.badge : `${firstEffectMeta.badge} +${activeEffects.length - 1}`}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => switchTab('maintenance')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-[10px] font-mono text-xs font-semibold transition-colors nx-press ${
            activeTab === 'maintenance' ? 'is-active' : ''
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>ОБСЛУЖИВАНИЕ</span>
          {maintSaved.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-400">
              ТО: {maintSaved.length}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: МОНИТОРИНГ */}
      {activeTab === 'monitoring' && (
        <>
          {/* Team Pulse — live presence */}
          <TeamPulseCard pulse={pulse} />

          {/* Stats grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard icon={Clock} label="Uptime" value={health.uptime.formatted} color="#00ff88" />
            <StatCard icon={Cpu} label="CPU" value={`${health.cpu.cores} cores`} color="#00d4ff" />
            <StatCard icon={MemoryStick} label="Heap" value={formatBytes(health.memory.heapUsed)} color="#bf00ff" />
            <StatCard icon={Database} label="БД" value={formatBytes(health.database.size)} color="#eab308" />
            <StatCard icon={HardDrive} label="Uploads" value={`${health.uploads.count} файлов`} color="#ff6b6b" />
            <StatCard icon={Globe} label="ОС" value={`${health.platform.os} ${health.platform.arch}`} color="#6b7280" />
            <StatCard icon={Server} label="Node.js" value={health.platform.nodeVersion} color="#3b82f6" />
            <StatCard icon={Zap} label="Hostname" value={health.platform.hostname} color="#a78bfa" />
          </div>

          {/* Memory & CPU */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="glass rounded-xl p-4 space-y-3">
              <h3 className="font-mono text-xs font-bold tracking-wider" style={{ color: '#6b7280' }}>ПАМЯТЬ</h3>
              <ProgressBar value={health.memory.heapUsed} max={health.memory.heapTotal} color="#00ff88" label="Heap" />
              <ProgressBar value={health.memory.systemUsed} max={health.memory.systemTotal} color="#00d4ff" label="Система" />
              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono" style={{ color: '#6b7280' }}>
                <div>Heap: {formatBytes(health.memory.heapUsed)} / {formatBytes(health.memory.heapTotal)}</div>
                <div>Система: {formatBytes(health.memory.systemUsed)} / {formatBytes(health.memory.systemTotal)}</div>
              </div>
            </div>

            <div className="glass rounded-xl p-4 space-y-3">
              <h3 className="font-mono text-xs font-bold tracking-wider" style={{ color: '#6b7280' }}>CPU</h3>
              <div className="text-xs font-mono mb-2 truncate" style={{ color: '#4a4a60' }}>{health.cpu.model}</div>
              {health.cpu.loadAvg.map((load: number, i: number) => (
                <ProgressBar key={i} value={load} max={health.cpu.cores} color={i === 0 ? '#00ff88' : i === 1 ? '#eab308' : '#ff6b6b'} label={`Load ${i === 0 ? '1m' : i === 1 ? '5m' : '15m'}`} />
              ))}
            </div>
          </div>

          {/* Project grade + feedback */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ProjectGradeCard health={health} />
            <FeedbackInbox />
          </div>

          {/* System updates quick-add & recent list for Dashboard */}
          <AdminSystemUpdatesPanel
            mode="compact"
            onOpenFull={() => switchTab('updates')}
            onCountChange={setUpdatesCount}
          />

          {/* Database tables */}
          <div className="glass rounded-xl p-4">
            <h3 className="font-mono text-xs font-bold tracking-wider mb-3" style={{ color: '#6b7280' }}>ТАБЛИЦЫ БАЗЫ ДАННЫХ</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2">
              {Object.entries(health.database.tables).map(([table, count]) => (
                <div key={table} className="rounded-lg p-2 text-center" style={{ backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div className="text-lg font-mono font-bold" style={{ color: 'var(--color-primary)' }}>{count as number}</div>
                  <div className="text-[9px] font-mono truncate" style={{ color: '#6b7280' }}>{table}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* TAB 2: ОБНОВЛЕНИЯ СИСТЕМЫ */}
      {activeTab === 'updates' && (
        <AdminSystemUpdatesPanel mode="full" onCountChange={setUpdatesCount} />
      )}

      {/* TAB 3: ЭФФЕКТЫ */}
      {activeTab === 'effects' && <AdminEffectsPanel />}

      {/* TAB 4: ОБСЛУЖИВАНИЕ И ДАННЫЕ */}
      {activeTab === 'maintenance' && (
        <>
          {/* Per-page maintenance */}
      <div className="glass rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-mono text-xs font-bold tracking-wider flex items-center gap-2" style={{ color: '#eab308' }}>
              <Wrench className="w-4 h-4" /> ТЕХОБСЛУЖИВАНИЕ ПО СТРАНИЦАМ
            </h3>
            <p className="font-mono text-[10px] mt-1" style={{ color: '#6b7280' }}>
              отмеченные страницы скрываются для всех, кроме super_admin
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <button onClick={selectAll} className="px-2 py-1.5 rounded-lg font-mono text-[10px]"
              style={{ backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#6b7280' }}>
              ВСЕ
            </button>
            <button onClick={clearAll} className="px-2 py-1.5 rounded-lg font-mono text-[10px]"
              style={{ backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#6b7280' }}>
              СНЯТЬ ВСЕ
            </button>
            <button
              onClick={saveMaintenance}
              disabled={saving}
              className="btn-primary flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-[10px] font-bold transition-all disabled:opacity-50"
              
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'СОХРАНЕНИЕ…' : 'СОХРАНИТЬ'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-72 overflow-y-auto pr-1">
          {MAINT_PAGES.map(({ path, label }) => {
            const on = maintSel.includes(path);
            const dirty = maintSel.includes(path) !== maintSaved.includes(path);
            return (
              <button
                key={path}
                type="button"
                onClick={() => togglePage(path)}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-left transition-all"
                style={{
                  backgroundColor: on ? 'rgba(234,179,8,0.12)' : 'rgba(255,255,255,0.03)',
                  border: on
                    ? '1px solid rgba(234,179,8,0.35)'
                    : dirty
                      ? '1px dashed rgba(234,179,8,0.4)'
                      : '1px solid rgba(255,255,255,0.06)',
                }}
              >
                {on
                  ? <CheckSquare className="w-4 h-4 flex-shrink-0" style={{ color: '#eab308' }} />
                  : <Square className="w-4 h-4 flex-shrink-0" style={{ color: '#4a4a60' }} />}
                <span className="font-mono text-[11px] truncate" style={{ color: on ? '#eab308' : '#9ca3af' }}>
                  {label}
                </span>
                <span className="font-mono text-[8px] ml-auto flex-shrink-0" style={{ color: '#4a4a60' }}>{path}</span>
              </button>
            );
          })}
        </div>

        {maintSaved.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-3 px-3 py-2 rounded-xl"
            style={{ backgroundColor: 'rgba(234,179,8,0.1)', border: '1px solid rgba(234,179,8,0.2)' }}
          >
            <AlertTriangle className="w-4 h-4 flex-shrink-0" style={{ color: '#eab308' }} />
            <p className="font-mono text-[11px]" style={{ color: '#eab308' }}>
              Активно ТО: {maintSaved.length} стр. — пользователи видят «зайдите позже»
            </p>
          </motion.div>
        )}
      </div>

      {/* DB backup */}
      <div className="glass rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-mono text-xs font-bold tracking-wider flex items-center gap-2" style={{ color: '#3b82f6' }}>
              <Archive className="w-4 h-4" /> БЭКАП БД НА СЕРВЕРЕ
            </h3>
            <p className="font-mono text-[10px] mt-1" style={{ color: '#6b7280' }}>
              {backupDir || '…'} · live-копия без остановки сервера
            </p>
            {autoInfo && (
              <p className="font-mono text-[10px] mt-0.5" style={{ color: '#3b82f6' }}>
                АВТО: {autoInfo.nextAt} · последний: {autoInfo.lastDay || 'ещё не было'}
              </p>
            )}
          </div>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={async () => {
                try {
                  const res = await dashboardApi.runAutoBackupNow();
                  if (res.success && res.data) {
                    setBackups(res.data.files || []);
                    if (res.data.auto) setAutoInfo(res.data.auto);
                    showToast(res.data.created ? `Авто-бэкап ${res.data.created.name}` : 'Сегодня уже есть', 'info');
                  }
                } catch {
                  showToast('Ошибка авто-бэкапа', 'error');
                }
              }}
              className="px-3 py-2 rounded-lg font-mono text-[11px]"
              style={{ backgroundColor: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#9ca3af' }}
              title="Прогнать сегодняшний авто-бэкап сейчас"
            >
              АВТО СЕЙЧАС
            </button>
            <button
              onClick={createBackup}
              disabled={backingUp}
              className="btn-primary flex items-center gap-1.5 px-3 py-2 rounded-lg font-mono text-[11px] font-bold disabled:opacity-50"
              
            >
              <Archive className="w-3.5 h-3.5" />
              {backingUp ? 'СОЗДАНИЕ…' : 'СОЗДАТЬ БЭКАП'}
            </button>
          </div>
        </div>
        {backups.length === 0 ? (
          <p className="font-mono text-[10px]" style={{ color: '#4a4a60' }}>бэкапов пока нет</p>
        ) : (
          <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
            {backups.map((b) => (
              <div key={b.name} className="flex items-center gap-2 px-2.5 py-2 rounded-lg"
                style={{ backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <Database className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#3b82f6' }} />
                <div className="flex-1 min-w-0">
                  <div className="font-mono text-[11px] truncate" style={{ color: '#e8e8ec' }}>{b.name}</div>
                  <div className="font-mono text-[9px]" style={{ color: '#6b7280' }}>
                    {formatBytes(b.size)} · {new Date(b.at).toLocaleString('ru-RU')}
                  </div>
                </div>
                <button
                  onClick={async () => {
                    try {
                      const blob = await dashboardApi.downloadBackup(b.name);
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = b.name;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      URL.revokeObjectURL(url);
                    } catch {
                      showToast('Ошибка скачивания', 'error');
                    }
                  }}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg font-mono text-[10px] flex-shrink-0"
                  style={{ backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af' }}
                  title="Скачать файл бэкапа"
                >
                  <Download className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <RoleMatrixEditor />
        </>
      )}
    </div>
  );
}
