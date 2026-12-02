import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Trophy, Download, Search, Trash2, Users, RefreshCw, Medal, Clock } from 'lucide-react';
import { ny2027Api } from '../services/api';
import { showToast } from '../components/ui/NexusModal';

interface Ny2027Result {
  id: string;
  name: string;
  phone: string;
  score: number;
  submittedAt: string;
}

const MEDAL_COLORS = ['#ffd54f', '#cfd8dc', '#d7a86e'];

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

  useEffect(() => { refresh(); }, [refresh]);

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
      ['Место', 'Имя', 'Телефон', 'Мандарины', 'Время отправки'],
      ...filtered.map((r, i) => [
        String(i + 1), r.name, r.phone, String(r.score), formatTime(r.submittedAt),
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
              <th className="text-left px-4 py-3">ВРЕМЯ ОТПРАВКИ</th>
              <th className="px-4 py-3 w-12" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center font-mono text-sm text-gray-500">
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
