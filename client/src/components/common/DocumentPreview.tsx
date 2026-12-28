import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Download, ExternalLink, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface DocumentPreviewProps {
  url: string;
  filename: string;
  onClose: () => void;
}

export default function DocumentPreview({ url, filename, onClose }: DocumentPreviewProps) {
  const [loadError, setLoadError] = useState(false);
  const isPdf = filename.toLowerCase().endsWith('.pdf');
  const normalizedUrl = url && !url.startsWith('http') && !url.startsWith('/')
    ? `/${url}`
    : url;
  const fullUrl = normalizedUrl.startsWith('http') ? normalizedUrl : `${window.location.origin}${normalizedUrl}`;

  useEffect(() => {
    setLoadError(false);
  }, [url]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const content = (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[250] flex flex-col"
        style={{ background: 'rgba(0,0,0,0.88)', backdropFilter: 'blur(10px)' }}
        onClick={onClose}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 sm:px-5 py-3 gap-3"
          style={{ background: 'rgba(16,16,28,0.96)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3 min-w-0">
            <FileText className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--color-primary)' }} />
            <span className="text-sm font-mono truncate max-w-md" style={{ color: '#e0e0e0' }}>{filename}</span>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <a
              href={normalizedUrl}
              download={filename}
              className="p-2 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-gray-200"
              title="Скачать"
              onClick={(e) => e.stopPropagation()}
            >
              <Download className="w-4 h-4" />
            </a>
            <a
              href={fullUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-gray-200"
              title="Открыть в новой вкладке"
              onClick={(e) => e.stopPropagation()}
            >
              <ExternalLink className="w-4 h-4" />
            </a>
            <button
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-gray-200"
              aria-label="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 flex items-center justify-center p-3 sm:p-5 min-h-0" onClick={(e) => e.stopPropagation()}>
          {loadError ? (
            <div className="text-center">
              <FileText className="w-16 h-16 mx-auto mb-4 opacity-25" style={{ color: 'var(--color-primary)' }} />
              <p className="text-sm font-mono mb-2 text-gray-300">Не удалось загрузить превью</p>
              <a
                href={normalizedUrl}
                download={filename}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-mono"
                style={{ background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)', color: 'var(--color-primary)', border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)' }}
              >
                <Download className="w-4 h-4" /> Скачать файл
              </a>
            </div>
          ) : isPdf ? (
            <iframe
              src={fullUrl}
              className="w-full h-full rounded-xl"
              style={{ border: '1px solid rgba(255,255,255,0.08)', background: '#fff' }}
              onError={() => setLoadError(true)}
              title={filename}
            />
          ) : (
            <div className="text-center">
              <FileText className="w-16 h-16 mx-auto mb-4 opacity-25" style={{ color: 'var(--color-primary)' }} />
              <p className="text-sm font-mono mb-2 text-gray-300">Превью недоступно для этого формата</p>
              <a
                href={normalizedUrl}
                download={filename}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-mono"
                style={{ background: 'color-mix(in srgb, var(--color-primary) 14%, transparent)', color: 'var(--color-primary)', border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)' }}
              >
                <Download className="w-4 h-4" /> Скачать файл
              </a>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );

  return createPortal(content, document.body);
}
