import { useState, useRef, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ActionTooltipProps {
  label: string;
  children: ReactNode;
  /** Tooltip placement (default: top) */
  placement?: 'top' | 'bottom';
}

/**
 * Instant, portal-based hover tooltip for icon-only action buttons on cards/plates.
 * Renders into document.body so overflow-hidden and stacking contexts never clip it.
 */
export default function ActionTooltip({ label, children, placement = 'top' }: ActionTooltipProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number; actualPlacement: 'top' | 'bottom' } | null>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<number | null>(null);

  const show = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const preferTop = placement === 'top' && rect.top > 44;
      const actualPlacement: 'top' | 'bottom' = preferTop ? 'top' : 'bottom';
      const x = Math.max(72, Math.min(rect.left + rect.width / 2, window.innerWidth - 72));
      const y = preferTop ? rect.top - 8 : rect.bottom + 8;
      setPos({ x, y, actualPlacement });
      setOpen(true);
    }, 110);
  };

  const hide = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setOpen(false);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onScroll = () => hide();
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [open]);

  return (
    <>
      <span
        ref={wrapRef}
        className="inline-flex"
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={hide}
      >
        {children}
      </span>
      {open && pos && typeof document !== 'undefined' && createPortal(
        <div
          role="tooltip"
          className="pointer-events-none fixed z-[400] whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-medium shadow-xl"
          style={{
            left: pos.x,
            top: pos.y,
            transform: pos.actualPlacement === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
            background: 'var(--color-card)',
            color: 'var(--color-text-primary)',
            border: '1px solid color-mix(in srgb, var(--color-primary) 34%, var(--reg-hairline-strong, rgba(255,255,255,0.16)))',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
          }}
        >
          {label}
          <span
            aria-hidden="true"
            className="absolute left-1/2 w-2 h-2"
            style={{
              [pos.actualPlacement === 'top' ? 'bottom' : 'top']: -4,
              transform: 'translateX(-50%) rotate(45deg)',
              background: 'var(--color-card)',
              borderRight: '1px solid color-mix(in srgb, var(--color-primary) 34%, var(--reg-hairline-strong, rgba(255,255,255,0.16)))',
              borderBottom: '1px solid color-mix(in srgb, var(--color-primary) 34%, var(--reg-hairline-strong, rgba(255,255,255,0.16)))',
            }}
          />
        </div>,
        document.body
      )}
    </>
  );
}
