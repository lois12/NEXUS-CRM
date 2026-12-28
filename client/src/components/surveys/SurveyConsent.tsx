import { ShieldCheck } from 'lucide-react';

/** Privacy / PD consent checkbox in useform design (NEXUS CRM colors) */
export default function SurveyConsent({
  checked,
  onChange,
  errors,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  errors?: { privacy?: string };
}) {
  return (
    <div className="space-y-1.5">
      <div
        className="rounded-xl border px-4 py-3.5 transition-colors"
        style={{
          borderColor: errors?.privacy
            ? 'color-mix(in srgb, var(--color-danger) 55%, transparent)'
            : checked
            ? 'color-mix(in srgb, var(--color-primary) 36%, transparent)'
            : 'var(--reg-hairline)',
          background: checked
            ? 'color-mix(in srgb, var(--color-primary) 5%, transparent)'
            : 'var(--reg-inset-bg)',
        }}
      >
        <label className="flex cursor-pointer items-start gap-3 select-none">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="sr-only"
          />
          <span className={`reg-checkmark mt-0.5 ${checked ? 'is-checked' : ''}`}>
            {checked && (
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
              Я согласен(на) с{' '}
              <a
                href="/privacy-policy.html"
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="font-medium underline underline-offset-2 hover:opacity-80"
                style={{ color: 'var(--color-primary)' }}
              >
                Политикой конфиденциальности
              </a>{' '}
              и{' '}
              <a
                href="/privacy-policy.html"
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="font-medium underline underline-offset-2 hover:opacity-80"
                style={{ color: 'var(--color-primary)' }}
              >
                Политикой обработки персональных данных
              </a>{' '}
              (152-ФЗ).
            </span>
          </span>
        </label>
      </div>
      {errors?.privacy && <p className="text-xs text-[var(--color-danger)]">{errors.privacy}</p>}
    </div>
  );
}
