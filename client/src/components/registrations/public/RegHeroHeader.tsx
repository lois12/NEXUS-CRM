import { useState } from 'react';
import { Share2, Check, Sparkles, Clock } from 'lucide-react';
import SmartImage from '../../ui/SmartImage';
import { stripHtml } from './publicRegUtils';

interface RegHeroHeaderProps {
  reg: any;
  isFull: boolean;
  isClosed: boolean;
  isEmbed: boolean;
}

export default function RegHeroHeader({ reg, isFull, isClosed, isEmbed }: RegHeroHeaderProps) {
  const [copiedShare, setCopiedShare] = useState(false);

  const statusBadge = isClosed
    ? { text: 'Регистрация закрыта', color: 'var(--color-danger)', bg: 'color-mix(in srgb, var(--color-danger) 12%, transparent)', border: 'color-mix(in srgb, var(--color-danger) 32%, transparent)' }
    : isFull
    ? { text: 'Лист ожидания', color: 'var(--color-warning)', bg: 'color-mix(in srgb, var(--color-warning) 13%, transparent)', border: 'color-mix(in srgb, var(--color-warning) 34%, transparent)' }
    : { text: 'Регистрация открыта', color: 'var(--color-primary)', bg: 'color-mix(in srgb, var(--color-primary) 14%, transparent)', border: 'color-mix(in srgb, var(--color-primary) 32%, transparent)' };

  const plainDesc = stripHtml(reg.description || '');
  const firstSentence = plainDesc.split(/\n/)[0]?.trim() || '';
  const showLead = firstSentence.length > 0 && firstSentence.length <= 220;

  const handleShare = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const title = reg.title || 'Регистрация';
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch { /* fallback to clipboard */ }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2200);
    }
  };

  return (
    <div className="relative">
      {/* Cover photo (useform 2:1 / 21:9 hero with soft bottom fade) */}
      {reg.imageUrl ? (
        <div className={isEmbed ? 'mb-4' : 'mx-auto mb-6 w-full max-w-5xl'}>
          <div
            className={`relative w-full overflow-hidden rounded-[20px] border border-[var(--reg-hairline)] bg-black/20 ${
              isEmbed ? 'aspect-[21/9] max-h-[240px]' : 'aspect-[2/1] sm:aspect-[21/9]'
            }`}
          >
            <SmartImage
              loading="eager"
              src={reg.imageUrl}
              alt={reg.title || ''}
              draggable={false}
              className="absolute inset-0 h-full w-full object-cover object-center select-none"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[var(--color-bg)]/85 to-transparent" />
          </div>
        </div>
      ) : !isEmbed ? (
        <div
          aria-hidden="true"
          className="pointer-events-none -mx-4 -mt-4 h-24 bg-gradient-to-br from-[color-mix(in_srgb,var(--color-primary)_12%,transparent)] via-[color-mix(in_srgb,var(--color-accent)_6%,transparent)] to-transparent sm:h-28"
        />
      ) : null}

      {/* Title block — clean, under photo, no overlap (useform pattern) */}
      <div className={`relative z-10 ${isEmbed ? 'pb-2' : 'mx-auto max-w-5xl pb-2 pt-1 sm:pb-4'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="reg-badge reg-cut-sm"
              style={{
                color: statusBadge.color,
                background: statusBadge.bg,
                borderColor: statusBadge.border,
              }}
            >
              {isClosed ? <Clock className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
              {statusBadge.text}
            </span>
            {reg.organizer && (
              <span className="text-xs font-medium text-[var(--reg-text-muted)]">
                {reg.organizer}
              </span>
            )}
          </div>

          {!isEmbed && (
            <button
              type="button"
              onClick={handleShare}
              className="reg-btn-outline min-h-[40px] px-3.5 py-2 text-xs"
            >
              {copiedShare ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                  <span className="text-[var(--color-primary)]">Ссылка скопирована</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Поделиться</span>
                </>
              )}
            </button>
          )}
        </div>

        <h1
          className={`font-bold tracking-[-0.025em] leading-[1.12] break-words text-[var(--color-text-primary)] ${
            isEmbed ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-4xl lg:text-[2.65rem]'
          }`}
        >
          {reg.title}
        </h1>

        {showLead && (
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[var(--reg-text-soft)] sm:text-base">
            {firstSentence}
          </p>
        )}
      </div>
    </div>
  );
}
