import { useEffect, useRef, useState } from 'react';
import SmartImage from '../ui/SmartImage';
import {
  BarChart3, Copy, Link2, Trash2, QrCode, X, Download, Edit3, ExternalLink, Code2, Users, Check,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { STATUS_META, STATUS_ORDER } from './SurveyStatusSelect';
import { isSurveyExpired } from './SurveyList';
import type { Survey, SurveyStatus } from '../../services/surveyApi';
import { formatRuDate } from '../../utils/collageStore';

interface Props {
  survey: Survey;
  onOpen: () => void;
  onEdit: () => void;
  onStats: () => void;
  onSetStatus: (status: SurveyStatus, opensAt?: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onCopyLink: () => void;
  onEmbed: () => void;
}

export default function SurveyCard({
  survey, onOpen, onEdit, onStats, onSetStatus, onDuplicate, onDelete, onCopyLink, onEmbed,
}: Props) {
  const rawStatus: SurveyStatus = survey.status || (survey.isPublic ? 'published' : 'draft');
  const displayStatus: SurveyStatus = rawStatus === 'published' && isSurveyExpired(survey) ? 'completed' : rawStatus;
  const meta = STATUS_META[displayStatus] || STATUS_META.draft;
  const [showQr, setShowQr] = useState(false);
  const [showQrFormats, setShowQrFormats] = useState(false);
  const [openStatus, setOpenStatus] = useState(false);
  const [statusPos, setStatusPos] = useState<{ x: number; y: number } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const statusBtnRef = useRef<HTMLButtonElement>(null);
  const publicUrl = survey.publicSlug ? `${window.location.origin}/opros/${survey.publicSlug}` : '';

  useEffect(() => {
    if (!openStatus) return;
    const close = () => setOpenStatus(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [openStatus]);

  const handleCopyLink = (e: React.MouseEvent) => {
    e.stopPropagation();
    onCopyLink();
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const downloadQr = (format: 'svg' | 'png' | 'jpg') => {
    const svg = document.getElementById(`survey-qr-svg-${survey.id}`);
    if (!svg) return;
    const base = `qr-${survey.publicSlug || 'survey'}`;
    if (format === 'svg') {
      const xml = new XMLSerializer().serializeToString(svg);
      const blob = new Blob([xml], { type: 'image/svg+xml' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${base}.svg`;
      a.click();
      URL.revokeObjectURL(a.href);
    } else {
      const xml = new XMLSerializer().serializeToString(svg);
      const img = new Image();
      const url = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(xml)));
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 512;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, 512, 512);
        ctx.drawImage(img, 0, 0, 512, 512);
        const a = document.createElement('a');
        a.href = c.toDataURL(format === 'jpg' ? 'image/jpeg' : 'image/png', 0.92);
        a.download = `${base}.${format}`;
        a.click();
      };
      img.src = url;
    }
    setShowQrFormats(false);
  };

  return (
    <>
      <div
        onClick={onEdit}
        className={`reg-shell reg-shell-interactive reg-card-tex relative group flex h-full flex-col cursor-pointer ${openStatus ? 'z-30' : ''}`}
      >
        <div className="reg-core flex flex-1 flex-col overflow-hidden">
          {/* Optional cover banner (same as Registrations) */}
          {survey.imageUrl && (
            <div className="relative h-28 w-full overflow-hidden">
              <SmartImage loading="lazy" src={survey.imageUrl} alt="" className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 bg-black/25" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
            </div>
          )}

          {/* Card body */}
          <div className="flex flex-1 flex-col p-5 pb-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-[var(--color-text-primary)] line-clamp-2 break-words transition-colors duration-300 group-hover:text-[var(--color-primary)]">
                  {survey.name}
                </h3>
              </div>

              {/* Type + Status badge (useform FormTypeStatus pattern, NEXUS colors) */}
              <button
                ref={statusBtnRef}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (openStatus) { setOpenStatus(false); return; }
                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  setStatusPos({ x: Math.max(12, Math.min(r.right - 150, window.innerWidth - 170)), y: r.bottom + 6 });
                  setOpenStatus(true);
                }}
                className="flex flex-col items-end gap-1 shrink-0 rounded-lg px-1.5 py-1 -mr-1 -mt-1 transition-colors hover:bg-[color-mix(in_srgb,var(--color-text-primary)_6%,transparent)]"
                title="Нажмите, чтобы сменить статус"
                aria-label="Сменить статус"
              >
                <span
                  className="text-[11px] font-semibold uppercase leading-none tracking-[0.14em]"
                  style={{ color: 'var(--color-primary)' }}
                >
                  Опрос
                </span>
                <span
                  className="text-[11px] font-semibold uppercase leading-none tracking-[0.14em]"
                  style={{ color: meta.color }}
                >
                  {displayStatus === 'published' ? 'Активен' : displayStatus === 'scheduled' ? 'Запланирован' : displayStatus === 'completed' ? 'Завершён' : 'Черновик'}
                </span>
              </button>
            </div>

            {survey.description && (
              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[var(--reg-text-muted)] line-clamp-2 break-words">
                {survey.description}
              </p>
            )}
          </div>

          {/* Footer: meta left + always-visible action buttons right */}
          <div className="px-5 pb-4 pt-2 border-t border-[var(--reg-hairline)] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--reg-text-muted)]">
              <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--color-text-primary)]">
                <Users className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                {survey.responseCount ?? 0} чел.
              </span>
              {survey.questionCount != null && (
                <>
                  <span className="opacity-35">·</span>
                  <span className="font-mono">{survey.questionCount} вопр.</span>
                </>
              )}
              <span className="opacity-35">·</span>
              <span>{survey.isAnonymous ? 'аноним' : 'идент.'}</span>
              {survey.updatedAt && (
                <>
                  <span className="opacity-35">·</span>
                  <span>{formatRuDate(Date.parse(survey.updatedAt) || Date.now())}</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-0.5 flex-wrap -mr-1">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onEdit(); }}
                title="Редактировать"
                aria-label="Редактировать"
                className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onStats(); }}
                title="Статистика"
                aria-label="Статистика"
                className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
              >
                <BarChart3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                title="Скопировать публичную ссылку"
                aria-label="Скопировать публичную ссылку"
                className="flex items-center justify-center h-9 w-9 rounded-lg transition-colors hover:bg-[color-mix(in_srgb,var(--color-primary)_12%,transparent)]"
                style={{ color: copiedLink ? 'var(--color-primary)' : 'var(--reg-text-muted)' }}
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onEmbed(); }}
                title="Код iframe для вставки на другой сайт"
                aria-label="Код iframe для вставки на другой сайт"
                className="flex items-center justify-center h-9 w-9 rounded-lg transition-colors hover:bg-[color-mix(in_srgb,var(--color-primary)_14%,transparent)]"
                style={{ color: 'var(--color-primary)' }}
              >
                <Code2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShowQr(true); }}
                title="QR-код"
                aria-label="QR-код"
                className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
              >
                <QrCode className="w-3.5 h-3.5" />
              </button>
              {survey.publicSlug && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onOpen(); }}
                  title="Открыть публичную страницу"
                  aria-label="Открыть публичную страницу"
                  className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onDuplicate(); }}
                title="Дублировать"
                aria-label="Дублировать"
                className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onDelete(); }}
                title="Удалить"
                aria-label="Удалить"
                className="flex items-center justify-center h-9 w-9 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Status dropdown */}
      {openStatus && statusPos && (
        <div
          className="fixed rounded-xl overflow-hidden"
          style={{
            left: statusPos.x,
            top: statusPos.y,
            zIndex: 300,
            minWidth: 156,
            background: 'var(--color-card)',
            border: '1px solid var(--reg-hairline-strong)',
            boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {STATUS_ORDER.map((st) => (
            <button
              key={st}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpenStatus(false);
                if (rawStatus !== st) onSetStatus(st);
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-white/5 transition-colors"
              style={{ color: STATUS_META[st].color }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: STATUS_META[st].color }} />
              <span className="text-xs font-medium">{STATUS_META[st].label}</span>
            </button>
          ))}
        </div>
      )}

      {/* QR modal — useform design, NEXUS colors */}
      {showQr && (
        <div
          className="reg-scope fixed inset-0 z-[220] flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(8px)' }}
          onClick={(e) => { e.stopPropagation(); setShowQr(false); }}
        >
          <div className="reg-shell w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="reg-core p-6 text-center">
              <div className="flex items-center justify-between mb-3">
                <span className="reg-caption">QR-код опроса</span>
                <div className="flex items-center gap-1 relative">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onCopyLink(); }}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--reg-text-muted)] hover:bg-white/10"
                    aria-label="Скопировать ссылку"
                    title="Скопировать ссылку"
                  >
                    <Copy className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onEmbed(); setShowQr(false); }}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--reg-text-muted)] hover:bg-white/10"
                    aria-label="Код iframe"
                    title="Код iframe"
                  >
                    <Code2 className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setShowQrFormats((v) => !v); }}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--reg-text-muted)] hover:bg-white/10"
                    aria-label="Скачать QR"
                    title="Скачать"
                  >
                    <Download className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                  </button>
                  {showQrFormats && (
                    <div
                      className="absolute top-full right-0 mt-1 flex gap-1 p-1 rounded-xl z-10"
                      style={{ background: 'var(--color-card)', border: '1px solid var(--reg-hairline-strong)' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {(['svg', 'png', 'jpg'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => downloadQr(f)}
                          className="px-2 py-1 rounded-lg font-mono text-[10px] font-bold uppercase hover:bg-white/10"
                          style={{ color: 'var(--color-primary)' }}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowQr(false)}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--reg-text-muted)] hover:bg-white/10"
                    aria-label="Закрыть"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <p className="text-sm font-semibold mb-4" style={{ color: 'var(--color-primary)' }}>{survey.name}</p>
              {publicUrl ? (
                <>
                  <div className="inline-block p-4 bg-white rounded-2xl shadow-lg">
                    <QRCodeSVG value={publicUrl} size={180} id={`survey-qr-svg-${survey.id}`} />
                  </div>
                  <p className="font-mono text-xs text-[var(--reg-text-muted)] mt-4 break-all">{publicUrl}</p>
                </>
              ) : (
                <div className="py-6 space-y-3">
                  <p className="text-xs text-[var(--reg-text-muted)]">Публичный адрес ещё не создан</p>
                  <button
                    type="button"
                    onClick={() => { setShowQr(false); onEmbed(); }}
                    className="reg-btn-primary min-h-[38px] px-4 text-xs"
                  >
                    <Code2 className="w-3.5 h-3.5" /> Создать ссылку и iframe
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
