import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Copy, Check, Info, ExternalLink, Code2, Loader2 } from 'lucide-react';
import { buildFormIframeSnippet } from '../../utils/embedUtils';

export interface FormEmbedModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  publicPath: string; // e.g. '/opros', '/quiz', '/reg'
  slug?: string | null;
  eventType?: string;
  badgeLabel?: string;
  heading?: string;
  description?: string;
  onEnsureSlug?: () => Promise<string | null>;
}

const HEIGHT_PRESETS = [640, 760, 900] as const;

/** Универсальная модалка кода встраивания iframe (дизайн useform, цвета NEXUS CRM) */
export default function FormEmbedModal({
  open,
  onClose,
  title,
  publicPath,
  slug: initialSlug,
  eventType = 'nexus-form-resize',
  badgeLabel = 'Встраивание',
  heading = 'Форма на вашем сайте',
  description = 'Скопируйте код и вставьте в HTML-разметку сайта (Tilda, WordPress, конструктор) — форма откроется прямо в блоке страницы.',
  onEnsureSlug,
}: FormEmbedModalProps) {
  const [mounted, setMounted] = useState(false);
  const [slug, setSlug] = useState(initialSlug || '');
  const [resolvingSlug, setResolvingSlug] = useState(false);
  const [height, setHeight] = useState<number>(760);
  const [autoHeight, setAutoHeight] = useState(false);
  const [copied, setCopied] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [error, setError] = useState('');
  const infoRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setError('');
    setInfoOpen(false);
    setSlug(initialSlug || '');

    if (!initialSlug && onEnsureSlug) {
      let alive = true;
      setResolvingSlug(true);
      onEnsureSlug()
        .then((resolved) => {
          if (!alive) return;
          if (resolved) setSlug(resolved);
          else setError('Не удалось получить публичный адрес');
        })
        .catch(() => {
          if (alive) setError('Не удалось получить публичный адрес');
        })
        .finally(() => {
          if (alive) setResolvingSlug(false);
        });
      return () => {
        alive = false;
      };
    }
  }, [open, initialSlug, onEnsureSlug]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInfoOpen(false);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!infoOpen) return;
    const onDown = (e: MouseEvent) => {
      if (infoRef.current && !infoRef.current.contains(e.target as Node)) {
        setInfoOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [infoOpen]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!mounted || !open) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://nexus-liberty.online';
  const cleanPath = publicPath.replace(/\/+$/, '');
  const previewUrl = slug ? `${origin}${cleanPath}/${slug}?embed=1` : '';
  const snippet = slug
    ? buildFormIframeSnippet({ path: cleanPath, slug, title, origin, height, autoHeight, eventType })
    : '';

  const handleCopy = async () => {
    if (!snippet) return;
    try {
      await navigator.clipboard.writeText(snippet);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = snippet;
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 2200);
  };

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="reg-scope fixed inset-0 z-[220] flex items-center justify-center overflow-y-auto p-4 sm:p-6"
        style={{ background: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(10px)' }}
        onClick={onClose}
        role="presentation"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
          className="reg-shell my-auto w-full max-w-xl"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label="Код встраивания iframe"
        >
          <div className="reg-core p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <span className="reg-badge reg-cut-sm mb-2.5">
                  <Code2 className="h-3 w-3" />
                  {badgeLabel}
                </span>
                <h3 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)] sm:text-2xl">
                  {heading}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--reg-text-muted)] transition-colors hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] hover:text-[var(--color-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
              {title}
            </p>

            <p className="mt-2 text-xs leading-relaxed text-[var(--reg-text-soft)] sm:text-sm">
              {description}
            </p>

            {/* Height presets + auto-height toggle */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="reg-caption">Высота:</span>
                <div className="flex items-center gap-1 rounded-xl p-1 reg-inset">
                  {HEIGHT_PRESETS.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHeight(h)}
                      className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${height === h ? 'reg-preset-active' : ''}`}
                      style={height === h ? undefined : { color: 'var(--reg-text-muted)' }}
                    >
                      {h}px
                    </button>
                  ))}
                  <input
                    type="number"
                    min={320}
                    max={2400}
                    step={20}
                    value={height}
                    onChange={(e) => setHeight(Number(e.target.value) || 760)}
                    aria-label="Своя высота iframe в пикселях"
                    className="w-16 rounded-lg bg-transparent px-2 py-1 text-center font-mono text-[11px] text-[var(--color-text-primary)] focus:outline-none"
                    style={{ border: '1px solid var(--reg-hairline)' }}
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--reg-text-soft)] select-none">
                <input
                  type="checkbox"
                  checked={autoHeight}
                  onChange={(e) => setAutoHeight(e.target.checked)}
                  className="sr-only"
                />
                <span className={`reg-checkmark !h-[18px] !w-[18px] !rounded-md ${autoHeight ? 'is-checked' : ''}`}>
                  {autoHeight && (
                    <svg width="10" height="10" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <path d="M2.5 7.2 5.6 10.2 11.5 3.8" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                <span>Автовысота (+ JS)</span>
              </label>
            </div>

            {/* Code block */}
            <div className="mt-4 rounded-2xl p-4 sm:p-5 reg-inset">
              {resolvingSlug ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-[var(--reg-text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--color-primary)' }} />
                  <span>Генерация адреса…</span>
                </div>
              ) : error ? (
                <p className="py-4 text-xs" style={{ color: 'var(--color-danger)' }}>{error}</p>
              ) : (
                <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-6 text-[var(--reg-text-soft)] sm:text-[12px]">
                  <code>{snippet}</code>
                </pre>
              )}
            </div>

            {/* Footer actions */}
            <div className="mt-6 flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <div ref={infoRef} className="relative">
                  <button
                    type="button"
                    aria-label="Как использовать"
                    aria-expanded={infoOpen}
                    onClick={() => setInfoOpen((v) => !v)}
                    onMouseEnter={() => setInfoOpen(true)}
                    onMouseLeave={() => setInfoOpen(false)}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--reg-text-muted)] transition-colors hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] hover:text-[var(--color-text-primary)]"
                  >
                    <Info className="h-4 w-4" />
                  </button>
                  {infoOpen && (
                    <div
                      role="tooltip"
                      className="absolute bottom-full left-0 z-30 mb-2 w-64 rounded-xl border p-3.5 text-xs leading-relaxed shadow-2xl sm:w-72"
                      style={{
                        background: 'var(--color-card)',
                        borderColor: 'var(--reg-hairline-strong)',
                        color: 'var(--reg-text-soft)',
                      }}
                    >
                      Вставьте код в HTML-блок сайта. Для Tilda и конструкторов без скриптов оставьте «Автовысота» выключенной и задайте комфортную высоту (например, 760px).
                    </div>
                  )}
                </div>

                {previewUrl && (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="reg-btn-outline min-h-[38px] px-3 text-xs no-underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Превью</span>
                  </a>
                )}
              </div>

              <div className="flex items-center justify-end gap-3">
                {copied && (
                  <span className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--color-success)' }}>
                    <Check className="h-3.5 w-3.5" />
                    Скопировано в буфер
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!snippet || resolvingSlug}
                  className="reg-btn-primary min-h-[42px] px-5 text-xs sm:text-sm"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{copied ? 'Скопировано' : 'Скопировать код'}</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
}
