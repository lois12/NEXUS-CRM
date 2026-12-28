import type { RegistrationField, RegistrationMediaItem } from '../../../types';

export interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export type PublicPageState = 'loading' | 'timer' | 'form' | 'success' | 'ended' | 'error';

export interface RegistrationSubmitResult {
  status: string;
  position: number;
  cancelToken: string;
  checkinToken: string;
  confirmCode?: string;
}

export interface PublicMediaItem {
  type: 'image' | 'video' | string;
  url: string;
}

export const LAYOUT_FIELD_TYPES = ['heading', 'paragraph', 'divider', 'page_break', 'link_block', 'button_block'];

export const REG_THEMES = [
  { id: 'cyberpunk', primary: '#00ff88', secondary: '#00cc6a', accent: '#00d4ff', bg: '#0a0a0f', text: '#e8e8ec', light: false },
  { id: 'synthwave', primary: '#ff00ff', secondary: '#cc00cc', accent: '#ff66ff', bg: '#1a0a2e', text: '#f0e0ff', light: false },
  { id: 'minimal', primary: '#111827', secondary: '#374151', accent: '#0f766e', bg: '#f8fafc', text: '#1e293b', light: true },
  { id: 'corporate', primary: '#2563eb', secondary: '#1d4ed8', accent: '#0284c7', bg: '#f1f5f9', text: '#0f172a', light: true },
  { id: 'nature', primary: '#4ade80', secondary: '#22c55e', accent: '#34d399', bg: '#0f1f0f', text: '#dcfce7', light: false },
  { id: 'sunset', primary: '#f97316', secondary: '#ea580c', accent: '#fb923c', bg: '#1a0a0a', text: '#fed7aa', light: false },
  { id: 'ocean', primary: '#06b6d4', secondary: '#0891b2', accent: '#38bdf8', bg: '#0a1628', text: '#cffafe', light: false },
  { id: 'elegant', primary: '#d4a574', secondary: '#b88b5e', accent: '#e5c39b', bg: '#0f0f0f', text: '#f5e6d3', light: false },
] as const;

export function safeParseArr<T = any>(val: unknown): T[] {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.length > 0 && val[0] === '[') {
    try {
      const p = JSON.parse(val);
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function safeParseObj(val: unknown): Record<string, any> {
  if (typeof val === 'object' && val !== null && !Array.isArray(val)) return val as Record<string, any>;
  if (typeof val === 'string' && val.length > 0 && val[0] === '{') {
    try {
      const p = JSON.parse(val);
      return typeof p === 'object' && p !== null && !Array.isArray(p) ? p : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function normalizeReg(data: any): any {
  if (!data) return data;
  const fields: RegistrationField[] = safeParseArr(data.fields).map((f: any) => ({
    ...f,
    options: safeParseArr(f.options),
    settings: safeParseObj(f.settings),
  }));
  const media: RegistrationMediaItem[] = safeParseArr(data.media);
  return { ...data, fields, media };
}

export function stripHtml(html: string): string {
  return (html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function formatRuDate(dateStr?: string): string {
  if (!dateStr) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  return dateStr;
}

export function formatRuDateTime(dateStr?: string, timeStr?: string): string {
  const d = formatRuDate(dateStr);
  if (d && timeStr) return `${d} · ${timeStr}`;
  return d || timeStr || '';
}

export function formatShortDateTime(val?: string): string {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function calcTimeLeft(target: string): TimeLeft | null {
  const diff = new Date(target).getTime() - Date.now();
  if (Number.isNaN(diff) || diff <= 0) return null;
  return {
    days: Math.floor(diff / 86400000),
    hours: Math.floor((diff % 86400000) / 3600000),
    minutes: Math.floor((diff % 3600000) / 60000),
    seconds: Math.floor((diff % 60000) / 1000),
  };
}

export function isEmbedMode(pathname: string, search: string): boolean {
  if (pathname.startsWith('/embed/reg/')) return true;
  try {
    const params = new URLSearchParams(search);
    if (params.get('embed') === '1' || params.get('embed') === 'true') return true;
  } catch { /* ignore */ }
  if (typeof window !== 'undefined') {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }
  return false;
}

export function isLightRegTheme(reg: any): boolean {
  if (!reg) return false;
  const t = REG_THEMES.find((th) => th.id === reg.theme);
  return Boolean(t?.light);
}

export function buildRegThemeCss(reg: any): string {
  if (!reg) return '';
  // Security: allow only safe hex color values for custom color
  const safeHex = (v: string) => (/^#[0-9a-fA-F]{3,8}$/.test(v.trim()) ? v.trim() : '');
  const t = REG_THEMES.find((th) => th.id === reg.theme);
  if (t) {
    const primary = safeHex(reg.color || '') || t.primary;
    const bg = t.bg;
    const text = t.text;
    const secondary = t.secondary;
    const accent = t.accent;
    const border = t.light
      ? 'rgba(15, 23, 42, 0.14)'
      : `${primary}2e`;
    const card = t.light
      ? 'rgba(255, 255, 255, 0.96)'
      : 'rgba(22, 22, 36, 0.9)';
    return `:root {
      --color-primary: ${primary} !important;
      --color-secondary: ${secondary} !important;
      --color-accent: ${accent} !important;
      --color-glow: ${primary}44 !important;
      --color-bg: ${bg} !important;
      --color-card: ${card} !important;
      --color-border: ${border} !important;
      --color-text-primary: ${text} !important;
      --color-text-secondary: ${t.light ? '#475569' : '#9ca3af'} !important;
      --color-text-tertiary: ${t.light ? '#64748b' : '#5c5c72'} !important;
    }`;
  }
  const custom = safeHex(reg.color || '');
  if (custom) {
    return `:root {
      --color-primary: ${custom} !important;
      --color-glow: ${custom}44 !important;
      --color-accent: ${custom} !important;
      --color-secondary: ${custom} !important;
    }`;
  }
  return '';
}

export function escapeHtmlAttr(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildIframeSnippet(opts: {
  slug: string;
  title: string;
  origin?: string;
  height?: number;
  autoHeight?: boolean;
}): string {
  const baseOrigin = opts.origin || (typeof window !== 'undefined' ? window.location.origin : 'https://nexus-liberty.online');
  const src = `${baseOrigin}/reg/${opts.slug}?embed=1`;
  const height = Math.max(320, Math.min(2400, Math.round(opts.height || 760)));
  const safeTitle = escapeHtmlAttr(opts.title || 'Регистрация');

  const baseIframe = `<iframe
  src="${src}"
  width="100%"
  height="${height}"
  style="border:0;background:transparent;border-radius:16px;display:block;width:100%"
  loading="lazy"
  title="${safeTitle}"
></iframe>`;

  if (!opts.autoHeight) return baseIframe;

  const safeOriginJs = baseOrigin.replace(/'/g, "\\'");
  const safeSlugJs = (opts.slug || '').replace(/'/g, "\\'");
  return `${baseIframe}
<script>
window.addEventListener('message', function (e) {
  if (e.origin !== '${safeOriginJs}') return;
  if (!e.data || e.data.type !== 'nexus-reg-resize' || e.data.slug !== '${safeSlugJs}') return;
  var frames = document.querySelectorAll('iframe[src*="/reg/${safeSlugJs}"]');
  frames.forEach(function (f) {
    if (typeof e.data.height === 'number' && e.data.height > 200) {
      f.style.height = Math.ceil(e.data.height) + 'px';
    }
  });
});
</script>`;
}
