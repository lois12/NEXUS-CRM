import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Trophy, Download, Search, Trash2, Users, RefreshCw, Medal, Clock, Power, RotateCcw, CalendarClock } from 'lucide-react';
import { ny2027Api } from '../services/api';
import { showToast } from '../components/ui/NexusModal';
import { getCached, hasCached, setCached } from '../utils/pageCache';

interface Ny2027Result {
  id: string;
  name: string;
  phone: string;
  score: number;
  submittedAt: string;
  durationMs: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  flag?: string | null;
}

interface Ny2027Settings {
  enabled: boolean;
  startsAt: string | null;
  endsAt: string | null;
  round: number;
  active: boolean;
  total?: number | null;
  decor?: Record<string, boolean> | null;
  flagMinutes?: number | null;
}

const MEDAL_COLORS = ['#ffd54f', '#cfd8dc', '#d7a86e'];

const DECOR_ITEMS: Array<{ key: string; label: string }> = [
  { key: 'gifts', label: 'Подарки · 6 летают' },
  { key: 'tree', label: 'Ёлочка в углу' },
  { key: 'stars', label: 'Звёзды · 6 летают' },
  { key: 'bells', label: 'Колокольчики · 6 летают' },
  { key: 'balls', label: 'Игрушки в хедере · 5' },
];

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

/** короткий формат для PDF: «02.12 14:33» */
function formatTimeShort(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  }).replace(',', '');
}

/** последних 4 цифры номера скрываем */
function maskPhone(phone: string): string {
  const p = String(phone || '');
  return p.length > 4 ? p.slice(0, -4) + '****' : '****';
}

/* ───── праздничный PDF-протокол (canvas → jpeg → pdf-lib) ───── */

const PDF_W = 1240;
const PDF_H = 1754;
const ROWS_PER_PAGE = 17;

function drawProtocolPage(
  masked: boolean,
  rows: Ny2027Result[],
  pageNum: number,
  pageTotal: number,
  startRank: number
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = PDF_W;
  c.height = PDF_H;
  const ctx = c.getContext('2d')!;

  // фон: зимняя ночь → мандариновый закат
  const bg = ctx.createLinearGradient(0, 0, 0, PDF_H);
  bg.addColorStop(0, '#2b0d14');
  bg.addColorStop(0.45, '#7c1f12');
  bg.addColorStop(1, '#c2540c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, PDF_W, PDF_H);

  // снег
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * PDF_W;
    const y = Math.random() * PDF_H;
    const r = 1 + Math.random() * 3.4;
    ctx.globalAlpha = 0.12 + Math.random() * 0.5;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // гирлянда сверху
  const garland = (y0: number, amp: number, color: string) => {
    ctx.strokeStyle = 'rgba(255,215,120,.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = 0; x <= PDF_W; x += 20) {
      const y = y0 + Math.sin(x / 110) * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    for (let x = 30; x < PDF_W; x += 68) {
      const y = y0 + Math.sin(x / 110) * amp;
      ctx.beginPath();
      ctx.arc(x, y + 12, 9, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 3, y + 8, 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fill();
    }
  };
  garland(64, 26, '#e53935');
  garland(112, 22, '#ffd54f');

  // угловые мандарины
  ctx.font = '86px serif';
  ctx.fillText('🍊', 60, 168);
  ctx.fillText('🍊', PDF_W - 150, 168);

  // заголовок
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd97a';
  ctx.font = 'bold 46px Georgia, "Times New Roman", serif';
  ctx.fillText('Новогодняя охота за мандаринами', PDF_W / 2, 240);
  ctx.fillStyle = 'rgba(255,240,220,.92)';
  ctx.font = '26px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Итоговый протокол · ' + new Date().toLocaleDateString('ru-RU'), PDF_W / 2, 286);
  ctx.strokeStyle = 'rgba(255,213,120,.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(220, 318);
  ctx.lineTo(PDF_W - 220, 318);
  ctx.stroke();

  // таблица
  const panelX = 64;
  const panelY = 360;
  const panelW = PDF_W - 128;
  const headH = 62;
  const rowH = 72;
  const panelH = headH + rows.length * rowH + 26;
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  roundRect(ctx, panelX, panelY, panelW, panelH, 26);
  ctx.fill();

  // шапка таблицы
  ctx.fillStyle = 'rgba(255,255,255,.10)';
  roundRect(ctx, panelX, panelY, panelW, headH, 26);
  ctx.fill();
  // колонки: имя слева, числа и время — по правому краю, чтобы не слипались
  var colRank = panelX + 52;
  var colName = panelX + 112;
  var nameW = 280;
  var colPhone = panelX + 426;
  var colScoreR = panelX + 766;   // мандарины (правый край)
  var colTimeR = panelX + 921;    // время сбора (правый край)
  var colSentR = panelX + panelW - 28; // отправлено (правый край)

  ctx.fillStyle = '#ffd97a';
  ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('#', colRank, panelY + 40);
  ctx.fillText('Имя', colName, panelY + 40);
  ctx.fillText('Телефон', colPhone, panelY + 40);
  ctx.textAlign = 'right';
  ctx.fillText('Мандарины', colScoreR, panelY + 40);
  ctx.fillText('Время сбора', colTimeR, panelY + 40);
  ctx.fillText('Отправлено', colSentR, panelY + 40);
  ctx.textAlign = 'left';

  // строки
  const medals = ['#ffd54f', '#d7d7d7', '#d7a86e'];
  rows.forEach((r, i) => {
    const y = panelY + headH + i * rowH;
    const rank = startRank + i + 1;
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,.05)';
      roundRect(ctx, panelX + 10, y + 4, panelW - 20, rowH - 8, 14);
      ctx.fill();
    }
    // место-медаль
    ctx.beginPath();
    ctx.arc(colRank + 12, y + rowH / 2, 21, 0, Math.PI * 2);
    ctx.fillStyle = rank <= 3 ? medals[rank - 1] : 'rgba(255,255,255,.14)';
    ctx.fill();
    ctx.fillStyle = rank <= 3 ? '#5d2c00' : '#ffe9cf';
    ctx.font = 'bold 21px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(rank), colRank + 12, y + rowH / 2 + 8);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#fff';
    ctx.font = '23px "Segoe UI", Arial, sans-serif';
    ctx.fillText(clip(ctx, (r.flag ? '⚠ ' : '') + r.name, nameW), colName, y + rowH / 2 + 8);
    ctx.fillStyle = '#ffd97a';
    ctx.font = '21px "Segoe UI", Arial, sans-serif';
    ctx.fillText(masked ? maskPhone(r.phone) : '+' + r.phone, colPhone, y + rowH / 2 + 8);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 23px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(r.score), colScoreR, y + rowH / 2 + 8);
    ctx.fillStyle = 'rgba(255,240,220,.95)';
    ctx.font = '20px "Segoe UI", Arial, sans-serif';
    ctx.fillText(formatDuration(r.durationMs), colTimeR, y + rowH / 2 + 8);
    ctx.font = '19px "Segoe UI", Arial, sans-serif';
    ctx.fillText(formatTimeShort(r.submittedAt), colSentR, y + rowH / 2 + 8);
    ctx.textAlign = 'left';
  });

  // подвал
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,240,220,.75)';
  ctx.font = '20px "Segoe UI", Arial, sans-serif';
  const foot = 'NEXUS CRM · страница ' + pageNum + ' из ' + pageTotal
    + (masked ? ' · последние 4 цифры номеров скрыты' : '');
  ctx.fillText(foot, PDF_W / 2, PDF_H - 52);
  ctx.font = '42px serif';
  ctx.fillText('❄  🎄  🍊  🎄  ❄', PDF_W / 2, PDF_H - 120);

  return c;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function clip(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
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
  const cachedResults = getCached<Ny2027Result[]>('ny2027:results');
  const cachedSettings = getCached<Ny2027Settings>('ny2027:settings');
  const [results, setResults] = useState<Ny2027Result[]>(() => cachedResults ?? []);
  const [isLoading, setIsLoading] = useState(() => !hasCached('ny2027:results'));
  const [search, setSearch] = useState('');
  const [settings, setSettings] = useState<Ny2027Settings | null>(() => cachedSettings ?? null);
  const [startInput, setStartInput] = useState(() => cachedSettings ? toLocalInput(cachedSettings.startsAt) : '');
  const [endInput, setEndInput] = useState(() => cachedSettings ? toLocalInput(cachedSettings.endsAt) : '');
  const [totalInput, setTotalInput] = useState(() => cachedSettings?.total != null ? String(cachedSettings.total) : '');
  const [flagInput, setFlagInput] = useState(() => cachedSettings?.flagMinutes != null ? String(cachedSettings.flagMinutes) : '');
  const [enabledFlag, setEnabledFlag] = useState(() => cachedSettings ? !!cachedSettings.enabled : true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [decorCfg, setDecorCfg] = useState<Record<string, boolean>>(() => ({
    enabled: true, gifts: true, tree: true, stars: true, bells: true, balls: true,
    ...(cachedSettings?.decor && typeof cachedSettings.decor === 'object' ? cachedSettings.decor : {}),
  }));

  const refresh = useCallback(async () => {
    try {
      const res = await ny2027Api.getResults();
      if (res?.success) {
        const rows = res.data || [];
        setResults(rows);
        setCached('ny2027:results', rows);
      }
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
        setCached('ny2027:settings', res.data);
        setEnabledFlag(!!res.data.enabled);
        setStartInput(toLocalInput(res.data.startsAt));
        setEndInput(toLocalInput(res.data.endsAt));
        setTotalInput(res.data.total != null && res.data.total !== '' ? String(res.data.total) : '');
        setFlagInput(res.data.flagMinutes != null && res.data.flagMinutes !== '' ? String(res.data.flagMinutes) : '');
        if (res.data.decor && typeof res.data.decor === 'object') {
          setDecorCfg((prev) => ({ ...prev, ...res.data.decor }));
        }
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
        decor: decorCfg,
        total: totalInput === '' ? null : Number(totalInput),
        flagMinutes: flagInput === '' ? null : Number(flagInput),
      });
      if (res?.success) {
        setSettings(res.data);
        setCached('ny2027:settings', res.data);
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

  /** Праздничный PDF-протокол: masked — последние 4 цифры номеров скрыты */
  const exportPdf = async (masked: boolean) => {
    if (!filtered.length || exporting) return;
    setExporting(true);
    try {
      const { PDFDocument } = await import('pdf-lib');
      const pages = Math.ceil(filtered.length / ROWS_PER_PAGE);
      const pdf = await PDFDocument.create();
      const PW = 595.28;
      const PH = 841.89;
      for (let p = 0; p < pages; p++) {
        const rows = filtered.slice(p * ROWS_PER_PAGE, (p + 1) * ROWS_PER_PAGE);
        const canvas = drawProtocolPage(masked, rows, p + 1, pages, p * ROWS_PER_PAGE);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        const bytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (ch) => ch.charCodeAt(0));
        const img = await pdf.embedJpg(bytes);
        const page = pdf.addPage([PW, PH]);
        page.drawImage(img, { x: 0, y: 0, width: PW, height: PH });
      }
      const out = await pdf.save();
      const blob = new Blob([out as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = masked ? 'ny2027-results-private.pdf' : 'ny2027-results-full.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(masked ? 'PDF со скрытыми номерами готов' : 'PDF с полными номерами готов', 'success');
    } catch {
      showToast('Ошибка формирования PDF', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleExport = () => {
    const rows = [
      ['Место', 'Имя', 'Телефон', 'Мандарины', 'Время сбора', 'Время отправки', 'Пометка'],
      ...filtered.map((r, i) => [
        String(i + 1), r.name, maskPhone(r.phone), String(r.score),
        formatDuration(r.durationMs), formatTime(r.submittedAt), r.flag || '',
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
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => { setIsLoading(true); refresh(); }}
            className="flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs glass hover:bg-white/10 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" /> ОБНОВИТЬ
          </button>
          <button
            onClick={() => exportPdf(true)}
            disabled={exporting || !filtered.length}
            className="flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs transition-colors disabled:opacity-50"
            style={{ background: 'linear-gradient(145deg, var(--color-primary), var(--color-accent))', color: '#1a1a1a' }}
          >
            <Download className="w-3.5 h-3.5" /> PDF · НОМЕРА СКРЫТЫ
          </button>
          <button
            onClick={() => exportPdf(false)}
            disabled={exporting || !filtered.length}
            className="flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs glass hover:bg-white/10 transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> PDF · ПОЛНЫЕ НОМЕРА
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs glass hover:bg-white/10 transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> CSV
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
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
          <label className="flex flex-col gap-1">
            <span className="font-mono text-xs text-gray-400">ВСЕГО МАНДАРИНОВ</span>
            <input
              type="number"
              min={1}
              max={100000}
              placeholder="2027"
              value={totalInput}
              onChange={(e) => setTotalInput(e.target.value.replace(/[^\d]/g, ''))}
              className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 font-mono text-sm text-white outline-none focus:border-white/30"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-xs text-gray-400">ПОДОЗРИТЕЛЬНО БЫСТРЕЕ (МИН)</span>
            <input
              type="number"
              min={1}
              max={1440}
              placeholder="30"
              value={flagInput}
              onChange={(e) => setFlagInput(e.target.value.replace(/[^\d]/g, ''))}
              className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 font-mono text-sm text-white outline-none focus:border-white/30"
            />
          </label>
        </div>

        {/* Новогодний декор */}
        <div className="border-t border-white/10 pt-4 space-y-2">
          <div className="font-mono text-xs text-gray-400">НОВОГОДНИЙ ДЕКОР · не кликается, работает отдельно от игры</div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={decorCfg.enabled !== false}
                onChange={(e) => setDecorCfg({ ...decorCfg, enabled: e.target.checked })}
                className="w-4 h-4"
              />
              <span className="font-mono text-xs font-bold text-white">ВСЕ ЭФФЕКТЫ</span>
            </label>
            {DECOR_ITEMS.map((it) => (
              <label key={it.key} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={decorCfg[it.key] !== false}
                  onChange={(e) => setDecorCfg({ ...decorCfg, [it.key]: e.target.checked })}
                  className="w-4 h-4"
                />
                <span className="font-mono text-xs text-gray-300">{it.label}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="font-mono text-xs text-gray-500">
          // рубильник «Мандарины включены» — главный: выключен → игры нет вообще ·
          включён без дат → игра идёт всегда · включён с датами → игра идёт строго в окне
          и выключается после финиша · декор: каждый эффект работает по своей галочке,
          «Все эффекты» — просто массовое вкл/выкл · количество мандаринов делится
          поровну между всеми страницами сайта, кроме списка исключений ·
          пустое поле = стандартные 2027 · строки с полным сбором быстрее порога
          (или счётом больше лимита) помечаются ⚡ — проверяйте их глазами перед
          вручением призов · «перезапустить» сбрасывает прогресс всех
          игроков (новый раунд) · «очистить» удаляет таблицу, чтобы игроки записались заново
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
                <td className="px-4 py-3 font-mono text-sm text-white">
                  {r.name}
                  {r.flag && (
                    <span
                      title={r.flag}
                      className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded font-mono text-[10px] font-bold whitespace-nowrap"
                      style={{ background: 'rgba(255,170,60,.18)', color: '#ffb74d', border: '1px solid rgba(255,170,60,.4)' }}
                    >
                      ⚡ {r.flag}
                    </span>
                  )}
                </td>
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
