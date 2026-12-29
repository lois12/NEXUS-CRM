import { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Trophy, Download, Search, Trash2, Users, RefreshCw, Medal, Clock,
  Power, RotateCcw, CalendarClock, ArrowLeft, ExternalLink,
} from 'lucide-react';
import { ny2027Api } from '../../services/api';
import { showToast } from '../ui/NexusModal';
import { setCached } from '../../utils/pageCache';

export interface Ny2027Result {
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

type RankedNy2027Result = Ny2027Result & { rank: number };

export interface Ny2027Settings {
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

function formatTimeShort(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  }).replace(',', '');
}

function maskPhone(phone: string): string {
  const p = String(phone || '');
  return p.length > 4 ? p.slice(0, -4) + '****' : '****';
}

function formatPhone(phone?: string | null): string {
  const p = String(phone || '').trim();
  if (!p) return '—';
  return p.startsWith('+') ? p : '+' + p;
}

/* ───── праздничный PDF-протокол (canvas → jpeg → pdf-lib) ───── */

const PDF_W = 1240;
const PDF_H = 1754;
const ROWS_PER_PAGE = 17;

function drawProtocolPage(
  masked: boolean,
  rows: RankedNy2027Result[],
  pageNum: number,
  pageTotal: number,
  startRank: number
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = PDF_W;
  c.height = PDF_H;
  const ctx = c.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, PDF_H);
  bg.addColorStop(0, '#2b0d14');
  bg.addColorStop(0.45, '#7c1f12');
  bg.addColorStop(1, '#c2540c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, PDF_W, PDF_H);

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

  ctx.font = '86px serif';
  ctx.fillText('🍊', 60, 168);
  ctx.fillText('🍊', PDF_W - 150, 168);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd97a';
  ctx.font = 'bold 46px Georgia, "Times New Roman", serif';
  ctx.fillText('Мандариновая бойня', PDF_W / 2, 240);
  ctx.fillStyle = 'rgba(255,240,220,.92)';
  ctx.font = '26px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Итоговый протокол · visit-norilsk.ru · ' + new Date().toLocaleDateString('ru-RU'), PDF_W / 2, 286);
  ctx.strokeStyle = 'rgba(255,213,120,.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(220, 318);
  ctx.lineTo(PDF_W - 220, 318);
  ctx.stroke();

  const panelX = 64;
  const panelY = 360;
  const panelW = PDF_W - 128;
  const headH = 62;
  const rowH = 72;
  const panelH = headH + rows.length * rowH + 26;
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  roundRect(ctx, panelX, panelY, panelW, panelH, 26);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,.10)';
  roundRect(ctx, panelX, panelY, panelW, headH, 26);
  ctx.fill();

  const colRank = panelX + 52;
  const colName = panelX + 112;
  const nameW = 280;
  const colPhone = panelX + 426;
  const colScoreR = panelX + 766;
  const colTimeR = panelX + 921;
  const colSentR = panelX + panelW - 28;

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

  const medals = ['#ffd54f', '#d7d7d7', '#d7a86e'];
  rows.forEach((r, i) => {
    const y = panelY + headH + i * rowH;
    const rank = r.rank ?? (startRank + i + 1);
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,.05)';
      roundRect(ctx, panelX + 10, y + 4, panelW - 20, rowH - 8, 14);
      ctx.fill();
    }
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
    ctx.fillText(masked ? maskPhone(r.phone) : formatPhone(r.phone), colPhone, y + rowH / 2 + 8);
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

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,240,220,.75)';
  ctx.font = '20px "Segoe UI", Arial, sans-serif';
  const foot = 'NEXUS CRM · visit-norilsk.ru · страница ' + pageNum + ' из ' + pageTotal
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
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

interface MandarinsResultsViewProps {
  results: Ny2027Result[];
  settings: Ny2027Settings | null;
  onResultsChange: (rows: Ny2027Result[]) => void;
  onSettingsChange: (settings: Ny2027Settings) => void;
  onRefresh: () => Promise<void>;
  onBackToActivities: () => void;
}

export default function MandarinsResultsView({
  results,
  settings,
  onResultsChange,
  onSettingsChange,
  onRefresh,
  onBackToActivities,
}: MandarinsResultsViewProps) {
  const [search, setSearch] = useState('');
  const [startInput, setStartInput] = useState(() => settings ? toLocalInput(settings.startsAt) : '');
  const [endInput, setEndInput] = useState(() => settings ? toLocalInput(settings.endsAt) : '');
  const [totalInput, setTotalInput] = useState(() => settings?.total != null ? String(settings.total) : '');
  const [flagInput, setFlagInput] = useState(() => settings?.flagMinutes != null ? String(settings.flagMinutes) : '');
  const [enabledFlag, setEnabledFlag] = useState(() => settings ? !!settings.enabled : true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [decorCfg, setDecorCfg] = useState<Record<string, boolean>>(() => ({
    enabled: true, gifts: true, tree: true, stars: true, bells: true, balls: true,
    ...(settings?.decor && typeof settings.decor === 'object' ? settings.decor : {}),
  }));

  // Keep form inputs synced when settings refresh from server (e.g. restart / manual refresh)
  useEffect(() => {
    if (!settings) return;
    setEnabledFlag(!!settings.enabled);
    setStartInput(toLocalInput(settings.startsAt));
    setEndInput(toLocalInput(settings.endsAt));
    setTotalInput(settings.total != null && (settings.total as any) !== '' ? String(settings.total) : '');
    setFlagInput(settings.flagMinutes != null && (settings.flagMinutes as any) !== '' ? String(settings.flagMinutes) : '');
    if (settings.decor && typeof settings.decor === 'object') {
      setDecorCfg((prev) => ({ ...prev, ...settings.decor }));
    }
  }, [settings]);

  const handleRefreshClick = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const applySavedSettings = (next: Ny2027Settings) => {
    onSettingsChange(next);
    setCached('ny2027:settings', next);
    setEnabledFlag(!!next.enabled);
    setStartInput(toLocalInput(next.startsAt));
    setEndInput(toLocalInput(next.endsAt));
    setTotalInput(next.total != null && (next.total as any) !== '' ? String(next.total) : '');
    setFlagInput(next.flagMinutes != null && (next.flagMinutes as any) !== '' ? String(next.flagMinutes) : '');
    if (next.decor && typeof next.decor === 'object') {
      setDecorCfg((prev) => ({ ...prev, ...next.decor }));
    }
  };

  const parseLocalIso = (val: string): string | null => {
    if (!val) return null;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };

  const handleSaveSettings = async () => {
    if (startInput && Number.isNaN(new Date(startInput).getTime())) {
      showToast('Некорректная дата начала', 'error');
      return;
    }
    if (endInput && Number.isNaN(new Date(endInput).getTime())) {
      showToast('Некорректная дата окончания', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await ny2027Api.saveSettings({
        enabled: enabledFlag,
        startsAt: parseLocalIso(startInput),
        endsAt: parseLocalIso(endInput),
        decor: decorCfg,
        total: totalInput === '' ? null : Number(totalInput),
        flagMinutes: flagInput === '' ? null : Number(flagInput),
      });
      if (res?.success && res.data) {
        applySavedSettings(res.data);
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
        await onRefresh();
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
        onResultsChange([]);
        setCached('ny2027:results', []);
      }
    } catch {
      showToast('Ошибка очистки', 'error');
    }
  };

  const rankedResults = useMemo<RankedNy2027Result[]>(
    () => results.map((r, i) => ({ ...r, rank: i + 1 })),
    [results],
  );

  const filtered = useMemo(() => {
    if (!search) return rankedResults;
    const q = search.toLowerCase();
    return rankedResults.filter((r) => r.name.toLowerCase().includes(q) || r.phone.includes(q));
  }, [rankedResults, search]);

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Удалить результат «${name}»?`)) return;
    try {
      const res = await ny2027Api.deleteResult(id);
      if (res?.success) {
        const next = results.filter((r) => r.id !== id);
        onResultsChange(next);
        setCached('ny2027:results', next);
        showToast('Результат удалён', 'success');
      }
    } catch {
      showToast('Ошибка удаления', 'error');
    }
  };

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
      a.download = masked ? 'mandarins-results-private.pdf' : 'mandarins-results-full.pdf';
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
      ...filtered.map((r) => [
        String(r.rank), r.name, maskPhone(r.phone), String(r.score),
        formatDuration(r.durationMs), formatTime(r.submittedAt), r.flag || '',
      ]),
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mandarins-results.csv';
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

  return (
    <div className="space-y-5 reg-fade-up reg-fade-1">
      {/* Activity sub-header */}
      <div className="reg-shell reg-scope">
        <div className="reg-core p-4 sm:p-6 space-y-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start sm:items-center gap-3.5">
              <button
                type="button"
                onClick={onBackToActivities}
                className="reg-btn-outline h-10 w-10 !p-0 shrink-0"
                title="Назад к активностям"
                aria-label="Назад к активностям"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl overflow-hidden"
                style={{
                  background: 'linear-gradient(145deg, rgba(249,115,22,0.22), rgba(234,88,12,0.08))',
                  border: '1px solid rgba(249,115,22,0.32)',
                }}
              >
                <img src="/mandarins-bag.png" alt="" className="h-10 w-10 object-contain" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span
                    className="reg-badge reg-cut-xs"
                    style={{
                      color: '#fb923c',
                      background: 'rgba(249, 115, 22, 0.13)',
                      borderColor: 'rgba(249, 115, 22, 0.32)',
                    }}
                  >
                    visit-norilsk.ru · NY2027
                  </span>
                  <span className="text-xs text-[var(--reg-text-muted)]">
                    {results.length} записей · сортировка: мандарины ↓, время ↑
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[var(--color-text-primary)]">
                  Мандариновая бойня — результаты
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRefreshClick}
                disabled={refreshing}
                className="reg-btn-outline min-h-[40px] px-3.5 text-xs disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Обновить
              </button>
              <button
                type="button"
                onClick={() => exportPdf(true)}
                disabled={exporting || !filtered.length}
                className="reg-btn-primary min-h-[40px] px-3.5 text-xs disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" /> PDF · скрытые
              </button>
              <button
                type="button"
                onClick={() => exportPdf(false)}
                disabled={exporting || !filtered.length}
                className="reg-btn-outline min-h-[40px] px-3.5 text-xs disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" /> PDF · полные
              </button>
              <button
                type="button"
                onClick={handleExport}
                disabled={!filtered.length}
                className="reg-btn-outline min-h-[40px] px-3.5 text-xs disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Game management panel */}
      <div className="reg-card reg-scope p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Power className="w-6 h-6" style={{ color: settings?.active ? 'var(--color-primary)' : '#6b7280' }} />
            <div>
              <div className="reg-caption">Управление игрой</div>
              <div className="text-sm font-semibold mt-0.5" style={{ color: settings?.active ? 'var(--color-primary)' : 'var(--reg-text-soft)' }}>
                {settings ? (settings.active ? 'Активно — мандарины на сайте' : 'Выключено — мандаринов нет') : 'Загрузка…'}
                {settings ? ` · раунд ${settings.round}` : ''}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveSettings}
              disabled={saving}
              className="reg-btn-primary min-h-[40px] px-4 text-xs disabled:opacity-50"
            >
              <CalendarClock className="w-3.5 h-3.5" /> {saving ? 'Сохранение…' : 'Сохранить'}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="reg-btn-outline min-h-[40px] px-3.5 text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Перезапустить
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              className="reg-btn-outline min-h-[40px] px-3.5 text-xs hover:!border-red-400/50 hover:!text-red-400"
            >
              <Trash2 className="w-3.5 h-3.5" /> Очистить результаты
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
            <span className="text-xs font-medium text-[var(--color-text-primary)]">МАНДАРИНЫ ВКЛЮЧЕНЫ</span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="reg-caption">Включить с</span>
            <input
              type="datetime-local"
              value={startInput}
              onChange={(e) => setStartInput(e.target.value)}
              className="reg-field !min-h-[40px] text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="reg-caption">Выключить (до)</span>
            <input
              type="datetime-local"
              value={endInput}
              onChange={(e) => setEndInput(e.target.value)}
              className="reg-field !min-h-[40px] text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="reg-caption">Всего мандаринов</span>
            <input
              type="number"
              min={1}
              max={100000}
              placeholder="2027"
              value={totalInput}
              onChange={(e) => setTotalInput(e.target.value.replace(/[^\d]/g, ''))}
              className="reg-field !min-h-[40px] text-sm font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="reg-caption">Подозрительно быстрее (мин)</span>
            <input
              type="number"
              min={1}
              max={1440}
              placeholder="30"
              value={flagInput}
              onChange={(e) => setFlagInput(e.target.value.replace(/[^\d]/g, ''))}
              className="reg-field !min-h-[40px] text-sm font-mono"
            />
          </label>
        </div>

        {/* New Year decor */}
        <div className="border-t border-[var(--reg-hairline)] pt-4 space-y-2.5">
          <div className="reg-caption">Новогодний декор · не кликается, работает отдельно от игры</div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={decorCfg.enabled !== false}
                onChange={(e) => setDecorCfg({ ...decorCfg, enabled: e.target.checked })}
                className="w-4 h-4"
              />
              <span className="text-xs font-bold text-[var(--color-text-primary)]">ВСЕ ЭФФЕКТЫ</span>
            </label>
            {DECOR_ITEMS.map((it) => (
              <label key={it.key} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={decorCfg[it.key] !== false}
                  onChange={(e) => setDecorCfg({ ...decorCfg, [it.key]: e.target.checked })}
                  className="w-4 h-4"
                />
                <span className="text-xs text-[var(--reg-text-soft)]">{it.label}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="text-xs leading-relaxed text-[var(--reg-text-muted)]">
          Рубильник «Мандарины включены» — главный: выключен → игры нет вообще ·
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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {[
          { icon: Users, label: 'Участников', value: String(results.length) },
          { icon: Medal, label: 'Рекорд', value: `${maxScore} 🍊` },
          { icon: Clock, label: 'Средний счёт', value: `${avgScore} 🍊` },
        ].map((s) => (
          <div key={s.label} className="reg-card reg-scope px-5 py-4 flex items-center gap-4">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-xl shrink-0"
              style={{
                background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                border: '1px solid color-mix(in srgb, var(--color-primary) 22%, transparent)',
              }}
            >
              <s.icon className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
            </div>
            <div>
              <div className="reg-caption">{s.label}</div>
              <div className="font-mono text-xl font-bold tabular-nums text-[var(--color-text-primary)] mt-0.5">
                {s.value}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="reg-card reg-scope px-4 py-2.5 flex items-center gap-3">
        <Search className="w-4 h-4 text-[var(--reg-text-muted)] shrink-0" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по имени или телефону…"
          className="flex-1 bg-transparent outline-none text-sm text-[var(--color-text-primary)] placeholder:text-[var(--reg-text-muted)]"
        />
      </div>

      {/* Leaderboard */}
      <div className="reg-card reg-scope overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead>
              <tr className="text-left border-b border-[var(--reg-hairline)]">
                <th className="px-4 py-3.5 reg-caption w-16">Место</th>
                <th className="px-4 py-3.5 reg-caption">Имя</th>
                <th className="px-4 py-3.5 reg-caption">Телефон</th>
                <th className="px-4 py-3.5 reg-caption text-right">Мандарины</th>
                <th className="px-4 py-3.5 reg-caption">Время сбора</th>
                <th className="px-4 py-3.5 reg-caption">Время отправки</th>
                <th className="px-4 py-3.5 w-12" />
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-[var(--reg-text-muted)]">
                    {search ? 'Ничего не найдено' : 'Пока никто не записал результат'}
                  </td>
                </tr>
              )}
              {filtered.map((r, i) => {
                const medalIdx = r.rank - 1;
                return (
                <motion.tr
                  key={r.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: Math.min(i * 0.02, 0.35) }}
                  className="border-b border-[var(--reg-hairline)] last:border-0 hover:bg-[color-mix(in_srgb,var(--color-text-primary)_4%,transparent)] transition-colors"
                >
                  <td className="px-4 py-3">
                    <span
                      className="inline-flex items-center justify-center w-7 h-7 rounded-full font-mono text-sm font-bold"
                      style={
                        medalIdx >= 0 && medalIdx < 3
                          ? {
                              color: '#1a1a1a',
                              background: MEDAL_COLORS[medalIdx],
                              boxShadow: `0 0 12px ${MEDAL_COLORS[medalIdx]}66`,
                            }
                          : {
                              color: 'var(--color-text-primary)',
                              background: 'var(--reg-inset-bg)',
                              border: '1px solid var(--reg-hairline)',
                            }
                      }
                    >
                      {r.rank}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm font-medium text-[var(--color-text-primary)]">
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
                  <td className="px-4 py-3 font-mono text-sm text-[var(--reg-text-soft)]">{formatPhone(r.phone)}</td>
                  <td
                    className="px-4 py-3 text-right font-mono text-sm font-bold tabular-nums"
                    style={{ color: '#fb923c' }}
                  >
                    {r.score}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--color-primary)' }}>
                    {formatDuration(r.durationMs)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--reg-text-muted)]">{formatTime(r.submittedAt)}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleDelete(r.id, r.name)}
                      className="p-1.5 rounded-lg text-[var(--reg-text-muted)] hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      title="Удалить"
                      aria-label={`Удалить результат ${r.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </motion.tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-[var(--reg-text-muted)] px-1">
        <span className="inline-flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
          Активность «Мандариновая бойня» на сайте visit-norilsk.ru
        </span>
        <a
          href="https://visit-norilsk.ru"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 hover:underline"
          style={{ color: 'var(--color-primary)' }}
        >
          <ExternalLink className="w-3 h-3" />
          visit-norilsk.ru
        </a>
      </div>
    </div>
  );
}
