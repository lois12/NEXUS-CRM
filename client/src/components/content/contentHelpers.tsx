import { useState, useRef, useEffect } from 'react';
import { Globe, FileText, Timer, Send, Check, ChevronDown } from 'lucide-react';
import type { ContentPost, SocialPlatform, ContentStatus } from '../../types';

export const POST_DND_MIME = 'application/x-nexus-post-id';

export const TelegramIcon = ({ className = 'w-3.5 h-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
  </svg>
);

export const VkIcon = ({ className = 'w-3.5 h-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M12.785 16.241s.288-.032.436-.194c.136-.148.132-.427.132-.427s-.02-1.304.587-1.496c.597-.189 1.362 1.26 2.174 1.817.613.42 1.079.328 1.079.328l2.172-.03s1.136-.07.598-.964c-.044-.073-.314-.659-1.618-1.866-1.365-1.266-1.182-1.06.462-3.246.999-1.328 1.398-2.143 1.272-2.492-.121-.336-.866-.248-.866-.248l-2.446.015s-.182-.025-.316.056c-.131.079-.216.263-.216.263s-.388 1.032-.905 1.91c-1.092 1.853-1.528 1.954-1.704 1.838-.415-.272-.312-1.093-.312-1.672 0-1.822.276-2.58-.538-2.775-.27-.065-.469-.108-1.157-.114-.884-.008-1.633.003-2.058.21-.284.139-.502.448-.368.467.162.024.531.1.728.364.254.342.245 1.112.245 1.112s.147 2.12-.341 2.388c-.334.184-.793-.19-1.782-1.905-.504-.876-.886-1.845-.886-1.845s-.073-.18-.204-.277c-.159-.117-.38-.154-.38-.154l-2.327.015s-.35.01-.479.162c-.115.135-.01.413-.01.413s1.82 4.257 3.877 6.405c1.888 1.966 4.033 1.84 4.033 1.84h.976z" />
  </svg>
);

export const MaxIcon = ({ className = 'w-3.5 h-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M3 5h4l3 7.5L13 5h4v14h-3.5V10.5L10 19H8.5L5 10.5V19H3V5z" />
    <path d="M17 5h4l2 6 2-6h4v14h-3.5v-8L23 19h-2l-2.5-8v8H17V5z" />
  </svg>
);

export interface PlatformMeta {
  icon: React.ReactNode;
  label: string;
  shortLabel: string;
  color: string;
  gradient: string;
}

export const PLATFORM_CONFIG: Record<SocialPlatform, PlatformMeta> = {
  telegram: {
    icon: <TelegramIcon />,
    label: 'Telegram',
    shortLabel: 'ТГ',
    color: '#0088cc',
    gradient: 'linear-gradient(135deg, #0088cc, #00aaff)',
  },
  vk: {
    icon: <VkIcon />,
    label: 'VK',
    shortLabel: 'VK',
    color: '#0077ff',
    gradient: 'linear-gradient(135deg, #0077ff, #4499ff)',
  },
  site: {
    icon: <Globe className="w-3.5 h-3.5" />,
    label: 'Web',
    shortLabel: 'Web',
    color: '#10b981',
    gradient: 'linear-gradient(135deg, #10b981, #059669)',
  },
  max: {
    icon: <MaxIcon />,
    label: 'MAX',
    shortLabel: 'MAX',
    color: '#f97316',
    gradient: 'linear-gradient(135deg, #f97316, #fb923c)',
  },
};

export interface StatusMeta {
  label: string;
  shortLabel: string;
  color: string;
  icon: React.ReactNode;
}

export const STATUS_CONFIG: Record<string, StatusMeta> = {
  черновик: { label: 'Черновик', shortLabel: 'Черн.', color: '#8b8fa3', icon: <FileText className="w-3 h-3" /> },
  запланирован: { label: 'Запланирован', shortLabel: 'План', color: '#00b4d8', icon: <Timer className="w-3 h-3" /> },
  опубликован: { label: 'Опубликован', shortLabel: 'Опубл.', color: '#16a34a', icon: <Send className="w-3 h-3" /> },
  на_доработку: { label: 'Доработка', shortLabel: 'Дораб.', color: '#eab308', icon: <Timer className="w-3 h-3" /> },
  согласован: { label: 'Согласован', shortLabel: 'Согл.', color: '#00d4ff', icon: <Timer className="w-3 h-3" /> },
  утверждён: { label: 'Утверждён', shortLabel: 'Утв.', color: '#a855f7', icon: <Timer className="w-3 h-3" /> },
};

export const PRIMARY_STATUSES: ContentStatus[] = ['черновик', 'запланирован', 'опубликован'];

export const ALL_PLATFORMS: SocialPlatform[] = ['telegram', 'vk', 'site', 'max'];

export function getStatusMeta(status?: string): StatusMeta {
  return (status && STATUS_CONFIG[status]) || STATUS_CONFIG.черновик;
}

export function getPostPlatforms(post: ContentPost): SocialPlatform[] {
  if (post.platforms?.length) return post.platforms;
  return post.platform ? [post.platform] : ['telegram'];
}

export function getPrimaryPlatform(post: ContentPost): SocialPlatform {
  return getPostPlatforms(post)[0] || 'telegram';
}

export function getPlatformMeta(platform?: string): PlatformMeta {
  return (platform && PLATFORM_CONFIG[platform as SocialPlatform]) || PLATFORM_CONFIG.telegram;
}

export function stripHtml(html: string): string {
  return (html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

export function parseLocalDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  const s = String(dateStr).trim();
  if (!s) return new Date();
  // ISO string with explicit timezone (Z or ±HH:MM)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    return new Date(s);
  }
  // Explicit local wall-clock datetime from datetime-local input: YYYY-MM-DDTHH:MM[:SS]
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) {
    const [datePart, timePart] = s.split('T');
    if (timePart) {
      const [y, m, d] = datePart.split('-').map(Number);
      const [h, min] = timePart.split(':').map(Number);
      return new Date(y, m - 1, d, h || 0, min || 0);
    }
  }
  // SQLite UTC datetime string (YYYY-MM-DD HH:MM:SS without Z/T)
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) {
    return new Date(s.replace(' ', 'T') + 'Z');
  }
  // Date-only YYYY-MM-DD -> local midnight
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(s);
}

export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${h}:${min}`;
}

export function dayKeyOf(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function formatTimeShort(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function hasExplicitTime(dateStr?: string | null): boolean {
  if (!dateStr) return false;
  if (dateStr.includes('T')) {
    const t = dateStr.split('T')[1] || '';
    return t.length >= 4;
  }
  return dateStr.includes(':');
}

export function formatShortDateKR(date: Date): string {
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

export function matchesPostSearch(post: ContentPost, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    post.title.toLowerCase().includes(q) ||
    stripHtml(post.content).toLowerCase().includes(q) ||
    getPostPlatforms(post).some((p) => p.includes(q))
  );
}

export function readDraggedPostId(e: React.DragEvent): string {
  return (
    e.dataTransfer.getData(POST_DND_MIME) ||
    e.dataTransfer.getData('text/plain') ||
    ''
  );
}

export function PlatformBadges({ post, size = 'sm' }: { post: ContentPost; size?: 'xs' | 'sm' | 'md' }) {
  const tags = getPostPlatforms(post);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {tags.map((p) => {
        const cfg = PLATFORM_CONFIG[p] || {
          icon: <Globe className="w-3 h-3" />,
          label: p,
          shortLabel: p.toUpperCase(),
          color: '#6b7280',
          gradient: '#6b7280',
        };
        const cls =
          size === 'xs'
            ? 'px-1.5 py-0.5 text-[9px] gap-1'
            : size === 'sm'
              ? 'px-2 py-0.5 text-[10px] gap-1'
              : 'px-2.5 py-1 text-xs gap-1.5';
        return (
          <span
            key={p}
            className={`inline-flex items-center rounded-md font-mono font-semibold cp-on-accent leading-none ${cls}`}
            style={{ background: cfg.gradient }}
            title={cfg.label}
          >
            {cfg.icon}
            <span>{size === 'md' ? cfg.label : cfg.shortLabel}</span>
          </span>
        );
      })}
    </span>
  );
}

interface StatusPillProps {
  status: ContentStatus | string;
  canEdit: boolean;
  compact?: boolean;
  onChange: (next: ContentStatus) => void;
}

/**
 * Interactive 1-click status control.
 * Read-only users see a static status pill; editors get a crisp anchored popover.
 */
export function StatusPill({ status, canEdit, compact = false, onChange }: StatusPillProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const meta = getStatusMeta(status);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pillStyle: React.CSSProperties = {
    backgroundColor: `color-mix(in srgb, ${meta.color} 16%, transparent)`,
    color: meta.color,
    border: `1px solid color-mix(in srgb, ${meta.color} 34%, transparent)`,
  };

  const pillCls = `inline-flex items-center gap-1 rounded-md font-mono font-medium leading-none ${
    compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'
  }`;

  if (!canEdit) {
    return (
      <span className={pillCls} style={pillStyle}>
        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: meta.color }} />
        {meta.label}
      </span>
    );
  }

  return (
    <div ref={wrapRef} className="relative inline-block" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`${pillCls} nx-press cursor-pointer hover:brightness-110`}
        style={pillStyle}
        title="Сменить статус"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: meta.color }} />
        <span>{compact ? meta.shortLabel : meta.label}</span>
        <ChevronDown className={`w-2.5 h-2.5 opacity-70 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 top-full mt-1 z-[80] min-w-[156px] rounded-xl p-1 shadow-xl cp-status-menu"
        >
          {PRIMARY_STATUSES.map((st) => {
            const sm = STATUS_CONFIG[st];
            const isCurrent = status === st;
            return (
              <button
                key={st}
                type="button"
                role="option"
                aria-selected={isCurrent}
                onClick={() => {
                  setOpen(false);
                  if (!isCurrent) onChange(st);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-mono text-left transition-colors hover:bg-white/10 theme-light:hover:bg-black/5"
                style={{ color: isCurrent ? sm.color : 'var(--color-text-primary)' }}
              >
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: sm.color }} />
                <span className="flex-1">{sm.label}</span>
                {isCurrent && <Check className="w-3 h-3 flex-shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
