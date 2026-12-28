export interface BuildFormIframeOptions {
  /** Base public path without trailing slash, e.g. '/reg', '/opros', '/quiz' */
  path: string;
  slug: string;
  title: string;
  origin?: string;
  height?: number;
  autoHeight?: boolean;
  /** postMessage event type sent by the embedded page */
  eventType?: string;
}

export function isEmbedMode(pathname: string, search: string): boolean {
  if (pathname.startsWith('/embed/')) return true;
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

export function escapeHtmlAttr(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildFormIframeSnippet(opts: BuildFormIframeOptions): string {
  const baseOrigin = opts.origin || (typeof window !== 'undefined' ? window.location.origin : 'https://nexus-liberty.online');
  const cleanPath = opts.path.replace(/\/+$/, '');
  const src = `${baseOrigin}${cleanPath}/${opts.slug}?embed=1`;
  const height = Math.max(320, Math.min(2400, Math.round(opts.height || 760)));
  const safeTitle = escapeHtmlAttr(opts.title || 'Форма');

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
  const safePathJs = cleanPath.replace(/'/g, "\\'");
  const eventType = (opts.eventType || 'nexus-form-resize').replace(/'/g, "\\'");

  return `${baseIframe}
<script>
window.addEventListener('message', function (e) {
  if (e.origin !== '${safeOriginJs}') return;
  if (!e.data || (e.data.type !== '${eventType}' && e.data.type !== 'nexus-form-resize') || e.data.slug !== '${safeSlugJs}') return;
  var frames = document.querySelectorAll('iframe[src*="${safePathJs}/${safeSlugJs}"]');
  frames.forEach(function (f) {
    if (typeof e.data.height === 'number' && e.data.height > 200) {
      f.style.height = Math.ceil(e.data.height) + 'px';
    }
  });
});
</script>`;
}
