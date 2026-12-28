import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, Download, ExternalLink, ImageOff, Film } from 'lucide-react';

export interface LightboxMediaItem {
  id: string;
  url: string;
  thumbnailUrl?: string | null;
  fileName: string;
  fileSize?: number;
  isVideo?: boolean;
}

interface ProjectMediaLightboxProps {
  items: LightboxMediaItem[];
  index: number | null;
  onChangeIndex: (next: number | null) => void;
}

function normalizeUrl(raw: string): string {
  if (!raw) return '';
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
  return raw.startsWith('/') ? raw : `/${raw}`;
}

function formatSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

/**
 * Полноэкранный просмотрщик фото и видео проектов через createPortal(document.body).
 * Без проблем со stacking context, с лоадером для тяжёлых фото, стрелками и обработкой ошибок.
 */
export default function ProjectMediaLightbox({
  items,
  index,
  onChangeIndex,
}: ProjectMediaLightboxProps) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [triedFallback, setTriedFallback] = useState(false);

  const isOpen = index !== null && index >= 0 && index < items.length;
  const current = isOpen ? items[index] : null;
  const currentUrl = current ? normalizeUrl(current.url) : '';
  const thumbUrl = current?.thumbnailUrl ? normalizeUrl(current.thumbnailUrl) : '';

  useEffect(() => {
    setImgLoaded(false);
    setImgFailed(false);
    setTriedFallback(false);
  }, [currentUrl]);

  const goPrev = useCallback(() => {
    if (index === null || items.length <= 1) return;
    onChangeIndex(index > 0 ? index - 1 : items.length - 1);
  }, [index, items.length, onChangeIndex]);

  const goNext = useCallback(() => {
    if (index === null || items.length <= 1) return;
    onChangeIndex(index < items.length - 1 ? index + 1 : 0);
  }, [index, items.length, onChangeIndex]);

  const close = useCallback(() => {
    onChangeIndex(null);
  }, [onChangeIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, close, goPrev, goNext]);

  if (typeof document === 'undefined') return null;

  const displaySrc = triedFallback && thumbUrl ? thumbUrl : currentUrl;
  const hasMultiple = items.length > 1;

  return createPortal(
    <AnimatePresence>
      {isOpen && current && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[250] flex flex-col"
          style={{
            backgroundColor: 'rgba(4, 6, 12, 0.92)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
          }}
          onClick={close}
          role="dialog"
          aria-modal="true"
          aria-label={current.fileName}
        >
          {/* Top bar */}
          <div
            className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 flex-shrink-0"
            style={{
              background: 'rgba(12, 14, 24, 0.85)',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {current.isVideo && <Film className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--color-primary)' }} />}
              <span className="font-mono text-xs sm:text-sm text-gray-200 truncate">
                {current.fileName}
              </span>
              {hasMultiple && (
                <span
                  className="px-2 py-0.5 rounded-md font-mono text-[10px] font-bold flex-shrink-0"
                  style={{
                    background: 'color-mix(in srgb, var(--color-primary) 15%, transparent)',
                    color: 'var(--color-primary)',
                    border: '1px solid color-mix(in srgb, var(--color-primary) 32%, transparent)',
                  }}
                >
                  {(index ?? 0) + 1} / {items.length}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              {currentUrl && (
                <>
                  <a
                    href={currentUrl}
                    download={current.fileName}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-[11px] font-semibold text-gray-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
                    title="Скачать файл"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">СКАЧАТЬ</span>
                  </a>
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="p-2 rounded-lg text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
                    title="Открыть в новой вкладке"
                    aria-label="Открыть в новой вкладке"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </>
              )}
              <button
                type="button"
                onClick={close}
                className="p-2 rounded-lg text-gray-300 hover:text-white bg-white/10 hover:bg-white/20 border border-white/10 transition-colors"
                title="Закрыть (Esc)"
                aria-label="Закрыть"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>

          {/* Main stage */}
          <div
            className="relative flex-1 flex items-center justify-center p-4 sm:p-6 min-h-0 overflow-hidden"
            onClick={close}
          >
            {/* Prev button */}
            {hasMultiple && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrev();
                }}
                className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-10 p-2.5 sm:p-3 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/15 transition-all"
                aria-label="Предыдущее"
              >
                <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            )}

            {/* Media content */}
            <div
              className="relative flex items-center justify-center max-w-full max-h-full"
              onClick={(e) => e.stopPropagation()}
            >
              {current.isVideo ? (
                <video
                  key={current.id}
                  src={currentUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-w-[92vw] max-h-[78vh] rounded-xl shadow-2xl bg-black"
                />
              ) : imgFailed || !currentUrl ? (
                <div className="text-center p-8 rounded-2xl border border-white/10 bg-white/5 max-w-md">
                  <ImageOff className="w-12 h-12 mx-auto mb-3 text-gray-500" />
                  <p className="font-mono text-sm text-gray-200 mb-1">Не удалось загрузить изображение</p>
                  <p className="font-mono text-xs text-gray-400 break-all mb-4">{current.fileName}</p>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    {thumbUrl && !triedFallback && (
                      <button
                        type="button"
                        onClick={() => {
                          setTriedFallback(true);
                          setImgFailed(false);
                          setImgLoaded(false);
                        }}
                        className="btn-ghost text-xs px-3 py-2"
                      >
                        Показать миниатюру
                      </button>
                    )}
                    {currentUrl && (
                      <a
                        href={currentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-primary text-xs px-3.5 py-2"
                      >
                        Открыть файл напрямую
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {!imgLoaded && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none">
                      <div
                        className="w-10 h-10 rounded-full border-2 border-t-transparent animate-spin"
                        style={{ borderColor: 'var(--color-primary)', borderTopColor: 'transparent' }}
                      />
                      <span className="font-mono text-xs text-gray-400">Загрузка фото…</span>
                    </div>
                  )}
                  <img
                    key={`${current.id}-${displaySrc}`}
                    src={displaySrc}
                    alt={current.fileName}
                    decoding="async"
                    onLoad={() => setImgLoaded(true)}
                    onError={() => {
                      if (thumbUrl && !triedFallback && displaySrc !== thumbUrl) {
                        setTriedFallback(true);
                        setImgLoaded(false);
                      } else {
                        setImgFailed(true);
                      }
                    }}
                    className={`max-w-[92vw] max-h-[78vh] object-contain rounded-xl select-none transition-opacity duration-200 ${
                      imgLoaded ? 'opacity-100' : 'opacity-0'
                    }`}
                    style={{ boxShadow: '0 24px 80px rgba(0, 0, 0, 0.75)' }}
                  />
                </>
              )}
            </div>

            {/* Next button */}
            {hasMultiple && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goNext();
                }}
                className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-10 p-2.5 sm:p-3 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/15 transition-all"
                aria-label="Следующее"
              >
                <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            )}
          </div>

          {/* Bottom caption */}
          <div
            className="px-4 sm:px-6 py-2.5 flex items-center justify-center gap-3 font-mono text-[11px] text-gray-400 flex-shrink-0"
            style={{
              background: 'rgba(12, 14, 24, 0.85)',
              borderTop: '1px solid rgba(255, 255, 255, 0.06)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="truncate max-w-[60vw]">{current.fileName}</span>
            {current.fileSize ? <span>· {formatSize(current.fileSize)}</span> : null}
            <span className="hidden sm:inline text-gray-500">· Esc — закрыть{hasMultiple ? ' · ← → листать' : ''}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
