import { useState } from 'react';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import {
  Clock,
  XCircle,
  CheckCircle2,
  AlertTriangle,
  CalendarDays,
  MapPin,
  User,
  Copy,
  Check,
  ChevronDown,
  ExternalLink,
  Mail,
  Ticket,
} from 'lucide-react';
import MapField from '../MapField';
import {
  formatRuDateTime,
  type RegistrationSubmitResult,
  type TimeLeft,
} from './publicRegUtils';

export function RegLoadingScreen({ isEmbed }: { isEmbed: boolean }) {
  return (
    <div className={`relative reg-scope ${isEmbed ? 'p-3' : 'min-h-screen px-4 py-8 sm:py-12'}`}>
      {!isEmbed && <div className="reg-aura" aria-hidden="true" />}
      <div className={`relative z-10 mx-auto w-full ${isEmbed ? 'space-y-4' : 'max-w-5xl space-y-6'}`}>
        <div className="animate-pulse space-y-3">
          <div className="h-28 w-full rounded-[20px] bg-[color-mix(in_srgb,var(--color-text-primary)_6%,transparent)] sm:h-40" />
          <div className="h-5 w-24 rounded-lg bg-[color-mix(in_srgb,var(--color-text-primary)_6%,transparent)]" />
          <div className="h-9 w-2/3 rounded-xl bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)]" />
        </div>
        <div className={`grid gap-6 ${!isEmbed ? 'lg:grid-cols-5' : ''}`}>
          <div className={!isEmbed ? 'lg:col-span-3' : ''}>
            <div className="reg-card p-6 sm:p-8 space-y-5 animate-pulse">
              <div className="h-6 w-40 rounded-lg bg-[color-mix(in_srgb,var(--color-text-primary)_7%,transparent)]" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="h-11 rounded-xl bg-[color-mix(in_srgb,var(--color-text-primary)_5%,transparent)]" />
                <div className="h-11 rounded-xl bg-[color-mix(in_srgb,var(--color-text-primary)_5%,transparent)]" />
              </div>
              <div className="h-11 rounded-xl bg-[color-mix(in_srgb,var(--color-text-primary)_5%,transparent)]" />
              <div className="h-11 rounded-xl bg-[color-mix(in_srgb,var(--color-text-primary)_5%,transparent)]" />
              <div className="h-12 rounded-xl bg-[color-mix(in_srgb,var(--color-primary)_14%,transparent)]" />
            </div>
          </div>
          {!isEmbed && (
            <div className="lg:col-span-2 space-y-4 animate-pulse">
              <div className="reg-card h-44" />
              <div className="reg-card h-36" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function RegErrorScreen({ error, isEmbed }: { error: string; isEmbed: boolean }) {
  const isDraft = error === 'DRAFT';
  return (
    <div className={`relative reg-scope flex items-center justify-center ${isEmbed ? 'p-3' : 'min-h-screen p-4'}`}>
      {!isEmbed && <div className="reg-aura" aria-hidden="true" />}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.32, 0.72, 0, 1] }}
        className="reg-shell w-full max-w-md"
      >
        <div className="reg-core px-6 py-8 text-center sm:px-8 sm:py-10">
          <div
            className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{
              background: isDraft
                ? 'color-mix(in srgb, var(--color-text-primary) 7%, transparent)'
                : 'color-mix(in srgb, var(--color-danger) 12%, transparent)',
              border: isDraft
                ? '1px solid var(--reg-hairline)'
                : '1px solid color-mix(in srgb, var(--color-danger) 28%, transparent)',
            }}
          >
            {isDraft ? (
              <Clock className="h-6 w-6 text-[var(--reg-text-muted)]" />
            ) : (
              <XCircle className="h-6 w-6" style={{ color: 'var(--color-danger)' }} />
            )}
          </div>
          <p className="reg-caption mb-2" style={{ color: isDraft ? 'var(--reg-text-muted)' : 'var(--color-danger)' }}>
            {isDraft ? 'Черновик' : 'Ошибка'}
          </p>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {isDraft ? 'Форма ещё не опубликована' : 'Регистрация не найдена'}
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[var(--reg-text-soft)]">
            {isDraft
              ? 'Организатор ещё не открыл эту регистрацию. Пожалуйста, зайдите позже.'
              : error || 'Проверьте правильность ссылки или обратитесь к организатору.'}
          </p>
        </div>
      </motion.div>
    </div>
  );
}

function EventMetaChips({ reg }: { reg: any }) {
  const dateLabel = formatRuDateTime(reg?.eventDate, reg?.eventTime);
  return (
    <div className="mx-auto mt-7 flex max-w-xl flex-wrap items-center justify-center gap-2.5">
      {reg?.organizer && (
        <div className="reg-inset inline-flex items-center gap-2 px-3.5 py-2 text-sm text-[var(--color-text-primary)]">
          <User className="h-4 w-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
          <span className="truncate max-w-[220px]">{reg.organizer}</span>
        </div>
      )}
      {reg?.location && (
        <div className="reg-inset inline-flex items-center gap-2 px-3.5 py-2 text-sm text-[var(--color-text-primary)]">
          <MapPin className="h-4 w-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
          <span className="truncate max-w-[240px]">{reg.location}</span>
        </div>
      )}
      {dateLabel && (
        <div className="reg-inset inline-flex items-center gap-2 px-3.5 py-2 text-sm text-[var(--color-text-primary)]">
          <CalendarDays className="h-4 w-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
          <span className="truncate max-w-[260px]">{dateLabel}</span>
        </div>
      )}
    </div>
  );
}

/** Coming soon screen — useform FormComingSoon layout in NEXUS colors */
export function RegComingSoonScreen({ reg, timeLeft, isEmbed }: { reg: any; timeLeft: TimeLeft; isEmbed: boolean }) {
  const units = [
    { value: String(timeLeft.days), label: 'дней' },
    { value: String(timeLeft.hours).padStart(2, '0'), label: 'часов' },
    { value: String(timeLeft.minutes).padStart(2, '0'), label: 'минут' },
    { value: String(timeLeft.seconds).padStart(2, '0'), label: 'секунд' },
  ];

  return (
    <div className={`relative reg-scope flex items-center justify-center ${isEmbed ? 'p-3' : 'min-h-screen p-4 sm:p-8'}`}>
      {!isEmbed && <div className="reg-aura" aria-hidden="true" />}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.32, 0.72, 0, 1] }}
        className="reg-shell w-full max-w-3xl"
      >
        <div className="reg-core relative overflow-hidden px-6 py-10 text-center sm:px-12 sm:py-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: 'radial-gradient(ellipse at top, color-mix(in srgb, var(--color-primary) 16%, transparent), transparent 62%)',
            }}
          />
          <div className="relative">
            <p className="reg-caption mb-3 tracking-[0.18em]" style={{ color: 'var(--color-primary)' }}>
              Скоро открытие
            </p>
            <h1 className="text-2xl font-bold tracking-[-0.025em] break-words text-[var(--color-text-primary)] sm:text-4xl lg:text-5xl">
              {reg?.title || 'Регистрация'}
            </h1>
            {reg?.description && (
              <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[var(--reg-text-soft)] sm:text-base">
                {(reg.description || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().split('\n')[0]}
              </p>
            )}

            <EventMetaChips reg={reg} />

            <div className="mt-10">
              <p className="reg-caption mb-4 tracking-[0.16em]">Форма откроется через</p>
              <div className={`mx-auto grid max-w-lg gap-3 ${isEmbed ? 'grid-cols-4 gap-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
                {units.map((u) => (
                  <div
                    key={u.label}
                    className="reg-inset rounded-2xl px-2 py-4 text-center"
                  >
                    <div className="font-mono text-2xl font-bold leading-none tabular-nums text-[var(--color-text-primary)] sm:text-4xl">
                      {u.value}
                    </div>
                    <div className="mt-2 text-[10px] uppercase tracking-wider text-[var(--reg-text-muted)] sm:text-[11px]">
                      {u.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {reg?.registrationStart && (
              <p className="mt-6 text-xs text-[var(--reg-text-muted)]">
                Старт: {new Date(reg.registrationStart).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
            <p className="mt-2 text-xs text-[var(--reg-text-muted)]">
              Страница обновится автоматически, когда форма откроется
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/** Closed screen — useform FormClosedView layout in NEXUS colors */
export function RegClosedScreen({ reg, isEmbed }: { reg: any; isEmbed: boolean }) {
  return (
    <div className={`relative reg-scope flex items-center justify-center ${isEmbed ? 'p-3' : 'min-h-screen p-4 sm:p-8'}`}>
      {!isEmbed && <div className="reg-aura" aria-hidden="true" />}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.32, 0.72, 0, 1] }}
        className="reg-shell w-full max-w-3xl"
      >
        <div className="reg-core relative overflow-hidden px-6 py-10 text-center sm:px-12 sm:py-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: 'radial-gradient(ellipse at top, color-mix(in srgb, var(--color-danger) 10%, transparent), transparent 62%)',
            }}
          />
          <div className="relative">
            <div
              className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full"
              style={{
                border: '1px solid var(--reg-hairline-strong)',
                background: 'var(--reg-inset-bg)',
              }}
            >
              <Clock className="h-6 w-6 text-[var(--reg-text-muted)]" />
            </div>
            <p className="reg-caption mb-3 tracking-[0.18em]">Приём заявок завершён</p>
            <h1 className="text-2xl font-bold tracking-[-0.025em] break-words text-[var(--color-text-primary)] sm:text-4xl lg:text-5xl">
              {reg?.title || 'Регистрация'}
            </h1>
            {reg?.description && (
              <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[var(--reg-text-soft)] sm:text-base">
                {(reg.description || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().split('\n')[0]}
              </p>
            )}
            <p className="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-[var(--color-text-primary)] sm:text-base">
              {reg?.closedMessage || 'К сожалению, регистрация закрыта. Все места заняты или срок приёма заявок истёк.'}
            </p>
            <EventMetaChips reg={reg} />
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--reg-hairline)] py-2.5 last:border-0">
      <span className="reg-caption">{label}</span>
      <span className="text-right text-sm font-medium text-[var(--color-text-primary)] break-all">{value}</span>
    </div>
  );
}

/** Success screen — useform SubmittedState layout in NEXUS colors */
export function RegSubmittedScreen({
  reg,
  result,
  contactFullName,
  contactEmail,
  contactPhone,
  isEmbed,
}: {
  reg: any;
  result: RegistrationSubmitResult;
  contactFullName: string;
  contactEmail: string;
  contactPhone: string;
  isEmbed: boolean;
}) {
  const [copiedCancel, setCopiedCancel] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);

  const isRegistered = result.status === 'registered';
  const cancelUrl = result.cancelToken ? `${window.location.origin}/reg/cancel/${result.cancelToken}` : '';

  const coords = (() => {
    if (!reg?.mapCoords || reg?.showMap === 0) return null;
    try {
      const c = JSON.parse(reg.mapCoords);
      if (typeof c.lat === 'number' && typeof c.lng === 'number') return c as { lat: number; lng: number };
    } catch { /* ignore */ }
    return null;
  })();

  const copyText = async (text: string, mode: 'cancel' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (mode === 'cancel') {
      setCopiedCancel(true);
      window.setTimeout(() => setCopiedCancel(false), 2000);
    } else {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  return (
    <div className={`relative reg-scope flex items-center justify-center ${isEmbed ? 'p-3' : 'min-h-screen px-4 py-10'}`}>
      {!isEmbed && <div className="reg-aura" aria-hidden="true" />}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.32, 0.72, 0, 1] }}
        className="mx-auto w-full max-w-lg space-y-4"
      >
        {/* Header status */}
        <div className="text-center">
          {isRegistered ? (
            <>
              <div
                className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
                style={{
                  background: 'color-mix(in srgb, var(--color-primary) 15%, transparent)',
                  border: '1px solid color-mix(in srgb, var(--color-primary) 32%, transparent)',
                  boxShadow: '0 0 28px var(--color-glow)',
                }}
              >
                <CheckCircle2 className="h-7 w-7" style={{ color: 'var(--color-primary)' }} />
              </div>
              <h2 className="text-xl font-semibold tracking-[-0.02em]" style={{ color: 'var(--color-primary)' }}>
                Вы зарегистрированы!
              </h2>
              {result.position > 0 && (
                <p className="mt-2 text-sm text-[var(--reg-text-soft)]">
                  Ваш номер участника:{' '}
                  <span className="font-mono text-base font-bold text-[var(--color-text-primary)]">#{result.position}</span>
                </p>
              )}
            </>
          ) : (
            <>
              <div
                className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
                style={{
                  background: 'color-mix(in srgb, var(--color-warning) 15%, transparent)',
                  border: '1px solid color-mix(in srgb, var(--color-warning) 32%, transparent)',
                }}
              >
                <AlertTriangle className="h-7 w-7" style={{ color: 'var(--color-warning)' }} />
              </div>
              <h2 className="text-xl font-semibold tracking-[-0.02em]" style={{ color: 'var(--color-warning)' }}>
                Вы в листе ожидания
              </h2>
              <p className="mt-2 text-sm text-[var(--reg-text-soft)]">
                Места закончились, мы сообщим вам, если место освободится.
              </p>
              {result.position > 0 && (
                <p className="mt-2 text-sm text-[var(--reg-text-soft)]">
                  Ваша позиция:{' '}
                  <span className="font-mono font-bold text-[var(--color-text-primary)]">#{result.position}</span>
                </p>
              )}
            </>
          )}
        </div>

        {/* Event summary card (useform SubmittedState pattern) */}
        {(reg?.title || reg?.eventDate || reg?.location) && (
          <div className="reg-card p-5 space-y-3">
            <h3 className="text-base font-semibold text-[var(--color-text-primary)]">{reg?.title}</h3>
            {reg?.organizer && (
              <p className="text-sm text-[var(--reg-text-soft)]">
                Организатор: <span className="font-medium text-[var(--color-text-primary)]">{reg.organizer}</span>
              </p>
            )}
            {(reg?.eventDate || reg?.eventTime) && (
              <div className="flex items-center gap-2 text-sm text-[var(--reg-text-soft)]">
                <CalendarDays className="h-4 w-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
                <span>{formatRuDateTime(reg?.eventDate, reg?.eventTime)}</span>
              </div>
            )}
            {reg?.location && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm text-[var(--reg-text-soft)]">
                  <MapPin className="h-4 w-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
                  <span>{reg.location}</span>
                </div>
                {coords && (
                  <div className="overflow-hidden rounded-xl border border-[var(--reg-hairline)]">
                    <button
                      type="button"
                      onClick={() => setMapOpen((v) => !v)}
                      aria-expanded={mapOpen}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs font-medium text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_4%,transparent)] transition-colors"
                    >
                      <span>{mapOpen ? 'Скрыть карту' : 'Показать на карте'}</span>
                      <ChevronDown className={`h-4 w-4 text-[var(--reg-text-muted)] transition-transform ${mapOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {mapOpen && (
                      <div className="border-t border-[var(--reg-hairline)]">
                        <MapField value={reg.mapCoords} label={reg.location || 'Место проведения'} />
                        <a
                          href={`https://yandex.ru/maps/?pt=${coords.lng},${coords.lat}&z=15&l=map`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium hover:underline"
                          style={{ color: 'var(--color-primary)' }}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Открыть в Яндекс.Картах
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* QR pass + confirm code */}
        {(result.checkinToken || result.confirmCode) && (
          <div className="reg-card p-5 text-center space-y-4">
            <p className="reg-caption flex items-center justify-center gap-1.5" style={{ color: 'var(--color-primary)' }}>
              <Ticket className="h-3.5 w-3.5" />
              {result.checkinToken ? 'Пропуск на мероприятие' : 'Код подтверждения'}
            </p>
            {result.checkinToken && (
              <div className="flex justify-center">
                <div className="rounded-2xl bg-white p-3.5 shadow-md">
                  <QRCodeSVG value={`${window.location.origin}/reg/checkin/${result.checkinToken}`} size={150} level="M" />
                </div>
              </div>
            )}
            <p className="text-xs text-[var(--reg-text-muted)]">
              {result.checkinToken ? 'Покажите QR-код организатору при входе' : 'Назовите этот код организатору при входе'}
            </p>
            {result.confirmCode && (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <div className="reg-inset inline-flex items-center gap-3 px-5 py-2.5">
                  <span className="font-mono text-2xl font-bold tracking-[0.28em]" style={{ color: 'var(--color-primary)' }}>
                    {result.confirmCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(result.confirmCode!, 'code')}
                  className="reg-btn-outline min-h-[40px] px-3 text-xs"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5 text-[var(--color-primary)]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedCode ? 'Скопировано' : 'Копировать'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Registered-as contact summary (useform DataRow pattern) */}
        <div className="reg-card p-5">
          <p className="reg-caption mb-2">Вы зарегистрированы как</p>
          {contactFullName && <DataRow label="ФИО" value={contactFullName} />}
          {contactEmail && <DataRow label="E-mail" value={contactEmail} />}
          {contactPhone && <DataRow label="Телефон" value={contactPhone} />}
        </div>

        {/* Cancel link */}
        {cancelUrl && (
          <div className="reg-inset p-4 space-y-2">
            <p className="reg-caption">Ссылка для отмены регистрации</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-lg bg-[color-mix(in_srgb,var(--color-text-primary)_4%,transparent)] px-3 py-2 font-mono text-[11px] text-[var(--reg-text-muted)] border border-[var(--reg-hairline)]">
                {cancelUrl}
              </code>
              <button
                type="button"
                onClick={() => copyText(cancelUrl, 'cancel')}
                className="reg-btn-outline min-h-[38px] shrink-0 px-3 text-xs"
              >
                {copiedCancel ? <Check className="h-3.5 w-3.5 text-[var(--color-primary)]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCancel ? 'Скопировано' : 'Копировать'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Email notice */}
        {contactEmail && (
          <div className="reg-inset flex items-center justify-center gap-2.5 px-4 py-3 text-center text-xs text-[var(--reg-text-muted)]">
            <Mail className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-primary)' }} />
            <span>
              Подробности отправлены на <strong className="font-medium text-[var(--color-text-primary)]">{contactEmail}</strong>
            </span>
          </div>
        )}
      </motion.div>
    </div>
  );
}
