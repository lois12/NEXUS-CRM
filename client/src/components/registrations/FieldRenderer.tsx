import { useRef, useEffect, useState } from 'react';
import { ExternalLink, Upload, X } from 'lucide-react';
import { RegistrationField } from '../../types';

interface FieldRendererProps {
  field: RegistrationField;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hideLabel?: boolean;
}

const CheckIcon = () => (
  <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path d="M2.5 7.2 5.6 10.2 11.5 3.8" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function FieldRenderer({ field, value, onChange, error, hideLabel = false }: FieldRendererProps) {
  const settings: Record<string, any> = (() => {
    const s = field.settings;
    if (typeof s === 'object' && s !== null && !Array.isArray(s)) return s;
    if (typeof s === 'string' && s.length > 0 && s[0] === '{') {
      try {
        const p = JSON.parse(s);
        return typeof p === 'object' && p !== null && !Array.isArray(p) ? p : {};
      } catch {
        return {};
      }
    }
    return {};
  })();
  const options: string[] = (() => {
    const o = field.options;
    if (Array.isArray(o)) return o;
    if (typeof o === 'string' && o.length > 0 && o[0] === '[') {
      try {
        const p = JSON.parse(o);
        return Array.isArray(p) ? p : [];
      } catch {
        return [];
      }
    }
    return [];
  })();

  const baseClass = `reg-field ${error ? 'has-error' : ''}`;

  // ── Layout types ──
  if (field.type === 'heading') {
    return (
      <h3 className="border-b border-[var(--reg-hairline)] pb-2 text-lg font-semibold tracking-[-0.015em] text-[var(--color-text-primary)]">
        {field.label}
      </h3>
    );
  }
  if (field.type === 'paragraph') {
    return (
      <p className="text-sm leading-relaxed text-[var(--reg-text-soft)] whitespace-pre-wrap">
        {field.label}
      </p>
    );
  }
  if (field.type === 'divider') {
    return <hr className="my-2 border-0 h-px bg-[var(--reg-hairline)]" />;
  }
  if (field.type === 'page_break') {
    return (
      <div className="flex items-center gap-3 py-3">
        <div className="h-px flex-1 bg-[var(--reg-hairline)]" />
        <span className="reg-badge reg-cut-xs text-[10px]">{field.label || 'Следующий раздел'}</span>
        <div className="h-px flex-1 bg-[var(--reg-hairline)]" />
      </div>
    );
  }
  if (field.type === 'link_block') {
    const url = settings.url || '#';
    const linkText = settings.linkText || field.label || 'Перейти по ссылке';
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="reg-btn-outline inline-flex"
        style={{ color: 'var(--color-primary)' }}
      >
        <ExternalLink className="h-4 w-4" />
        <span>{linkText}</span>
      </a>
    );
  }
  if (field.type === 'button_block') {
    const btnUrl = settings.url || '#';
    const btnText = settings.buttonText || field.label || 'Перейти';
    return (
      <a href={btnUrl} target="_blank" rel="noopener noreferrer" className="reg-btn-primary block w-full text-center no-underline">
        <span>{btnText}</span>
      </a>
    );
  }
  if (field.type === 'acknowledgment') {
    const checked = value === 'true';
    return (
      <label
        className="flex cursor-pointer items-start gap-3 rounded-xl px-4 py-3.5 transition-colors select-none"
        style={{
          border: checked ? '1px solid color-mix(in srgb, var(--color-primary) 36%, transparent)' : '1px solid var(--reg-hairline)',
          background: checked ? 'color-mix(in srgb, var(--color-primary) 5%, transparent)' : 'var(--reg-inset-bg)',
        }}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => onChange(checked ? '' : 'true')}
          className="sr-only"
        />
        <span className={`reg-checkmark mt-0.5 ${checked ? 'is-checked' : ''}`}>
          {checked && <CheckIcon />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-[var(--color-text-primary)]">
            Ознакомлен(а)
            {field.required === 1 && <span className="reg-required">*</span>}
          </span>
          {field.label && field.label !== 'Ознакомлен(а)' && (
            <span className="mt-0.5 block text-xs text-[var(--reg-text-soft)]">{field.label}</span>
          )}
        </span>
      </label>
    );
  }

  const renderInput = () => {
    switch (field.type) {
      case 'text_short':
        return (
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder || 'Введите ответ'}
            maxLength={settings.maxLength || 500}
            className={baseClass}
          />
        );

      case 'text_long':
        return (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder || 'Введите ответ'}
            rows={settings.rows || 4}
            maxLength={settings.maxLength || 5000}
            className={`${baseClass} resize-y min-h-[96px]`}
          />
        );

      case 'email':
        return (
          <input
            type="email"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder || 'name@example.com'}
            className={baseClass}
          />
        );

      case 'phone':
        return (
          <input
            type="tel"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder || '+7 (999) 123-45-67'}
            className={baseClass}
          />
        );

      case 'number':
        return (
          <input
            type="number"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder || '0'}
            min={settings.min}
            max={settings.max}
            step={settings.step || 1}
            className={baseClass}
          />
        );

      case 'date':
        return <input type="date" value={value} onChange={(e) => onChange(e.target.value)} className={baseClass} />;

      case 'datetime':
        return <input type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} className={baseClass} />;

      case 'time':
        return <input type="time" value={value} onChange={(e) => onChange(e.target.value)} className={baseClass} />;

      case 'url':
        return (
          <input
            type="url"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder || 'https://'}
            className={baseClass}
          />
        );

      case 'address':
        return (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder || 'Город, улица, дом'}
            rows={2}
            className={`${baseClass} resize-none`}
          />
        );

      case 'color':
        return (
          <div className="reg-inset inline-flex items-center gap-3 px-3.5 py-2">
            <input
              type="color"
              value={value || '#00ff88'}
              onChange={(e) => onChange(e.target.value)}
              className="h-8 w-8 cursor-pointer rounded-lg border-0 bg-transparent"
            />
            <span className="font-mono text-sm text-[var(--color-text-primary)]">{value || '#00ff88'}</span>
          </div>
        );

      case 'slider': {
        const min = settings.min ?? 0;
        const max = settings.max ?? 100;
        const step = settings.step ?? 1;
        const current = value ? Number(value) : min;
        return (
          <div className="reg-inset space-y-2.5 px-4 py-3">
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={current}
              onChange={(e) => onChange(e.target.value)}
              className="w-full"
            />
            <div className="flex items-center justify-between text-xs text-[var(--reg-text-muted)]">
              <span>{min}</span>
              <span className="font-mono text-sm font-bold" style={{ color: 'var(--color-primary)' }}>
                {current}
              </span>
              <span>{max}</span>
            </div>
          </div>
        );
      }

      case 'linear_scale': {
        const max = settings.max || 5;
        const labels = settings.labels || ['Не согласен', 'Согласен'];
        const current = parseInt(value) || 0;
        return (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--reg-text-muted)]">
              <span>{labels[0] || ''}</span>
              <span>{labels[1] || ''}</span>
            </div>
            <div className="flex gap-1.5">
              {Array.from({ length: max }, (_, i) => {
                const active = current === i + 1;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onChange(String(i + 1))}
                    className="flex-1 rounded-xl py-2.5 font-mono text-sm font-semibold transition-all"
                    style={
                      active
                        ? { background: 'var(--color-primary)', color: 'var(--reg-on-primary, #000)', boxShadow: '0 0 16px var(--color-glow)' }
                        : { background: 'var(--reg-inset-bg)', color: 'var(--color-text-primary)', border: '1px solid var(--reg-hairline)' }
                    }
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
        );
      }

      case 'nps': {
        const current = parseInt(value) || -1;
        return (
          <div className="space-y-2">
            <div className="grid grid-cols-11 gap-1">
              {Array.from({ length: 11 }, (_, i) => {
                const hue = (i / 10) * 120;
                const isSelected = current === i;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onChange(String(i))}
                    className="rounded-lg py-2 font-mono text-xs font-bold transition-all"
                    style={
                      isSelected
                        ? { background: `hsl(${hue}, 78%, 52%)`, color: '#000' }
                        : { background: 'var(--reg-inset-bg)', color: 'var(--color-text-primary)', border: '1px solid var(--reg-hairline)' }
                    }
                  >
                    {i}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-between text-[11px] text-[var(--reg-text-muted)]">
              <span>Не буду рекомендовать</span>
              <span>Обязательно порекомендую</span>
            </div>
          </div>
        );
      }

      case 'select_single':
        return (
          <div className="space-y-2">
            {options.map((opt, i) => {
              const selected = value === opt;
              return (
                <label
                  key={i}
                  className="flex cursor-pointer items-center gap-3 rounded-xl px-4 py-3 transition-all select-none"
                  style={{
                    border: selected ? '1px solid color-mix(in srgb, var(--color-primary) 40%, transparent)' : '1px solid var(--reg-hairline)',
                    background: selected ? 'color-mix(in srgb, var(--color-primary) 6%, transparent)' : 'var(--reg-inset-bg)',
                  }}
                >
                  <input
                    type="radio"
                    name={`field-${field.id}`}
                    value={opt}
                    checked={selected}
                    onChange={() => onChange(opt)}
                    className="sr-only"
                  />
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors"
                    style={{ borderColor: selected ? 'var(--color-primary)' : 'var(--reg-hairline-strong)' }}
                  >
                    {selected && <span className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--color-primary)' }} />}
                  </span>
                  <span className="text-sm text-[var(--color-text-primary)]">{opt}</span>
                </label>
              );
            })}
          </div>
        );

      case 'select_multi': {
        const selected: string[] = (() => {
          try {
            return value ? JSON.parse(value) : [];
          } catch {
            return [];
          }
        })();
        const toggleMulti = (opt: string) => {
          const next = selected.includes(opt) ? selected.filter((s) => s !== opt) : [...selected, opt];
          onChange(JSON.stringify(next));
        };
        return (
          <div className="space-y-2">
            {options.map((opt, i) => {
              const isSel = selected.includes(opt);
              return (
                <label
                  key={i}
                  className="flex cursor-pointer items-center gap-3 rounded-xl px-4 py-3 transition-all select-none"
                  style={{
                    border: isSel ? '1px solid color-mix(in srgb, var(--color-primary) 40%, transparent)' : '1px solid var(--reg-hairline)',
                    background: isSel ? 'color-mix(in srgb, var(--color-primary) 6%, transparent)' : 'var(--reg-inset-bg)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isSel}
                    onChange={() => toggleMulti(opt)}
                    className="sr-only"
                  />
                  <span className={`reg-checkmark ${isSel ? 'is-checked' : ''}`}>
                    {isSel && <CheckIcon />}
                  </span>
                  <span className="text-sm text-[var(--color-text-primary)]">{opt}</span>
                </label>
              );
            })}
          </div>
        );
      }

      case 'dropdown':
        return (
          <select value={value} onChange={(e) => onChange(e.target.value)} className={baseClass}>
            <option value="">{field.placeholder || 'Выберите вариант…'}</option>
            {options.map((opt, i) => (
              <option key={i} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        );

      case 'image_choice':
        return (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {options.map((opt, i) => {
              const selected = value === opt;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => onChange(opt)}
                  className="rounded-xl p-3.5 text-center text-sm font-medium transition-all"
                  style={
                    selected
                      ? {
                          background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                          border: '1.5px solid var(--color-primary)',
                          color: 'var(--color-text-primary)',
                        }
                      : {
                          background: 'var(--reg-inset-bg)',
                          border: '1px solid var(--reg-hairline)',
                          color: 'var(--reg-text-soft)',
                        }
                  }
                >
                  {opt}
                </button>
              );
            })}
          </div>
        );

      case 'ranking': {
        const order: string[] = (() => {
          try {
            return value ? JSON.parse(value) : [...options];
          } catch {
            return [...options];
          }
        })();
        const moveUp = (idx: number) => {
          if (idx <= 0) return;
          const next = [...order];
          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
          onChange(JSON.stringify(next));
        };
        const moveDown = (idx: number) => {
          if (idx >= order.length - 1) return;
          const next = [...order];
          [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
          onChange(JSON.stringify(next));
        };
        return (
          <div className="space-y-1.5">
            {order.map((opt, i) => (
              <div
                key={opt}
                className="reg-inset flex items-center gap-2.5 px-3.5 py-2.5"
              >
                <span className="w-5 text-center font-mono text-xs font-bold" style={{ color: 'var(--color-primary)' }}>
                  {i + 1}
                </span>
                <span className="flex-1 text-sm text-[var(--color-text-primary)]">{opt}</span>
                <button
                  type="button"
                  onClick={() => moveUp(i)}
                  className="rounded-lg px-2 py-1 text-xs text-[var(--reg-text-muted)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] hover:text-[var(--color-text-primary)]"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => moveDown(i)}
                  className="rounded-lg px-2 py-1 text-xs text-[var(--reg-text-muted)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] hover:text-[var(--color-text-primary)]"
                >
                  ↓
                </button>
              </div>
            ))}
          </div>
        );
      }

      case 'matrix': {
        const rows: string[] = settings.rows || ['Строка 1', 'Строка 2'];
        const cols: string[] = settings.cols || ['Столбец 1', 'Столбец 2'];
        const answers: Record<string, string> = (() => {
          try {
            return value ? JSON.parse(value) : {};
          } catch {
            return {};
          }
        })();
        const setCell = (row: string, col: string) => onChange(JSON.stringify({ ...answers, [row]: col }));
        return (
          <div className="reg-inset overflow-x-auto p-2">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="p-2" />
                  {cols.map((col) => (
                    <th key={col} className="p-2 text-center text-xs font-medium text-[var(--reg-text-muted)]">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row} className="border-t border-[var(--reg-hairline)]">
                    <td className="p-2 text-sm text-[var(--color-text-primary)]">{row}</td>
                    {cols.map((col) => {
                      const active = answers[row] === col;
                      return (
                        <td key={col} className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => setCell(row, col)}
                            className="mx-auto flex h-5 w-5 items-center justify-center rounded-full border-2 transition-all"
                            style={{
                              borderColor: active ? 'var(--color-primary)' : 'var(--reg-hairline-strong)',
                            }}
                          >
                            {active && <span className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--color-primary)' }} />}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }

      case 'checkbox': {
        const checked = value === 'true';
        return (
          <label
            className="flex cursor-pointer items-center gap-3 rounded-xl px-4 py-3 transition-all select-none"
            style={{
              border: checked ? '1px solid color-mix(in srgb, var(--color-primary) 40%, transparent)' : '1px solid var(--reg-hairline)',
              background: checked ? 'color-mix(in srgb, var(--color-primary) 6%, transparent)' : 'var(--reg-inset-bg)',
            }}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onChange(checked ? '' : 'true')}
              className="sr-only"
            />
            <span className={`reg-checkmark ${checked ? 'is-checked' : ''}`}>
              {checked && <CheckIcon />}
            </span>
            <span className="text-sm text-[var(--color-text-primary)]">
              {field.label}
              {field.required === 1 && <span className="reg-required">*</span>}
            </span>
          </label>
        );
      }

      case 'rating': {
        const max = settings.max || 5;
        const current = parseInt(value) || 0;
        return (
          <div className="flex gap-1.5">
            {Array.from({ length: max }, (_, i) => {
              const active = i < current;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => onChange(String(i + 1))}
                  aria-label={`${i + 1} из ${max}`}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-xl transition-all hover:scale-110"
                  style={{
                    background: active ? 'color-mix(in srgb, var(--color-primary) 14%, transparent)' : 'var(--reg-inset-bg)',
                    border: active ? '1px solid color-mix(in srgb, var(--color-primary) 36%, transparent)' : '1px solid var(--reg-hairline)',
                  }}
                >
                  <span style={{ filter: active ? 'none' : 'grayscale(1) opacity(0.35)' }}>★</span>
                </button>
              );
            })}
          </div>
        );
      }

      case 'file':
        return (
          <label className="flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--reg-hairline-strong)] bg-[var(--reg-inset-bg)] px-4 py-4 text-center text-xs text-[var(--reg-text-muted)] transition-colors hover:border-[var(--color-primary)]">
            <Upload className="h-5 w-5" style={{ color: 'var(--color-primary)' }} />
            <span>{value || 'Выберите файл или перетащите сюда'}</span>
            <input
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onChange(file.name);
              }}
            />
          </label>
        );

      case 'multi_file': {
        const files: string[] = (() => {
          try {
            return value ? JSON.parse(value) : [];
          } catch {
            return [];
          }
        })();
        return (
          <div className="space-y-2">
            <label className="flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--reg-hairline-strong)] bg-[var(--reg-inset-bg)] px-4 py-4 text-center text-xs text-[var(--reg-text-muted)] transition-colors hover:border-[var(--color-primary)]">
              <Upload className="h-5 w-5" style={{ color: 'var(--color-primary)' }} />
              <span>Выберите файлы (можно несколько)</span>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  const names = Array.from(e.target.files || []).map((f) => f.name);
                  onChange(JSON.stringify([...files, ...names]));
                }}
              />
            </label>
            {files.length > 0 && (
              <div className="space-y-1.5">
                {files.map((f, i) => (
                  <div key={i} className="reg-inset flex items-center gap-2 px-3 py-2">
                    <span className="flex-1 truncate text-xs text-[var(--color-text-primary)]">{f}</span>
                    <button
                      type="button"
                      onClick={() => onChange(JSON.stringify(files.filter((_, j) => j !== i)))}
                      className="text-[var(--reg-text-muted)] hover:text-[var(--color-danger)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      }

      case 'signature':
        return <SignaturePad value={value} onChange={onChange} />;

      case 'map': {
        const MapField = require('./MapField').default;
        return <MapField value={value} onChange={onChange} />;
      }

      default:
        return (
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder || 'Введите ответ'}
            className={baseClass}
          />
        );
    }
  };

  return (
    <div className="space-y-1.5">
      {!hideLabel && field.type !== 'checkbox' && (
        <label className="block">
          <span className="reg-label">
            {field.label}
            {field.required === 1 && <span className="reg-required">*</span>}
          </span>
        </label>
      )}
      {renderInput()}
      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
    </div>
  );
}

function SignaturePad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState(false);
  const lastPos = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new window.Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0);
    };
    img.src = value;
  }, []);

  const getPos = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const startDraw = (e: React.MouseEvent | React.TouchEvent) => {
    setDrawing(true);
    lastPos.current = getPos(e);
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!drawing || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx || !lastPos.current) return;
    const pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = '#e8e8ec';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.stroke();
    lastPos.current = pos;
  };

  const endDraw = () => {
    setDrawing(false);
    lastPos.current = null;
    if (canvasRef.current) {
      onChange(canvasRef.current.toDataURL());
    }
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    onChange('');
  };

  return (
    <div className="space-y-2">
      <canvas
        ref={canvasRef}
        width={400}
        height={150}
        onMouseDown={startDraw}
        onMouseMove={draw}
        onMouseUp={endDraw}
        onMouseLeave={endDraw}
        onTouchStart={startDraw}
        onTouchMove={draw}
        onTouchEnd={endDraw}
        className="w-full cursor-crosshair touch-none rounded-xl"
        style={{ background: 'var(--reg-inset-bg)', border: '1px solid var(--reg-hairline)', maxHeight: 150 }}
      />
      <button
        type="button"
        onClick={clear}
        className="text-xs text-[var(--reg-text-muted)] transition-colors hover:text-[var(--color-text-primary)]"
      >
        Очистить подпись
      </button>
    </div>
  );
}
