import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Trophy, Download, Search, Trash2, Users, RefreshCw, Medal, Clock, Power, RotateCcw, CalendarClock } from 'lucide-react';
import { ny2027Api } from '../services/api';
import { showToast } from '../components/ui/NexusModal';

interface Ny2027Result {
  id: string;
  name: string;
  phone: string;
  score: number;
  submittedAt: string;
  durationMs: number | null;
  startedAt: string | null;
  finishedAt: string | null;
}

interface Ny2027Settings {
  enabled: boolean;
  startsAt: string | null;
  endsAt: string | null;
  round: number;
  active: boolean;
}

const MEDAL_COLORS = ['#ffd54f', '#cfd8dc', '#d7a86e'];

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (d) return `${d}д ${pad(h)}:${pad(m)}`;
  if (h) return `${h}:${pad(m)}:${pad(sec)}`;
  return `${m}:${pad(sec)}`;
}

/** последних 4 цифры номера скрываем */
function maskPhone(phone: string): string {
  const p = String(phone || '');
  return p.length > 4 ? p.slice(0, -4) + '****' : '****';
}

function formatTime(iso: string): string {
  if (!iso) return '—';
  // SQLite datetime('now') — UTC без Z
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

/** NY2027 — рейтинг новогодней игры: мандарины ↓, затем время отправки ↑ */
export default function NY2027Results() {
  const [results, setResults] = useState<Ny2027Result[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [settings, setSettings] = useState<Ny2027Settings | null>(null);
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const [enabledFlag, setEnabledFlag] = useState(true);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await ny2027Api.getResults();
      if (res?.success) setResults(res.data || []);
    } catch {
      showToast('Ошибка загрузки результатов', 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await ny2027Api.getSettings();
      if (res?.success && res.data) {
        setSettings(res.data);
        setEnabledFlag(!!res.data.enabled);
        setStartInput(toLocalInput(res.data.startsAt));
        setEndInput(toLocalInput(res.data.endsAt));
      }
    } catch {
      showToast('Ошибка загрузки настроек', 'error');
    }
  }, []);

  useEffect(() => { refresh(); refreshSettings(); }, [refresh, refreshSettings]);

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const res = await ny2027Api.saveSettings({
        enabled: enabledFlag,
        startsAt: startInput ? new Date(startInput).toISOString() : null,
        endsAt: endInput ? new Date(endInput).toISOString() : null,
      });
      if (res?.success) {
        setSettings(res.data);
        showToast('Настройки сохранены', 'success');
      } else {
        showToast(res?.error || 'Ошибка сохранения', 'error');
      }
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Ошибка сохранения', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRestart = async () => {
    if (!window.confirm('Перезапустить игру? У всех игроков сбросится прогресс и начнётся новый раунд.')) return;
    try {
      const res = await ny2027Api.restart();
      if (res?.success) {
        showToast(`Новый раунд ${res.data?.round} — прогресс игроков сброшен`, 'success');
        refreshSettings();
      }
    } catch {
      showToast('Ошибка перезапуска', 'error');
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('Удалить ВСЕ результаты из таблицы? Игроки смогут записаться заново.')) return;
    try {
      const res = await ny2027Api.clearResults();
      if (res?.success) {
        showToast('Таблица результатов очищена', 'success');
        refresh();
      }
    } catch {
      showToast('Ошибка очистки', 'error');
    }
  };

  const filtered = useMemo(() => {
    if (!search) return results;
    const q = search.toLowerCase();
    return results.filter(
      (r) => r.name.toLowerCase().includes(q) || r.phone.includes(q)
    );
  }, [results, search]);

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Удалить результат «${name}»?`)) return;
    try {
      const res = await ny2027Api.deleteResult(id);
      if (res?.success) {
        setResults((prev) => prev.filter((r) => r.id !== id));
        showToast('Результат удалён', 'success');
      }
    } catch {
      showToast('Ошибка удаления', 'error');
    }
  };

  const handleExport = () => {
    const rows = [
      ['Место', 'Имя', 'Телефон', 'Мандарины', 'Время сбора', 'Время отправки'],
      ...filtered.map((r, i) => [
        String(i + 1), r.name, maskPhone(r.phone), String(r.score),
        formatDuration(r.durationMs), formatTime(r.submittedAt),
      ]),
    ];
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ny2027-results.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('CSV загружен', 'success');
  };

  const maxScore = results.reduce((m, r) => Math.max(m, r.score), 0);
  const avgScore = results.length
    ? Math.round(results.reduce((s, r) => s + r.score, 0) / results.length)
    : 0;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Trophy className="w-12 h-12 animate-pulse" style={{ color: 'var(--color-primary)' }} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold font-mono neon-text flex items-center gap-3" style={{ color: 'var(--color-primary)' }}>
            <Trophy className="w-7 h-7 md:w-8 md:h-8" /> NY2027 РЕЗУЛЬТАТЫ
          </h1>
          <p className="text-gray-400 mt-1 font-mono text-sm">
            // {results.length} записей · сортировка: мандарины ↓, время отправки ↑
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setIsLoading(true); refresh(); }}
            className="flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs glass hover:bg-white/10 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" /> ОБНОВИТЬ
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs glass hover:bg-white/10 transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> ЭКСПОРТ CSV
          </button>
        </div>
      </div>

      {/* Управление игрой */}
      <div className="glass rounded-xl px-5 py-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Power className="w-6 h-6" style={{ color: settings?.active ? 'var(--color-primary)' : '#6b7280' }} />
            <div>
              <div className="font-mono text-xs text-gray-400">УПРАВЛЕНИЕ ИГРОЙ</div>
              <div className="font-mono text-sm font-bold" style={{ color: settings?.active ? 'var(--color-primary)' : '#9ca3af' }}>
                {settings ? (settings.active ? 'Активно — мандарины на сайте' : 'Выключено — мандаринов нет') : 'Загрузка…'}
                {settings ? ` · раунд ${settings.round}` : ''}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleSaveSettings}
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs transition-colors disabled:opacity-50"
              style={{ background: 'linear-gradient(145deg, var(--color-primary), var(--color-accent))', color: '#1a1a1a' }}
            >
              <CalendarClock className="w-3.5 h-3.5" /> СОХРАНИТЬ
            </button>
            <button
              onClick={handleRestart}
              className="flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs glass hover:bg-white/10 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" /> ПЕРЕЗАПУСТИТЬ
            </button>
            <button
              onClick={handleClearAll}
              className="flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs glass hover:bg-white/10 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" /> ОЧИСТИТЬ РЕЗУЛЬТАТЫ
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={enabledFlag}
              onChange={(e) => setEnabledFlag(e.target.checked)}
              className="w-4 h-4 accent-current"
            />
            <span className="font-mono text-xs text-gray-300">МАНДАРИНЫ ВКЛЮЧЕНЫ</span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-xs text-gray-400">ВКЛЮЧИТЬ С</span>
            <input
              type="datetime-local"
              value={startInput}
              onChange={(e) => setStartInput(e.target.value)}
              className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 font-mono text-sm text-white outline-none focus:border-white/30"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-xs text-gray-400">ВЫКЛЮЧИТЬ (ДО)</span>
            <input
              type="datetime-local"
              value={endInput}
              onChange={(e) => setEndInput(e.target.value)}
              className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 font-mono text-sm text-white outline-none focus:border-white/30"
            />
          </label>
        </div>
        <div className="font-mono text-xs text-gray-500">
          // мандарины появятся на сайте в указанное окно и пропадут после финиша ·
          «перезапустить» сбрасывает прогресс всех игроков (новый раунд) ·
          «очистить» удаляет таблицу, чтобы игроки записались заново
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { icon: Users, label: 'УЧАСТНИКОВ', value: String(results.length) },
          { icon: Medal, label: 'РЕКОРД', value: `${maxScore} 🍊` },
          { icon: Clock, label: 'СРЕДНИЙ СЧЁТ', value: `${avgScore} 🍊` },
        ].map((s) => (
          <div key={s.label} className="glass rounded-xl px-5 py-4 flex items-center gap-4">
            <s.icon className="w-8 h-8" style={{ color: 'var(--color-primary)' }} />
            <div>
              <div className="font-mono text-xs text-gray-400">{s.label}</div>
              <div
                className="font-mono text-xl font-bold"
                style={{ color: 'var(--color-primary)', textShadow: '0 0 10px var(--color-glow)' }}
              >
                {s.value}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="glass rounded-xl px-4 py-3 flex items-center gap-3">
        <Search className="w-4 h-4 text-gray-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по имени или телефону…"
          className="flex-1 bg-transparent outline-none font-mono text-sm text-white placeholder:text-gray-500"
        />
      </div>

      {/* Leaderboard */}
      <div className="glass rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
          <thead>
            <tr className="font-mono text-xs text-gray-400 border-b border-white/10">
              <th className="text-left px-4 py-3 w-16">МЕСТО</th>
              <th className="text-left px-4 py-3">ИМЯ</th>
              <th className="text-left px-4 py-3">ТЕЛЕФОН</th>
              <th className="text-right px-4 py-3">МАНДАРИНЫ</th>
              <th className="text-left px-4 py-3">ВРЕМЯ СБОРА</th>
              <th className="text-left px-4 py-3">ВРЕМЯ ОТПРАВКИ</th>
              <th className="px-4 py-3 w-12" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center font-mono text-sm text-gray-500">
                  {search ? 'Ничего не найдено' : 'Пока никто не записал результат'}
                </td>
              </tr>
            )}
            {filtered.map((r, i) => (
              <motion.tr
                key={r.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(i * 0.02, 0.4) }}
                className="border-b border-white/5 hover:bg-white/5 transition-colors"
              >
                <td className="px-4 py-3">
                  <span
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full font-mono text-sm font-bold"
                    style={
                      i < 3
                        ? {
                            color: '#1a1a1a',
                            background: MEDAL_COLORS[i],
                            boxShadow: `0 0 12px ${MEDAL_COLORS[i]}66`,
                          }
                        : { color: 'var(--color-primary)', background: 'rgba(255,255,255,0.06)' }
                    }
                  >
                    {i + 1}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-sm text-white">{r.name}</td>
                <td className="px-4 py-3 font-mono text-sm text-gray-300">+{r.phone}</td>
                <td
                  className="px-4 py-3 text-right font-mono text-sm font-bold"
                  style={{ color: 'var(--color-primary)', textShadow: '0 0 8px var(--color-glow)' }}
                >
                  {r.score}
                </td>
                <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--color-primary)' }}>
                  {formatDuration(r.durationMs)}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-gray-400">{formatTime(r.submittedAt)}</td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => handleDelete(r.id, r.name)}
                    className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
                    title="Удалить"
                  >
                    <Trash2 className="w-4 h-4 text-gray-500" />
                  </button>
                </td>
              </motion.tr>
            ))}
          </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
