import { useMemo } from 'react';
import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react';
import type { RegistrationField } from '../../../types';
import FieldRenderer from '../FieldRenderer';
import { LAYOUT_FIELD_TYPES, safeParseObj } from './publicRegUtils';

interface RegFormCardProps {
  fields: RegistrationField[];
  answers: Record<string, string>;
  onAnswerChange: (fieldId: string, val: string) => void;
  contactLastName: string;
  onLastNameChange: (v: string) => void;
  contactFirstName: string;
  onFirstNameChange: (v: string) => void;
  contactPatronymic: string;
  onPatronymicChange: (v: string) => void;
  contactEmail: string;
  onEmailChange: (v: string) => void;
  contactPhone: string;
  onPhoneChange: (v: string) => void;
  privacyConsent: boolean;
  onPrivacyConsentChange: (v: boolean) => void;
  fieldErrors: Record<string, string>;
  isFull: boolean;
  submitting: boolean;
  onSubmit: () => void;
  isEmbed: boolean;
}

export function isFieldVisible(field: RegistrationField, answers: Record<string, string>): boolean {
  const s = safeParseObj(field.settings);
  if (!s.showIf || !s.showIf.fieldId) return true;
  const depValue = answers[s.showIf.fieldId] || '';
  const op = s.showIf.operator || 'equals';
  const target = s.showIf.value || '';
  if (op === 'equals') return depValue === target;
  if (op === 'not_equals') return depValue !== target;
  if (op === 'contains') return depValue.includes(target);
  if (op === 'not_empty') return depValue.length > 0;
  if (op === 'empty') return depValue.length === 0;
  return true;
}

function ButtonArrowIcon() {
  return (
    <span aria-hidden="true" className="reg-btn-arrow">
      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <path
          d="M2.5 7h9M8 3.5 11.5 7 8 10.5"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export default function RegFormCard({
  fields,
  answers,
  onAnswerChange,
  contactLastName,
  onLastNameChange,
  contactFirstName,
  onFirstNameChange,
  contactPatronymic,
  onPatronymicChange,
  contactEmail,
  onEmailChange,
  contactPhone,
  onPhoneChange,
  privacyConsent,
  onPrivacyConsentChange,
  fieldErrors,
  isFull,
  submitting,
  onSubmit,
  isEmbed,
}: RegFormCardProps) {
  const visibleFields = useMemo(
    () => fields.filter((f) => isFieldVisible(f, answers)),
    [fields, answers]
  );

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <div className={isEmbed ? 'w-full' : 'lg:col-span-3'}>
      <div className={`reg-card ${isEmbed ? 'p-4 sm:p-6' : 'p-5 sm:p-7 lg:p-8'} reg-fade-up reg-fade-2`}>
        {/* Header */}
        <div className="mb-6">
          <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {isFull ? 'Запись в лист ожидания' : 'Форма регистрации'}
          </h2>
          <p className="mt-1 text-xs text-[var(--reg-text-muted)]">
            Поля, отмеченные <span className="reg-required">*</span>, обязательны для заполнения
          </p>
        </div>

        <form noValidate onSubmit={handleFormSubmit} className="space-y-7">
          {/* Personal & Contact grid — clean useform 12-col layout */}
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-6">
                <label htmlFor="reg-lastname" className="reg-label">
                  Фамилия<span className="reg-required">*</span>
                </label>
                <input
                  id="reg-lastname"
                  data-reg-field="_lastName"
                  autoComplete="family-name"
                  value={contactLastName}
                  onChange={(e) => onLastNameChange(e.target.value)}
                  placeholder="Иванов"
                  className={`reg-field ${fieldErrors['_lastName'] ? 'has-error' : ''}`}
                />
                {fieldErrors['_lastName'] && (
                  <p className="text-xs text-[var(--color-danger)]">{fieldErrors['_lastName']}</p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-6">
                <label htmlFor="reg-firstname" className="reg-label">
                  Имя<span className="reg-required">*</span>
                </label>
                <input
                  id="reg-firstname"
                  data-reg-field="_firstName"
                  autoComplete="given-name"
                  value={contactFirstName}
                  onChange={(e) => onFirstNameChange(e.target.value)}
                  placeholder="Иван"
                  className={`reg-field ${fieldErrors['_firstName'] ? 'has-error' : ''}`}
                />
                {fieldErrors['_firstName'] && (
                  <p className="text-xs text-[var(--color-danger)]">{fieldErrors['_firstName']}</p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-12">
                <label htmlFor="reg-patronymic" className="reg-label">
                  Отчество <span className="text-xs font-normal text-[var(--reg-text-muted)]">(необязательно)</span>
                </label>
                <input
                  id="reg-patronymic"
                  data-reg-field="_patronymic"
                  autoComplete="additional-name"
                  value={contactPatronymic}
                  onChange={(e) => onPatronymicChange(e.target.value)}
                  placeholder="Иванович"
                  className="reg-field"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 border-t border-[var(--reg-hairline)] pt-5">
              <div className="space-y-1.5 sm:col-span-6">
                <label htmlFor="reg-email" className="reg-label">
                  E-mail<span className="reg-required">*</span>
                </label>
                <input
                  id="reg-email"
                  data-reg-field="_email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={contactEmail}
                  onChange={(e) => onEmailChange(e.target.value)}
                  placeholder="name@example.com"
                  className={`reg-field ${fieldErrors['_email'] ? 'has-error' : ''}`}
                />
                {fieldErrors['_email'] && (
                  <p className="text-xs text-[var(--color-danger)]">{fieldErrors['_email']}</p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-6">
                <label htmlFor="reg-phone" className="reg-label">
                  Телефон <span className="text-xs font-normal text-[var(--reg-text-muted)]">(необязательно)</span>
                </label>
                <input
                  id="reg-phone"
                  data-reg-field="_phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  value={contactPhone}
                  onChange={(e) => onPhoneChange(e.target.value)}
                  placeholder="+7 (999) 123-45-67"
                  className="reg-field"
                />
              </div>
            </div>
          </div>

          {/* Custom fields */}
          {visibleFields.length > 0 && (
            <div className="space-y-5 border-t border-[var(--reg-hairline)] pt-5">
              {visibleFields.map((field) => {
                const isLayout = LAYOUT_FIELD_TYPES.includes(field.type);
                if (isLayout) {
                  return (
                    <div key={field.id} className="py-1">
                      <FieldRenderer
                        field={field}
                        value={answers[field.id] || ''}
                        onChange={(val) => onAnswerChange(field.id, val)}
                        error={fieldErrors[field.id]}
                      />
                    </div>
                  );
                }
                const selfLabeled = field.type === 'checkbox' || field.type === 'acknowledgment';
                return (
                  <div key={field.id} data-reg-field={field.id} className="space-y-1.5">
                    {!selfLabeled && (
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="reg-label">
                          {field.label}
                          {field.required === 1 && <span className="reg-required">*</span>}
                        </span>
                      </div>
                    )}
                    <FieldRenderer
                      field={field}
                      hideLabel={!selfLabeled}
                      value={answers[field.id] || ''}
                      onChange={(val) => onAnswerChange(field.id, val)}
                      error={fieldErrors[field.id]}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Privacy consent — useform LegalFields design */}
          <div className="border-t border-[var(--reg-hairline)] pt-5">
            <div
              data-reg-field="_privacy"
              className="rounded-xl border px-4 py-3.5 transition-colors"
              style={{
                borderColor: fieldErrors['_privacy']
                  ? 'color-mix(in srgb, var(--color-danger) 55%, transparent)'
                  : privacyConsent
                  ? 'color-mix(in srgb, var(--color-primary) 36%, transparent)'
                  : 'var(--reg-hairline)',
                background: privacyConsent
                  ? 'color-mix(in srgb, var(--color-primary) 5%, transparent)'
                  : 'var(--reg-inset-bg)',
              }}
            >
              <label className="flex cursor-pointer items-start gap-3 select-none">
                <input
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(e) => onPrivacyConsentChange(e.target.checked)}
                  className="sr-only"
                />
                <span className={`reg-checkmark mt-0.5 ${privacyConsent ? 'is-checked' : ''}`}>
                  {privacyConsent && (
                    <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <path d="M2.5 7.2 5.6 10.2 11.5 3.8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="mb-1 flex items-center gap-1.5 reg-caption" style={{ color: 'var(--color-primary)' }}>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Обработка персональных данных
                  </span>
                  <span className="block text-xs leading-relaxed text-[var(--reg-text-soft)]">
                    Я ознакомлен(а) с{' '}
                    <a
                      href="/privacy-policy.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="font-medium underline underline-offset-2 transition-colors hover:opacity-80"
                      style={{ color: 'var(--color-primary)' }}
                    >
                      политикой конфиденциальности
                    </a>{' '}
                    и даю согласие на обработку персональных данных в соответствии с Федеральным законом №152-ФЗ «О персональных данных».
                  </span>
                </span>
              </label>
            </div>
            {fieldErrors['_privacy'] && (
              <p className="mt-1.5 text-xs text-[var(--color-danger)]">{fieldErrors['_privacy']}</p>
            )}
          </div>

          {/* Submit error banner */}
          {fieldErrors['_submit'] && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl px-4 py-3 text-xs font-medium"
              style={{
                background: 'color-mix(in srgb, var(--color-danger) 10%, transparent)',
                border: '1px solid color-mix(in srgb, var(--color-danger) 34%, transparent)',
                color: 'var(--color-danger)',
              }}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{fieldErrors['_submit']}</span>
            </div>
          )}

          {/* Sticky submit button (useform AllFieldsForm pattern — ONLY button sticks, never the fields!) */}
          <div className="reg-sticky-submit">
            <button
              type="submit"
              disabled={submitting}
              className="reg-btn-primary w-full"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Отправка…</span>
                </>
              ) : (
                <>
                  <span>{isFull ? 'Встать в лист ожидания' : 'Зарегистрироваться'}</span>
                  <ButtonArrowIcon />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
