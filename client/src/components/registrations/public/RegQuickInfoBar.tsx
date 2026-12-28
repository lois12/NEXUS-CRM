import { Calendar, MapPin, User, Users, Clock } from 'lucide-react';
import { formatRuDateTime } from './publicRegUtils';

interface RegQuickInfoBarProps {
  reg: any;
  isEmbed: boolean;
}

export default function RegQuickInfoBar({ reg, isEmbed }: RegQuickInfoBarProps) {
  const dateLabel = formatRuDateTime(reg.eventDate, reg.eventTime);
  const locationLabel = (reg.location || '').trim();
  const organizerLabel = (reg.organizer || '').trim();
  const showLimit = reg.showLimit !== 0 && Number(reg.maxParticipants) > 0;
  const confirmed = Number(reg.confirmedCount || 0);
  const max = Number(reg.maxParticipants || 0);
  const pct = showLimit ? Math.min((confirmed / max) * 100, 100) : 0;
  const waitlistCount = Number(reg.waitlistCount || 0);

  // Compact registration window label if available
  const windowLabel = (() => {
    const s = reg.registrationStart ? new Date(reg.registrationStart) : null;
    const e = reg.registrationEnd ? new Date(reg.registrationEnd) : null;
    const fmt = (d: Date) => d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    if (s && !Number.isNaN(s.getTime()) && e && !Number.isNaN(e.getTime())) {
      return `${fmt(s)} — ${fmt(e)}`;
    }
    if (e && !Number.isNaN(e.getTime())) {
      return `до ${fmt(e)}`;
    }
    return '';
  })();

  const items: Array<{
    key: string;
    icon: typeof Calendar;
    label: string;
    value: string;
    progress?: { current: number; max: number; pct: number; waitlist: number };
  }> = [];

  if (dateLabel) {
    items.push({ key: 'date', icon: Calendar, label: 'Дата и время', value: dateLabel });
  }
  if (locationLabel) {
    items.push({ key: 'location', icon: MapPin, label: 'Место', value: locationLabel });
  }
  if (organizerLabel && !isEmbed) {
    items.push({ key: 'organizer', icon: User, label: 'Организатор', value: organizerLabel });
  } else if (windowLabel && !isEmbed) {
    items.push({ key: 'window', icon: Clock, label: 'Приём заявок', value: windowLabel });
  }
  if (showLimit) {
    items.push({
      key: 'limit',
      icon: Users,
      label: 'Участники',
      value: `${confirmed} из ${max}`,
      progress: { current: confirmed, max, pct, waitlist: waitlistCount },
    });
  }

  if (items.length === 0) return null;

  const colsClass =
    items.length === 1
      ? 'grid-cols-1'
      : items.length === 2
      ? 'grid-cols-1 min-[420px]:grid-cols-2'
      : items.length === 3
      ? 'grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3'
      : 'grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4';

  return (
    <div className={`grid ${colsClass} gap-3 ${isEmbed ? 'mb-5' : 'mx-auto mb-7 max-w-5xl'}`}>
      {items.map((item, idx) => (
        <div
          key={item.key}
          className={`reg-card reg-card-interactive min-w-0 p-3.5 reg-fade-up reg-fade-${Math.min(idx + 1, 4)}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                border: '1px solid color-mix(in srgb, var(--color-primary) 22%, transparent)',
                color: 'var(--color-primary)',
              }}
            >
              <item.icon className="h-[18px] w-[18px]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="reg-caption">{item.label}</p>
              <p className="mt-0.5 truncate text-sm font-medium text-[var(--color-text-primary)]">
                {item.value}
              </p>
            </div>
          </div>

          {item.progress && (
            <div className="mt-2.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)]">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${item.progress.pct}%`,
                    background: 'linear-gradient(90deg, var(--color-primary), var(--color-accent))',
                  }}
                />
              </div>
              {item.progress.waitlist > 0 && (
                <p className="mt-1 text-[11px] font-medium" style={{ color: 'var(--color-warning)' }}>
 +{item.progress.waitlist} в листе ожидания
                </p>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
