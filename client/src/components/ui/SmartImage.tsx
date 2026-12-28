import { useState, useEffect, useRef } from 'react';

interface SmartImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  fallbackSrc?: string;
}

/**
 * Картинка со скелетоном и спиннером: пока грузится — показывает заглушку,
 * после загрузки плавно проявляет изображение. Поддерживает fallbackSrc
 * (например, оригинал при битой миниатюре) и сброс состояния при смене src.
 */
export default function SmartImage({
  src,
  alt,
  fallbackSrc,
  className = '',
  style,
  draggable,
  onLoad,
  onError,
  ...rest
}: SmartImageProps) {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const triedFallbackRef = useRef(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setCurrentSrc(src);
    setLoaded(false);
    setFailed(false);
    triedFallbackRef.current = false;
  }, [src]);

  // Если изображение уже в кэше браузера — сразу показываем без зависшего спиннера
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [currentSrc]);

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    setLoaded(true);
    setFailed(false);
    onLoad?.(e);
  };

  const handleError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (fallbackSrc && !triedFallbackRef.current && currentSrc !== fallbackSrc) {
      triedFallbackRef.current = true;
      setLoaded(false);
      setFailed(false);
      setCurrentSrc(fallbackSrc);
      return;
    }
    setFailed(true);
    setLoaded(false);
    onError?.(e);
  };

  // Не даём случайному style={{ opacity: 0 }} навсегда спрятать картинку
  const safeImgStyle: React.CSSProperties | undefined = style
    ? { ...style, ...(style.opacity === 0 ? { opacity: undefined } : {}) }
    : undefined;

  return (
    <span
      className={`smart-image ${className}`}
      style={{ position: 'relative', display: 'block', overflow: 'hidden' }}
    >
      {!loaded && !failed && (
        <span className="smart-image-skeleton" aria-hidden="true">
          <span className="smart-image-spinner" />
        </span>
      )}
      {failed && (
        <span className="smart-image-skeleton smart-image-failed" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <circle cx="8.5" cy="10" r="1.5" />
            <path d="M21 16l-5-5-4 4-2-2-7 7" />
          </svg>
        </span>
      )}
      <img
        ref={imgRef}
        src={currentSrc}
        alt={alt}
        draggable={draggable}
        className={`smart-image-el ${loaded ? 'is-loaded' : ''} ${failed ? 'is-failed' : ''} ${className}`}
        style={safeImgStyle}
        loading="lazy"
        decoding="async"
        onLoad={handleLoad}
        onError={handleError}
        {...rest}
      />
    </span>
  );
}
