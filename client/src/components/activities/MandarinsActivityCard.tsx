import { ArrowRight, Trophy, Users, Hash, ExternalLink } from 'lucide-react';
import type { Ny2027Result, Ny2027Settings } from './MandarinsResultsView';

interface MandarinsActivityCardProps {
  results: Ny2027Result[];
  settings: Ny2027Settings | null;
  onOpen: () => void;
}

/** Большая карточка активности «МАНДАРИНОВАЯ БОЙНЯ» в разделе «Активности на visit-norilsk» */
export default function MandarinsActivityCard({ results, settings, onOpen }: MandarinsActivityCardProps) {
  const participantsCount = results.length;
  const maxScore = results.reduce((m, r) => Math.max(m, r.score), 0);
  const isActive = Boolean(settings?.active);
  const round = settings?.round ?? 1;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
      aria-label="Открыть результаты Мандариновой бойни"
      className="reg-shell reg-shell-interactive group relative block w-full cursor-pointer text-left transition-colors hover:!border-orange-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 reg-fade-up reg-fade-1"
    >
      <div
        className="reg-core relative overflow-hidden p-6 sm:p-8 md:p-10"
        style={{
          background:
            'radial-gradient(120% 120% at 0% 0%, rgba(249, 115, 22, 0.17) 0%, rgba(251, 146, 60, 0.06) 42%, transparent 72%), var(--reg-surface-strong)',
        }}
      >
        {/* Decorative subtle citrus glow in the background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full opacity-60 blur-3xl transition-opacity duration-500 group-hover:opacity-90"
          style={{ background: 'radial-gradient(circle, rgba(249, 115, 22, 0.28), transparent 70%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              'repeating-linear-gradient(-45deg, transparent 0 14px, rgba(249, 115, 22, 0.035) 14px 15px)',
          }}
        />

        <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-center md:justify-between md:gap-8">
          {/* Left: Mandarins bag visual + main copy */}
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-7 min-w-0 flex-1">
            {/* Visual emblem with real game asset (/mandarins-bag.png) */}
            <div className="relative shrink-0 self-start sm:self-center">
              <div
                className="relative flex h-28 w-28 sm:h-32 sm:w-32 md:h-36 md:w-36 items-center justify-center rounded-[22px] transition-transform duration-500 group-hover:scale-[1.04]"
                style={{
                  background:
                    'linear-gradient(145deg, rgba(249, 115, 22, 0.22) 0%, rgba(234, 88, 12, 0.08) 100%)',
                  border: '1px solid rgba(249, 115, 22, 0.34)',
                  boxShadow: '0 16px 40px -12px rgba(249, 115, 22, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
                }}
              >
                <img
                  src="/mandarins-bag.png"
                  alt="Мандариновая бойня"
                  draggable={false}
                  className="h-24 w-24 sm:h-28 sm:w-28 md:h-32 md:w-32 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.35)] select-none transition-transform duration-500 group-hover:-rotate-2"
                />
                <span
                  className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full text-sm shadow-md"
                  style={{
                    background: 'linear-gradient(135deg, #fb923c, #ea580c)',
                    border: '2px solid var(--color-bg)',
                  }}
                  aria-hidden="true"
                >
                  🍊
                </span>
              </div>
            </div>

            {/* Text block */}
            <div className="min-w-0 flex-1 space-y-3">
              {/* Top status chips */}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="reg-badge reg-cut-xs"
                  style={{
                    color: isActive ? '#22c55e' : 'var(--reg-text-muted)',
                    background: isActive
                      ? 'rgba(34, 197, 94, 0.13)'
                      : 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                    borderColor: isActive
                      ? 'rgba(34, 197, 94, 0.34)'
                      : 'var(--reg-hairline)',
                  }}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${isActive ? 'animate-pulse' : ''}`}
                    style={{ background: isActive ? '#22c55e' : 'var(--reg-text-muted)' }}
                  />
                  {isActive ? `Активна на сайте · раунд ${round}` : 'Выключена'}
                </span>

                <span
                  className="reg-badge reg-cut-xs"
                  style={{
                    color: '#fb923c',
                    background: 'rgba(249, 115, 22, 0.13)',
                    borderColor: 'rgba(249, 115, 22, 0.32)',
                  }}
                >
                  visit-norilsk.ru · NY2027
                </span>
              </div>

              {/* Big title */}
              <div>
                <h2 className="text-2xl font-bold uppercase tracking-[-0.02em] leading-[1.08] text-[var(--color-text-primary)] sm:text-3xl lg:text-[2.35rem]">
                  МАНДАРИНОВАЯ БОЙНЯ
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--reg-text-soft)] sm:text-[15px]">
                  Новогодняя охота за мандаринами на сайте visit-norilsk.ru. Рейтинг игроков,
                  управление раундом, лимиты, декор и выгрузка итогового протокола.
                </p>
              </div>

              {/* Live metrics row */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <div className="reg-inset inline-flex items-center gap-2 px-3 py-1.5 text-xs">
                  <Users className="h-3.5 w-3.5 text-orange-400" />
                  <span className="text-[var(--reg-text-muted)]">Участников:</span>
                  <span className="font-mono font-bold tabular-nums text-[var(--color-text-primary)]">
                    {participantsCount}
                  </span>
                </div>

                <div className="reg-inset inline-flex items-center gap-2 px-3 py-1.5 text-xs">
                  <Trophy className="h-3.5 w-3.5 text-amber-400" />
                  <span className="text-[var(--reg-text-muted)]">Рекорд:</span>
                  <span className="font-mono font-bold tabular-nums text-[var(--color-text-primary)]">
                    {maxScore} 🍊
                  </span>
                </div>

                <div className="reg-inset inline-flex items-center gap-2 px-3 py-1.5 text-xs">
                  <Hash className="h-3.5 w-3.5 text-orange-400" />
                  <span className="text-[var(--reg-text-muted)]">Раунд:</span>
                  <span className="font-mono font-bold tabular-nums text-[var(--color-text-primary)]">
                    #{round}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right / bottom CTA button */}
          <div className="flex shrink-0 flex-col items-stretch sm:items-start md:items-end gap-2.5">
            <span
              className="inline-flex min-h-[50px] items-center justify-center gap-3 rounded-xl px-6 text-sm font-semibold text-white transition-all duration-300 group-hover:-translate-y-0.5 group-hover:brightness-110"
              style={{
                background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
                boxShadow: '0 10px 28px -6px rgba(249, 115, 22, 0.45), inset 0 1px 0 rgba(255,255,255,0.22)',
              }}
            >
              <span>Открыть результаты</span>
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20 transition-transform duration-300 group-hover:translate-x-0.5">
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </span>

            <a
              href="https://visit-norilsk.ru"
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--reg-text-muted)] transition-colors hover:text-orange-400"
            >
              <ExternalLink className="h-3 w-3" />
              <span>Перейти на visit-norilsk.ru</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
