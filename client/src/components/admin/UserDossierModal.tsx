import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  X, RefreshCw, KeyRound, Activity, FileText, ClipboardCheck, Upload,
  LogOut, Monitor, Smartphone, Tablet, Terminal, Globe,
  ExternalLink, Lock, Eye, EyeOff, Wand2, ChevronRight, Mail, AlertTriangle,
} from 'lucide-react';
import { sessionsApi, usersApi, UserDossierResponse, UserSessionItem } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { getSocket } from '../../services/socket';
import { showToast, useNexusConfirm, ConfirmModal } from '../ui/NexusModal';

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

const ACTION_LABELS: Record<string, string> = {
  user_login: 'Вход в систему',
  user_logout: 'Выход из системы',
  user_created: 'Создан пользователь',
  user_updated: 'Обновлён пользователь',
  user_deleted: 'Удалён пользователь',
  file_uploaded: 'Загрузка файла',
  file_updated: 'Обновление файла',
  file_deleted: 'Удаление файла',
  post_created: 'Создание поста',
  post_updated: 'Обновление поста',
  post_published: 'Публикация поста',
  post_deleted: 'Удаление поста',
  registration_created: 'Создание регистрации',
  registration_updated: 'Обновление регистрации',
  registration_deleted: 'Удаление регистрации',
  submission_created: 'Добавлена заявка',
  submission_updated: 'Обновление заявки',
  submission_deleted: 'Удаление заявки',
  submission_attended: 'Отметка посещения',
  survey_created: 'Создание опроса',
  survey_updated: 'Обновление опроса',
  survey_deleted: 'Удаление опроса',
  quiz_created: 'Создание квиза',
  quiz_updated: 'Обновление квиза',
  quiz_deleted: 'Удаление квиза',
  kanban_created: 'Создание задачи',
  kanban_updated: 'Обновление задачи',
  kanban_deleted: 'Удаление задачи',
  event_created: 'Создание мероприятия',
  event_updated: 'Обновление мероприятия',
  event_deleted: 'Удаление мероприятия',
  project_created: 'Создание проекта',
  project_updated: 'Обновление проекта',
  project_deleted: 'Удаление проекта',
  knowledge_created: 'Создание статьи',
  knowledge_updated: 'Обновление статьи',
  knowledge_deleted: 'Удаление статьи',
  session_revoked: 'Завершена сессия',
  user_sessions_revoked: 'Сброс сессий',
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
  if (!d) return 'нет данных';
  const diff = Date.now() - d.getTime();
  if (diff >= 0 && diff < 60_000) return 'только что';
  if (diff >= 0 && diff < 3_600_000) return `${Math.floor(diff / 60_000)} мин назад`;
  if (diff >= 0 && diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} ч назад`;
  return formatDateTimeTz(raw, tz);
}

function formatBytes(bytes?: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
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

function generatePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 10; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

type DossierTab = 'sessions' | 'activities' | 'content';

interface UserDossierModalProps {
  userId: string | null;
  onClose: () => void;
  onDataChanged?: () => void;
}

export default function UserDossierModal({ userId, onClose, onDataChanged }: UserDossierModalProps) {
  const { themeName } = useTheme();
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();
  const isLight = themeName === 'office-light';
  const colorScheme: React.CSSProperties['colorScheme'] = isLight ? 'light' : 'dark';
  const { confirmState, showConfirm, closeConfirm } = useNexusConfirm();

  const [data, setData] = useState<UserDossierResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<DossierTab>('sessions');
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);

  // Inline password change
  const [showPassForm, setShowPassForm] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [showPassText, setShowPassText] = useState(false);
  const [savingPass, setSavingPass] = useState(false);

  const reqSeq = useRef(0);

  const loadDossier = useCallback(
    async (silent = false) => {
      if (!userId) return;
      const seq = ++reqSeq.current;
      if (!silent) {
        setLoading(true);
        setErrorMsg(null);
      }
      try {
        const res = await sessionsApi.getUserDossier(userId);
        if (seq !== reqSeq.current) return;
        if (res.success && res.data && res.data.user) {
          setData(res.data);
          setErrorMsg(null);
        } else {
          setErrorMsg(res.error || 'Не удалось загрузить данные сотрудника');
        }
      } catch (err: any) {
        if (seq !== reqSeq.current) return;
        const msg =
          err?.response?.data?.error ||
          (err?.response?.status === 404
            ? 'Пользователь не найден (возможно, был удалён)'
            : err?.response?.status === 403
              ? 'Недостаточно прав для просмотра карточки'
              : err?.response?.status === 500
                ? 'Ошибка сервера при загрузке карточки'
                : 'Не удалось загрузить карточку сотрудника');
        if (!silent) {
          setErrorMsg(msg);
          showToast(msg, 'error');
        }
      } finally {
        if (seq === reqSeq.current && !silent) setLoading(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    if (!userId) {
      setData(null);
      setLoading(false);
      setErrorMsg(null);
      setShowPassForm(false);
      setNewPassword('');
      return;
    }
    setData(null);
    setTab('sessions');
    setShowPassForm(false);
    setNewPassword('');
    setErrorMsg(null);
    setLoading(true);
    loadDossier(false);
  }, [userId, loadDossier]);

  // Lock background scroll while modal is open
  useEffect(() => {
    if (!userId || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [userId]);

  // Escape to close
  useEffect(() => {
    if (!userId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmState.isOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [userId, onClose, confirmState.isOpen]);

  // Live refresh while dossier is open
  useEffect(() => {
    if (!userId) return;
    const socket = getSocket();
    const onActivity = (item: any) => {
      if (item?.userId === userId) loadDossier(true);
    };
    const onSessions = (ev: any) => {
      if (!ev?.userId || ev.userId === userId) loadDossier(true);
    };
    const onOnline = (ids: string[]) => {
      const isNowOnline = Array.isArray(ids) && ids.includes(userId);
      setData((prev) => (prev ? { ...prev, user: { ...prev.user, online: isNowOnline } } : prev));
    };
    socket.on('admin:activity:new', onActivity);
    socket.on('admin:sessions:changed', onSessions);
    socket.on('users:online', onOnline);
    return () => {
      socket.off('admin:activity:new', onActivity);
      socket.off('admin:sessions:changed', onSessions);
      socket.off('users:online', onOnline);
    };
  }, [userId, loadDossier]);

  if (!userId || typeof document === 'undefined') return null;

  const tz = data?.timezone || DEFAULT_TZ;
  const u = data?.user;
  const counts = data?.counts;
  const isSelf = Boolean(u && currentUser && u.id === currentUser.id);

  const cardBg = isLight ? '#ffffff' : 'var(--color-bg)';
  const inputStyle: React.CSSProperties = {
    background: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
    border: '1px solid color-mix(in srgb, var(--color-border) 50%, transparent)',
    color: 'var(--color-text-primary)',
  };

  const handleRevokeSession = (sess: UserSessionItem) => {
    if (!u) return;
    const msg = sess.isCurrent
      ? 'Это ваша текущая сессия — после завершения вы выйдете из системы.'
      : `Завершить сессию «${sess.deviceLabel}» пользователя ${u.fullName}?`;
    showConfirm('ЗАВЕРШИТЬ СЕССИЮ?', msg, async () => {
      setRevokingId(sess.id);
      try {
        await sessionsApi.revoke(sess.id);
        showToast('Сессия завершена', 'success');
        loadDossier(true);
        onDataChanged?.();
      } catch (err: any) {
        showToast(err?.response?.data?.error || 'Ошибка завершения сессии', 'error');
      } finally {
        setRevokingId(null);
      }
    }, 'danger');
  };

  const handleRevokeAllSessions = () => {
    if (!u) return;
    const msg = isSelf
      ? 'Завершить все остальные ваши сессии на других устройствах? Текущая останется активной.'
      : `Принудительно завершить все активные сессии пользователя «${u.fullName}»?`;
    showConfirm('ЗАВЕРШИТЬ ВСЕ СЕССИИ?', msg, async () => {
      setRevokingAll(true);
      try {
        const res = await sessionsApi.revokeUser(u.id, isSelf);
        showToast(res.message || 'Сессии завершены', 'success');
        loadDossier(true);
        onDataChanged?.();
      } catch (err: any) {
        showToast(err?.response?.data?.error || 'Ошибка завершения сессий', 'error');
      } finally {
        setRevokingAll(false);
      }
    }, 'danger');
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!u) return;
    if (newPassword.trim().length < 6) {
      showToast('Пароль должен быть не короче 6 символов', 'error');
      return;
    }
    setSavingPass(true);
    try {
      await usersApi.update(u.id, { password: newPassword.trim() });
      showToast('Пароль обновлён, остальные сессии завершены', 'success');
      setNewPassword('');
      setShowPassForm(false);
      loadDossier(true);
      onDataChanged?.();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Не удалось изменить пароль', 'error');
    } finally {
      setSavingPass(false);
    }
  };

  const handleGoActivity = () => {
    if (!u) return;
    onClose();
    navigate(`/admin/activity?tab=activity&userId=${encodeURIComponent(u.id)}`);
  };

  const handleGoSessions = () => {
    if (!u) return;
    onClose();
    navigate(`/admin/activity?tab=sessions&userId=${encodeURIComponent(u.id)}`);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      style={{
        backgroundColor: isLight ? 'rgba(15, 23, 42, 0.45)' : 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
      }}
      onClick={onClose}
      role="presentation"
    >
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

      <div
        className="w-full max-w-3xl max-h-[calc(100dvh-2rem)] rounded-2xl flex flex-col overflow-hidden relative my-auto"
        style={{
          backgroundColor: cardBg,
          border: '1px solid color-mix(in srgb, var(--color-primary) 32%, var(--color-border))',
          boxShadow: isLight
            ? '0 24px 64px rgba(15, 23, 42, 0.22)'
            : '0 24px 72px rgba(0, 0, 0, 0.72), 0 0 24px color-mix(in srgb, var(--color-primary) 10%, transparent)',
          colorScheme,
        }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dossier-title"
      >
        {/* ── Top Header ── */}
        <div
          className="p-4 sm:p-5 border-b flex items-start justify-between gap-3 flex-shrink-0"
          style={{ borderColor: 'color-mix(in srgb, var(--color-border) 35%, transparent)' }}
        >
          {loading && !u ? (
            <div className="flex items-center gap-3 animate-pulse flex-1 min-w-0">
              <div
                className="w-14 h-14 rounded-2xl flex-shrink-0"
                style={{ background: 'color-mix(in srgb, var(--color-text-primary) 10%, transparent)' }}
              />
              <div className="space-y-2 flex-1 min-w-0">
                <div
                  className="h-5 w-48 max-w-full rounded"
                  style={{ background: 'color-mix(in srgb, var(--color-text-primary) 10%, transparent)' }}
                />
                <div
                  className="h-3.5 w-32 rounded"
                  style={{ background: 'color-mix(in srgb, var(--color-text-primary) 7%, transparent)' }}
                />
              </div>
            </div>
          ) : u ? (
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              <div className="relative flex-shrink-0">
                <div
                  className="w-14 h-14 rounded-2xl overflow-hidden flex items-center justify-center text-lg font-mono font-bold"
                  style={{
                    background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                    color: 'var(--color-primary)',
                    border: '1px solid color-mix(in srgb, var(--color-primary) 32%, transparent)',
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
                    className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full"
                    style={{
                      backgroundColor: '#10b981',
                      boxShadow: '0 0 8px rgba(16,185,129,0.85)',
                      border: `2px solid ${cardBg}`,
                    }}
                    title="Сейчас в сети"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="dossier-title"
                    className="text-lg sm:text-xl font-bold truncate"
                    style={{ color: 'var(--color-text-primary)' }}
                  >
                    {u.fullName}
                  </h2>
                  {isSelf && (
                    <span
                      className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold"
                      style={{
                        background: 'color-mix(in srgb, var(--color-primary) 15%, transparent)',
                        color: 'var(--color-primary)',
                      }}
                    >
                      ВЫ
                    </span>
                  )}
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold"
                    style={{
                      background: 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                      color: 'var(--color-text-secondary)',
                      border: '1px solid color-mix(in srgb, var(--color-border) 40%, transparent)',
                    }}
                  >
                    {ROLE_LABELS[u.role] || u.role || 'Сотрудник'}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold inline-flex items-center gap-1"
                    style={{
                      background: u.online
                        ? 'color-mix(in srgb, #10b981 14%, transparent)'
                        : 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                      color: u.online ? '#10b981' : 'var(--color-text-tertiary)',
                    }}
                  >
                    {u.online ? 'В сети' : `Был: ${formatRelativeTz(u.lastSeen, tz)}`}
                  </span>
                </div>

                <div
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  {u.username && <span>@{u.username}</span>}
                  {u.position && <span>· {u.position}</span>}
                  {u.email && (
                    <span className="inline-flex items-center gap-1">
                      · <Mail className="w-3 h-3" /> {u.email}
                    </span>
                  )}
                  {u.createdAt && (
                    <span style={{ color: 'var(--color-text-tertiary)' }}>
                      · в CRM с {formatDateTimeTz(u.createdAt, tz)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" style={{ color: '#f59e0b' }} />
              <h2 id="dossier-title" className="text-base font-bold font-mono" style={{ color: 'var(--color-text-primary)' }}>
                Карточка сотрудника
              </h2>
            </div>
          )}

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={() => loadDossier(false)}
              disabled={loading}
              aria-label="Обновить карточку"
              title="Обновить карточку"
              className="nx-press p-2 min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center"
              style={{
                background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                color: 'var(--color-text-secondary)',
                border: '1px solid color-mix(in srgb, var(--color-border) 40%, transparent)',
              }}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть карточку"
              className="nx-press inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-mono font-semibold"
              style={{
                background: 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                color: 'var(--color-text-primary)',
                border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
              }}
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Закрыть</span>
            </button>
          </div>
        </div>

        {/* ── Scrollable body ── */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {loading && !u ? (
            <div className="space-y-3 py-2">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-14 rounded-xl animate-pulse"
                    style={{ background: 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)' }}
                  />
                ))}
              </div>
              <div
                className="h-28 rounded-xl animate-pulse"
                style={{ background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)' }}
              />
              <div
                className="h-28 rounded-xl animate-pulse"
                style={{ background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)' }}
              />
            </div>
          ) : errorMsg && !u ? (
            <div className="py-8 px-4 text-center space-y-3">
              <div
                className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
                style={{
                  background: 'color-mix(in srgb, #ef4444 12%, transparent)',
                  color: '#ef4444',
                  border: '1px solid color-mix(in srgb, #ef4444 30%, transparent)',
                }}
              >
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-bold font-mono" style={{ color: 'var(--color-text-primary)' }}>
                  Не удалось открыть карточку
                </div>
                <p className="text-xs font-mono max-w-md mx-auto" style={{ color: 'var(--color-text-secondary)' }}>
                  {errorMsg}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => loadDossier(false)}
                  className="btn-primary nx-press inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] rounded-xl text-xs font-mono font-bold"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Повторить
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="nx-press inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] rounded-xl text-xs font-mono"
                  style={{
                    background: 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                    color: 'var(--color-text-secondary)',
                    border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
                  }}
                >
                  Закрыть
                </button>
              </div>
            </div>
          ) : u && counts ? (
            <>
              {/* Quick management actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRevokeAllSessions}
                  disabled={revokingAll || counts.activeSessions === 0}
                  className="nx-press inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-mono font-bold disabled:opacity-45"
                  style={{
                    background: 'color-mix(in srgb, #ef4444 12%, transparent)',
                    color: '#ef4444',
                    border: '1px solid color-mix(in srgb, #ef4444 30%, transparent)',
                  }}
                >
                  <LogOut className={`w-3.5 h-3.5 ${revokingAll ? 'animate-pulse' : ''}`} />
                  {isSelf ? 'Завершить другие мои сессии' : 'Завершить все сессии'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowPassForm((v) => !v)}
                  className="nx-press inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-mono font-semibold"
                  style={{
                    background: showPassForm
                      ? 'color-mix(in srgb, var(--color-primary) 14%, transparent)'
                      : 'color-mix(in srgb, var(--color-text-primary) 5%, transparent)',
                    color: showPassForm ? 'var(--color-primary)' : 'var(--color-text-primary)',
                    border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
                  }}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Сменить пароль
                </button>

                <button
                  type="button"
                  onClick={handleGoActivity}
                  className="nx-press inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-mono"
                  style={{
                    background: 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
                    color: 'var(--color-primary)',
                    border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)',
                  }}
                >
                  <Activity className="w-3.5 h-3.5" /> В журнал активности
                  <ExternalLink className="w-3 h-3" />
                </button>

                <button
                  type="button"
                  onClick={handleGoSessions}
                  className="nx-press inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-mono"
                  style={{
                    background: 'color-mix(in srgb, #06b6d4 10%, transparent)',
                    color: '#06b6d4',
                    border: '1px solid color-mix(in srgb, #06b6d4 28%, transparent)',
                  }}
                >
                  <KeyRound className="w-3.5 h-3.5" /> Все сессии
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {/* Inline password change form */}
              {showPassForm && (
                <form
                  onSubmit={handleSavePassword}
                  className="rounded-xl p-3.5 space-y-2.5"
                  style={{
                    background: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
                  }}
                >
                  <div className="text-xs font-mono font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                    Новый пароль для {u.fullName}
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showPassText ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Минимум 6 символов"
                        className="w-full pl-3 pr-10 py-2 min-h-[40px] rounded-xl text-xs font-mono outline-none"
                        style={inputStyle}
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassText((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 opacity-70 hover:opacity-100"
                        style={{ color: 'var(--color-text-secondary)' }}
                        aria-label="Показать или скрыть пароль"
                      >
                        {showPassText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const pw = generatePassword();
                        setNewPassword(pw);
                        setShowPassText(true);
                      }}
                      className="nx-press inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl text-xs font-mono"
                      style={{
                        background: 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                        color: 'var(--color-text-secondary)',
                        border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
                      }}
                      title="Сгенерировать случайный пароль"
                    >
                      <Wand2 className="w-3.5 h-3.5" /> Сгенерировать
                    </button>
                    <button
                      type="submit"
                      disabled={savingPass || newPassword.trim().length < 6}
                      className="btn-primary nx-press inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl text-xs font-mono font-bold disabled:opacity-45"
                    >
                      {savingPass ? 'Сохранение...' : 'Сохранить'}
                    </button>
                  </div>
                  <p className="text-[11px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                    При смене пароля все активные сессии сотрудника автоматически завершатся.
                  </p>
                </form>
              )}

              {/* Mini KPI strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  { label: 'Всего действий', value: counts.totalActions, color: 'var(--color-primary)' },
                  { label: 'Сессий активно', value: counts.activeSessions, color: '#10b981' },
                  { label: 'Постов создано', value: counts.posts, color: '#ec4899' },
                  { label: 'Регистраций', value: counts.registrations, color: '#8b5cf6' },
                  { label: 'Файлов загружено', value: counts.files, color: '#06b6d4' },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-xl p-2.5"
                    style={{
                      background: 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--color-border) 32%, transparent)',
                    }}
                  >
                    <div className="text-[10px] font-mono uppercase tracking-wider truncate" style={{ color: 'var(--color-text-tertiary)' }}>
                      {m.label}
                    </div>
                    <div className="text-lg font-mono font-bold" style={{ color: m.color }}>
                      {m.value.toLocaleString('ru-RU')}
                    </div>
                  </div>
                ))}
              </div>

              {/* Internal tabs */}
              <div className="flex flex-wrap items-center gap-1.5 border-b pb-2.5" style={{ borderColor: 'color-mix(in srgb, var(--color-border) 35%, transparent)' }}>
                {(
                  [
                    ['sessions', `Устройства и сессии (${counts.activeSessions})`],
                    ['activities', `Последние действия (${data.recentActivities.length})`],
                    ['content', `Контент и файлы (${counts.posts + counts.registrations + counts.files})`],
                  ] as [DossierTab, string][]
                ).map(([id, label]) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTab(id)}
                      className="nx-press px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-mono transition-all"
                      style={{
                        background: active
                          ? 'color-mix(in srgb, var(--color-primary) 15%, transparent)'
                          : 'transparent',
                        color: active ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                        border: active
                          ? '1px solid color-mix(in srgb, var(--color-primary) 36%, transparent)'
                          : '1px solid transparent',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Tab 1: Active sessions */}
              {tab === 'sessions' && (
                <div className="space-y-2">
                  {data.sessions.length === 0 ? (
                    <div className="text-center py-8 text-xs font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                      У сотрудника сейчас нет активных сессий
                    </div>
                  ) : (
                    data.sessions.map((s) => {
                      const DevIcon = deviceIcon(s.deviceType);
                      return (
                        <div
                          key={s.id}
                          className="rounded-xl p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                          style={{
                            background: 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                            border: '1px solid color-mix(in srgb, var(--color-border) 30%, transparent)',
                          }}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                              style={{
                                background: 'color-mix(in srgb, #10b981 14%, transparent)',
                                color: '#10b981',
                              }}
                            >
                              <DevIcon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs sm:text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                                  {s.deviceLabel}
                                </span>
                                {s.isCurrent && (
                                  <span
                                    className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold"
                                    style={{
                                      background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                                      color: 'var(--color-primary)',
                                    }}
                                  >
                                    Текущая
                                  </span>
                                )}
                                {s.isOnline && (
                                  <span className="text-[10px] font-mono" style={{ color: '#10b981' }}>· в сети</span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                                {s.ip && (
                                  <span className="inline-flex items-center gap-1">
                                    <Globe className="w-3 h-3" /> {s.ip}
                                  </span>
                                )}
                                <span>Вход: {formatDateTimeTz(s.createdAt, tz)}</span>
                                <span>Активность: {formatRelativeTz(s.lastActiveAt, tz)}</span>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRevokeSession(s)}
                            disabled={revokingId === s.id}
                            className="nx-press inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg text-xs font-mono font-semibold flex-shrink-0 disabled:opacity-45"
                            style={{
                              background: 'color-mix(in srgb, #ef4444 12%, transparent)',
                              color: '#ef4444',
                              border: '1px solid color-mix(in srgb, #ef4444 28%, transparent)',
                            }}
                          >
                            <LogOut className={`w-3.5 h-3.5 ${revokingId === s.id ? 'animate-pulse' : ''}`} />
                            Завершить
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* Tab 2: Recent activities */}
              {tab === 'activities' && (
                <div className="space-y-1.5">
                  {data.recentActivities.length === 0 ? (
                    <div className="text-center py-8 text-xs font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                      Действий пока не записано
                    </div>
                  ) : (
                    <>
                      {data.recentActivities.map((a) => (
                        <div
                          key={a.id}
                          className="rounded-xl px-3 py-2.5 flex items-start justify-between gap-3"
                          style={{
                            background: 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                            border: '1px solid color-mix(in srgb, var(--color-border) 26%, transparent)',
                          }}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold"
                                style={{
                                  background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                                  color: 'var(--color-primary)',
                                }}
                              >
                                {ACTION_LABELS[a.type] || a.type}
                              </span>
                              <span className="text-xs font-medium break-words" style={{ color: 'var(--color-text-primary)' }}>
                                {a.description}
                              </span>
                            </div>
                            {a.ip && (
                              <div className="text-[10px] font-mono inline-flex items-center gap-1" style={{ color: 'var(--color-text-tertiary)' }}>
                                <Globe className="w-3 h-3" /> {a.ip}
                              </div>
                            )}
                          </div>
                          <span className="text-[11px] font-mono flex-shrink-0" style={{ color: 'var(--color-text-tertiary)' }}>
                            {formatDateTimeTz(a.createdAt, tz)}
                          </span>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={handleGoActivity}
                        className="nx-press w-full py-2.5 min-h-[40px] rounded-xl text-xs font-mono font-semibold inline-flex items-center justify-center gap-1.5 mt-2"
                        style={{
                          background: 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
                          color: 'var(--color-primary)',
                          border: '1px solid color-mix(in srgb, var(--color-primary) 28%, transparent)',
                        }}
                      >
                        Открыть полный журнал действий <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Tab 3: Created content (posts, registrations, files) */}
              {tab === 'content' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Posts */}
                  <div
                    className="rounded-xl p-3 space-y-2"
                    style={{
                      background: 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--color-border) 30%, transparent)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold inline-flex items-center gap-1.5" style={{ color: '#ec4899' }}>
                        <FileText className="w-3.5 h-3.5" /> Посты ({counts.posts})
                      </span>
                      <button
                        type="button"
                        onClick={() => { onClose(); navigate('/content'); }}
                        className="text-[10px] font-mono hover:underline"
                        style={{ color: 'var(--color-text-tertiary)' }}
                      >
                        открыть →
                      </button>
                    </div>
                    {data.createdContent.posts.length === 0 ? (
                      <div className="text-[11px] font-mono py-3" style={{ color: 'var(--color-text-tertiary)' }}>Нет постов</div>
                    ) : (
                      <div className="space-y-1.5">
                        {data.createdContent.posts.map((p) => (
                          <div key={p.id} className="text-xs border-b pb-1.5 last:border-b-0 last:pb-0" style={{ borderColor: 'color-mix(in srgb, var(--color-border) 22%, transparent)' }}>
                            <div className="font-medium truncate" style={{ color: 'var(--color-text-primary)' }}>{p.title}</div>
                            <div className="text-[10px] font-mono flex items-center justify-between gap-1 mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                              <span>{p.status || 'черновик'}</span>
                              <span>{formatDateTimeTz(p.createdAt, tz)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Registrations */}
                  <div
                    className="rounded-xl p-3 space-y-2"
                    style={{
                      background: 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--color-border) 30%, transparent)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold inline-flex items-center gap-1.5" style={{ color: '#8b5cf6' }}>
                        <ClipboardCheck className="w-3.5 h-3.5" /> Регистрации ({counts.registrations})
                      </span>
                      <button
                        type="button"
                        onClick={() => { onClose(); navigate('/registrations'); }}
                        className="text-[10px] font-mono hover:underline"
                        style={{ color: 'var(--color-text-tertiary)' }}
                      >
                        открыть →
                      </button>
                    </div>
                    {data.createdContent.registrations.length === 0 ? (
                      <div className="text-[11px] font-mono py-3" style={{ color: 'var(--color-text-tertiary)' }}>Нет регистраций</div>
                    ) : (
                      <div className="space-y-1.5">
                        {data.createdContent.registrations.map((r) => (
                          <div key={r.id} className="text-xs border-b pb-1.5 last:border-b-0 last:pb-0" style={{ borderColor: 'color-mix(in srgb, var(--color-border) 22%, transparent)' }}>
                            <div className="font-medium truncate" style={{ color: 'var(--color-text-primary)' }}>{r.title}</div>
                            <div className="text-[10px] font-mono flex items-center justify-between gap-1 mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                              <span>{r.status || '—'}</span>
                              <span>{formatDateTimeTz(r.createdAt, tz)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Files */}
                  <div
                    className="rounded-xl p-3 space-y-2"
                    style={{
                      background: 'color-mix(in srgb, var(--color-text-primary) 3%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--color-border) 30%, transparent)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold inline-flex items-center gap-1.5" style={{ color: '#06b6d4' }}>
                        <Upload className="w-3.5 h-3.5" /> Файлы ({counts.files})
                      </span>
                      <button
                        type="button"
                        onClick={() => { onClose(); navigate('/materials'); }}
                        className="text-[10px] font-mono hover:underline"
                        style={{ color: 'var(--color-text-tertiary)' }}
                      >
                        открыть →
                      </button>
                    </div>
                    {data.createdContent.files.length === 0 ? (
                      <div className="text-[11px] font-mono py-3" style={{ color: 'var(--color-text-tertiary)' }}>Нет файлов</div>
                    ) : (
                      <div className="space-y-1.5">
                        {data.createdContent.files.map((f) => (
                          <div key={f.id} className="text-xs border-b pb-1.5 last:border-b-0 last:pb-0" style={{ borderColor: 'color-mix(in srgb, var(--color-border) 22%, transparent)' }}>
                            <div className="font-medium truncate" style={{ color: 'var(--color-text-primary)' }} title={f.name}>{f.name}</div>
                            <div className="text-[10px] font-mono flex items-center justify-between gap-1 mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                              <span>{formatBytes(f.size) || f.type || ''}</span>
                              <span>{formatDateTimeTz(f.createdAt, tz)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
