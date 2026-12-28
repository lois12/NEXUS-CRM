import { useState } from 'react';
import {
  Calendar,
  MapPin,
  User,
  Clock,
  Navigation,
  Play,
  ChevronDown,
  ExternalLink,
  Info,
} from 'lucide-react';
import SmartImage from '../../ui/SmartImage';
import MapField from '../MapField';
import {
  formatRuDateTime,
  formatShortDateTime,
  stripHtml,
  type PublicMediaItem,
  type TimeLeft,
} from './publicRegUtils';

interface RegEventSidebarProps {
  reg: any;
  allMedia: PublicMediaItem[];
  activeMediaIdx: number;
  onSelectMedia: (idx: number) => void;
  timeLeft: TimeLeft | null;
  timerType: 'before' | 'during' | null;
  isEmbed: boolean;
}

function SidebarCountdown({ timeLeft, timerType }: { timeLeft: TimeLeft; timerType: 'before' | 'during' }) {
  const units = [
    { val: timeLeft.days, label: 'д' },
    { val: timeLeft.hours, label: 'ч' },
    { val: timeLeft.minutes, label: 'м' },
    { val: timeLeft.seconds, label: 'с' },
  ];

  return (
    <div className="reg-inset p-3.5">
      <div className="mb-2.5 flex items-center gap-1.5">
        <Clock className="h-3.5 w-3.5" style={{ color: timerType === 'during' ? 'var(--color-primary)' : 'var(--color-accent)' }} />
        <span className="reg-caption" style={{ color: timerType === 'during' ? 'var(--color-primary)' : 'var(--color-accent)' }}>
          {timerType === 'during' ? 'До конца регистрации' : 'До открытия'}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {units.map((u) => (
          <div
            key={u.label}
            className="flex flex-col items-center rounded-xl py-2 px-1"
            style={{
              background: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)',
              border: '1px solid var(--reg-hairline)',
            }}
          >
            <span className="font-mono text-lg font-bold tabular-nums leading-none text-[var(--color-text-primary)]">
              {String(u.val).padStart(2, '0')}
            </span>
            <span className="mt-1 text-[10px] uppercase tracking-wider text-[var(--reg-text-muted)]">
              {u.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function RegEventSidebar({
  reg,
  allMedia,
  activeMediaIdx,
  onSelectMedia,
  timeLeft,
  timerType,
  isEmbed,
}: RegEventSidebarProps) {
  const [mapOpen, setMapOpen] = useState(true);

  const plainDesc = stripHtml(reg.description || '');
  const firstSentence = plainDesc.split(/\n/)[0]?.trim() || '';
  // Avoid repeating the exact single sentence already shown in hero lead
  const hasFullDescription = Boolean(
    reg.description && (plainDesc.length > 220 || plainDesc.includes('\n') || /<(p|ul|ol|h[1-6]|br|div)/i.test(reg.description))
  );
  const showDescriptionCard = Boolean(reg.description && (hasFullDescription || !firstSentence));

  const hasSchedule = Boolean(reg.eventDate || reg.eventTime || reg.registrationStart || reg.registrationEnd);
  const showTimer = reg.showTimer !== 0 && timeLeft && (timerType === 'during' || timerType === 'before');

  const coords = (() => {
    if (!reg.mapCoords || reg.showMap === 0) return null;
    try {
      const c = JSON.parse(reg.mapCoords);
      if (typeof c.lat === 'number' && typeof c.lng === 'number') return c as { lat: number; lng: number };
    } catch { /* ignore */ }
    return null;
  })();

  const yandexUrl = coords ? `https://yandex.ru/maps/?rtext=~${coords.lat},${coords.lng}&rtt=auto` : '';
  const dgisUrl = coords ? `https://2gis.ru/directions/tab/car/to/${coords.lng},${coords.lat}` : '';
  const googleUrl = coords ? `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}` : '';

  const hasAnyContent = showDescriptionCard || hasSchedule || reg.location || reg.organizer || coords || allMedia.length > 0;
  if (!hasAnyContent) return null;

  return (
    <aside className={isEmbed ? 'mt-6 space-y-4' : 'lg:col-span-2'}>
      <div className={isEmbed ? 'space-y-4' : 'lg:sticky lg:top-6 space-y-4'}>
        {/* About event */}
        {showDescriptionCard && (
          <section className="reg-card p-5 reg-fade-up reg-fade-1">
            <h3 className="mb-3 flex items-center gap-2 reg-caption">
              <Info className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
              О мероприятии
            </h3>
            <div
              className="text-sm leading-relaxed text-[var(--reg-text-soft)] [&_p]:mb-2.5 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-2.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-2.5 [&_li]:mb-1 [&_a]:underline [&_a]:text-[var(--color-primary)] [&_strong]:text-[var(--color-text-primary)]"
              dangerouslySetInnerHTML={{ __html: reg.description }}
            />
          </section>
        )}

        {/* Schedule & registration window + countdown (useform EventInfoCard pattern) */}
        {(hasSchedule || showTimer) && (
          <section className="reg-card p-5 space-y-4 reg-fade-up reg-fade-2">
            <div>
              <h3 className="mb-3 flex items-center gap-2 reg-caption">
                <Calendar className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
                Расписание
              </h3>
              {(reg.eventDate || reg.eventTime) && (
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold text-[var(--color-text-primary)]">
                    {formatRuDateTime(reg.eventDate)}
                  </span>
                  {reg.eventTime && (
                    <span className="font-mono text-xs text-[var(--reg-text-muted)]">
                      {reg.eventTime}
                    </span>
                  )}
                </div>
              )}
            </div>

            {(reg.registrationStart || reg.registrationEnd) && (
              <div className="border-t border-[var(--reg-hairline)] pt-3">
                <p className="reg-caption mb-1.5">Окно записи</p>
                <p className="text-sm text-[var(--reg-text-soft)]">
                  {reg.registrationStart && reg.registrationEnd
                    ? `${formatShortDateTime(reg.registrationStart)} — ${formatShortDateTime(reg.registrationEnd)}`
                    : reg.registrationEnd
                    ? `Приём до ${formatShortDateTime(reg.registrationEnd)}`
                    : `Приём с ${formatShortDateTime(reg.registrationStart)}`}
                </p>
              </div>
            )}

            {showTimer && timeLeft && timerType && (
              <SidebarCountdown timeLeft={timeLeft} timerType={timerType} />
            )}
          </section>
        )}

        {/* Location + Map */}
        {(reg.location || coords) && (
          <section className="reg-card p-5 space-y-3.5 reg-fade-up reg-fade-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="mb-1.5 flex items-center gap-2 reg-caption">
                  <MapPin className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
                  Место проведения
                </h3>
                {reg.location && (
                  <p className="text-sm font-medium text-[var(--color-text-primary)] break-words">
                    {reg.location}
                  </p>
                )}
              </div>
              {coords && (
                <button
                  type="button"
                  onClick={() => setMapOpen((v) => !v)}
                  aria-expanded={mapOpen}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_6%,transparent)] transition-colors"
                  title={mapOpen ? 'Свернуть карту' : 'Показать карту'}
                >
                  <ChevronDown className={`h-4 w-4 transition-transform duration-300 ${mapOpen ? 'rotate-180' : ''}`} />
                </button>
              )}
            </div>

            {coords && mapOpen && (
              <div className="space-y-3 pt-1">
                <div className="overflow-hidden rounded-xl border border-[var(--reg-hairline)]">
                  <MapField value={reg.mapCoords} label={reg.location || 'Место проведения'} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={yandexUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="reg-btn-outline min-h-[36px] px-3 py-1.5 text-xs"
                  >
                    <Navigation className="h-3 w-3 text-[var(--color-primary)]" />
                    Яндекс
                  </a>
                  <a
                    href={dgisUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="reg-btn-outline min-h-[36px] px-3 py-1.5 text-xs"
                  >
                    <Navigation className="h-3 w-3 text-[var(--color-primary)]" />
                    2ГИС
                  </a>
                  <a
                    href={googleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="reg-btn-outline min-h-[36px] px-3 py-1.5 text-xs"
                  >
                    <ExternalLink className="h-3 w-3 text-[var(--color-primary)]" />
                    Google
                  </a>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Organizer card */}
        {reg.organizer && (
          <section className="reg-card p-5 reg-fade-up reg-fade-3">
            <h3 className="mb-1.5 flex items-center gap-2 reg-caption">
              <User className="h-3.5 w-3.5" style={{ color: 'var(--color-primary)' }} />
              Организатор
            </h3>
            <p className="text-sm font-medium text-[var(--color-text-primary)]">{reg.organizer}</p>
          </section>
        )}

        {/* Media gallery / Video */}
        {allMedia.length > 0 && (
          <section className="reg-shell reg-fade-up reg-fade-4">
            <div className="reg-core overflow-hidden">
              <div className="relative bg-black/20">
                {allMedia[activeMediaIdx]?.type === 'video' ? (
                  <video
                    src={allMedia[activeMediaIdx].url}
                    controls
                    className="w-full max-h-[320px] object-cover"
                  />
                ) : (
                  <SmartImage
                    loading="lazy"
                    src={allMedia[activeMediaIdx]?.url}
                    alt=""
                    draggable={false}
                    className="w-full h-48 sm:h-56 object-cover select-none"
                  />
                )}
              </div>
              {allMedia.length > 1 && (
                <div className="flex gap-2 overflow-x-auto p-3">
                  {allMedia.map((m, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onSelectMedia(i)}
                      className={`h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition-all ${
                        i === activeMediaIdx
                          ? 'border-[var(--color-primary)] opacity-100'
                          : 'border-[var(--reg-hairline)] opacity-60 hover:opacity-100'
                      }`}
                    >
                      {m.type === 'video' ? (
                        <div className="flex h-full w-full items-center justify-center bg-black/50">
                          <Play className="h-4 w-4 text-white" />
                        </div>
                      ) : (
                        <SmartImage loading="lazy" src={m.url} alt="" className="h-full w-full object-cover" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
