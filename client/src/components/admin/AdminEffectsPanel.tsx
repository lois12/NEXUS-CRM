import { useEffect, useState } from 'react';
import {
  Sparkles,
  Snowflake,
  Leaf,
  Sprout,
  Sun,
  Gift,
  EyeOff,
  Check,
  Save,
  RotateCcw,
  Power,
  Globe,
} from 'lucide-react';
import { dashboardApi } from '../../services/api';
import { showToast } from '../ui/NexusModal';
import { formatDateTimeKR } from '../../utils/timezone';
import {
  DEFAULT_SITE_EFFECTS,
  SITE_EFFECT_CARDS,
  dispatchEffectsPreview,
  getEffectMeta,
  normalizeSiteEffects,
  writeCachedSiteEffects,
  type SiteEffectIntensity,
  type SiteEffectKind,
  type SiteEffectsConfig,
} from '../../config/siteEffects';

function EffectIcon({
  kind,
  className = 'w-5 h-5',
  style,
}: {
  kind: SiteEffectKind;
  className?: string;
  style?: React.CSSProperties;
}) {
  if (kind === 'snow') return <Snowflake className={className} style={style} />;
  if (kind === 'autumn') return <Leaf className={className} style={style} />;
  if (kind === 'spring') return <Sprout className={className} style={style} />;
  if (kind === 'summer') return <Sun className={className} style={style} />;
  if (kind === 'newyear') return <Gift className={className} style={style} />;
  return <EyeOff className={className} style={style} />;
}

const INTENSITY_OPTIONS: Array<{ value: SiteEffectIntensity; label: string; hint: string }> = [
  { value: 'low', label: 'Лёгкая', hint: 'Минимум частиц, для слабых ПК' },
  { value: 'medium', label: 'Средняя', hint: 'Оптимальный баланс' },
  { value: 'high', label: 'Высокая', hint: 'Плотный выразительный эффект' },
];

const NY_SUBITEMS: Array<{ key: keyof SiteEffectsConfig['newYear']; label: string; img?: string; hint: string }> = [
  { key: 'tree', label: 'Ёлочка внизу', img: '/glow-tree.png', hint: 'Правый нижний угол' },
  { key: 'gifts', label: 'Подарки', img: '/glow-gift.png', hint: 'Парящие светящиеся подарки' },
  { key: 'balls', label: 'Гирлянда шаров', img: '/glow-ball.png', hint: 'Вверху экрана покачиваются' },
  { key: 'bells', label: 'Колокольчики', img: '/glow-bell.png', hint: 'Светящиеся колокольчики' },
  { key: 'stars', label: 'Звёзды-снежинки', img: '/glow-snow.png', hint: 'Парящие светящиеся звёзды' },
  { key: 'snow', label: 'Мягкий снег', hint: 'Лёгкий снегопад на фоне декора' },
];

export default function AdminEffectsPanel() {
  const [saved, setSaved] = useState<SiteEffectsConfig>(DEFAULT_SITE_EFFECTS);
  const [draft, setDraft] = useState<SiteEffectsConfig>(DEFAULT_SITE_EFFECTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await dashboardApi.getEffects();
        if (alive && res?.success && res.data) {
          const cfg = normalizeSiteEffects(res.data);
          setSaved(cfg);
          setDraft(cfg);
        }
      } catch {
        showToast('Не удалось загрузить настройки эффектов', 'error');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
      // Clear any unsaved local preview when leaving the tab
      dispatchEffectsPreview(null);
    };
  }, []);

  const isDirty = JSON.stringify({ ...draft, updatedAt: undefined }) !== JSON.stringify({ ...saved, updatedAt: undefined });
  const savedMeta = getEffectMeta(saved.effect);
  const draftMeta = getEffectMeta(draft.effect);

  const updateDraft = (updater: (prev: SiteEffectsConfig) => SiteEffectsConfig) => {
    setDraft((prev) => {
      const next = updater(prev);
      dispatchEffectsPreview(next);
      return next;
    });
  };

  const saveConfig = async (cfgToSave: SiteEffectsConfig, label?: string) => {
    setSaving(true);
    try {
      const res = await dashboardApi.saveEffects(cfgToSave);
      if (res?.success && res.data) {
        const next = normalizeSiteEffects(res.data);
        setSaved(next);
        setDraft(next);
        writeCachedSiteEffects(next);
        dispatchEffectsPreview(null);
        window.dispatchEvent(new CustomEvent('nexus:effects-saved', { detail: next }));
        const meta = getEffectMeta(next.effect);
        showToast(label || (next.effect === 'none' ? 'Эффекты выключены по всему сайту' : `Включено для всех: ${meta.label}`), 'success');
      } else {
        showToast(res?.error || 'Не удалось сохранить настройки', 'error');
      }
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Ошибка сохранения эффектов', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDraft = () => {
    setDraft(saved);
    dispatchEffectsPreview(null);
  };

  const handleTurnOff = () => {
    const offCfg: SiteEffectsConfig = { ...saved, effect: 'none' };
    setDraft(offCfg);
    saveConfig(offCfg, 'Все эффекты выключены');
  };

  return (
    <div className="space-y-4">
      {/* Live status banner */}
      <div className="nx-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-sm font-bold flex items-center gap-2" style={{ color: 'var(--color-text-primary)' }}>
              <Sparkles className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
              ГЛОБАЛЬНЫЕ ЭФФЕКТЫ САЙТА
            </h2>
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold"
              style={{
                backgroundColor:
                  saved.effect === 'none'
                    ? 'color-mix(in srgb, var(--color-text-primary) 8%, transparent)'
                    : `color-mix(in srgb, ${savedMeta.accent} 16%, transparent)`,
                color: saved.effect === 'none' ? 'var(--color-text-secondary)' : savedMeta.accent,
                border: `1px solid ${
                  saved.effect === 'none'
                    ? 'color-mix(in srgb, var(--color-border) 50%, transparent)'
                    : `color-mix(in srgb, ${savedMeta.accent} 40%, transparent)`
                }`,
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{
                  backgroundColor: saved.effect === 'none' ? 'var(--color-text-tertiary)' : savedMeta.accent,
                }}
              />
              {loading ? 'Загрузка…' : saved.effect === 'none' ? 'Сейчас выключено' : `Активно: ${savedMeta.label}`}
            </span>
          </div>
          <p className="text-xs font-mono" style={{ color: 'var(--color-text-secondary)' }}>
            Выберите эффект ниже — он сразу появится у вас в браузере для предпросмотра. Нажмите «Сохранить для всех», чтобы включить его на всём сайте для всей команды.
          </p>
          {saved.updatedAt && (
            <p className="text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
              Последнее обновление: {formatDateTimeKR(saved.updatedAt)}
            </p>
          )}
        </div>

        {saved.effect !== 'none' && (
          <button
            type="button"
            onClick={handleTurnOff}
            disabled={saving || loading}
            className="cp-mini-btn self-start sm:self-center flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-mono font-semibold text-red-500 border border-red-500/25 hover:bg-red-500/10 transition-colors disabled:opacity-50 flex-shrink-0"
          >
            <Power className="w-3.5 h-3.5" /> Выключить на сайте
          </button>
        )}
      </div>

      {/* 6 Effect selector cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {SITE_EFFECT_CARDS.map((item) => {
          const selected = draft.effect === item.id;
          const isLive = saved.effect === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={loading || saving}
              onClick={() => updateDraft((prev) => ({ ...prev, effect: item.id }))}
              className="group relative text-left rounded-2xl border p-4 transition-[border-color,background-color,transform] duration-150 nx-press flex flex-col justify-between gap-3 disabled:opacity-60"
              style={{
                backgroundColor: selected
                  ? `color-mix(in srgb, ${item.accent} 11%, color-mix(in srgb, var(--color-card) 85%, transparent))`
                  : 'color-mix(in srgb, var(--color-card) 65%, transparent)',
                borderColor: selected
                  ? item.accent
                  : 'color-mix(in srgb, var(--color-border) 45%, transparent)',
                boxShadow: selected ? `0 0 0 1px color-mix(in srgb, ${item.accent} 30%, transparent)` : 'none',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 overflow-hidden"
                  style={{
                    backgroundColor: `color-mix(in srgb, ${item.accent} 16%, transparent)`,
                    border: `1px solid color-mix(in srgb, ${item.accent} 34%, transparent)`,
                    color: item.accent,
                  }}
                >
                  {item.id === 'newyear' ? (
                    <div className="flex items-center justify-center gap-0.5">
                      <img src="/glow-gift.png" alt="" className="w-6 h-7 object-contain" />
                      <img src="/glow-tree.png" alt="" className="w-5 h-7 object-contain" />
                    </div>
                  ) : (
                    <EffectIcon kind={item.id} className="w-5 h-5" />
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {isLive && (
                    <span
                      className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold"
                      style={{
                        backgroundColor: `color-mix(in srgb, ${item.accent} 18%, transparent)`,
                        color: item.accent,
                      }}
                    >
                      НА САЙТЕ
                    </span>
                  )}
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-mono"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--color-text-primary) 7%, transparent)',
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    {item.badge}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-mono text-sm font-bold" style={{ color: selected ? item.accent : 'var(--color-text-primary)' }}>
                    {item.label}
                  </h3>
                  {selected && <Check className="w-4 h-4 flex-shrink-0" style={{ color: item.accent }} />}
                </div>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                  {item.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Contextual options for selected effect */}
      {draft.effect !== 'none' && (
        <div className="nx-panel p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b cp-subborder">
            <div className="flex items-center gap-2">
              <EffectIcon kind={draft.effect} className="w-4 h-4" style={{ color: draftMeta.accent } as any} />
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
                Настройки · {draftMeta.label}
              </h3>
            </div>
            <span className="text-[11px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
              Предпросмотр активен прямо сейчас
            </span>
          </div>

          {/* Intensity */}
          <div className="space-y-2">
            <label className="block text-xs font-mono font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
              Интенсивность
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {INTENSITY_OPTIONS.map((opt) => {
                const active = draft.intensity === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateDraft((prev) => ({ ...prev, intensity: opt.value }))}
                    className="px-3 py-2.5 rounded-xl border text-left transition-colors nx-press"
                    style={{
                      backgroundColor: active
                        ? `color-mix(in srgb, ${draftMeta.accent} 14%, transparent)`
                        : 'transparent',
                      borderColor: active
                        ? `color-mix(in srgb, ${draftMeta.accent} 45%, transparent)`
                        : 'color-mix(in srgb, var(--color-border) 45%, transparent)',
                    }}
                  >
                    <div className="font-mono text-xs font-bold" style={{ color: active ? draftMeta.accent : 'var(--color-text-primary)' }}>
                      {opt.label}
                    </div>
                    <div className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Summer-specific controls */}
          {draft.effect === 'summer' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1.5">
                <label className="block text-xs font-mono font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                  Сторона солнечных лучей
                </label>
                <div className="flex gap-1.5 p-1 rounded-xl cp-segmented">
                  {(['right', 'left'] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => updateDraft((prev) => ({ ...prev, sunCorner: side }))}
                      className={`flex-1 py-2 rounded-[10px] text-xs font-mono font-semibold transition-colors ${
                        draft.sunCorner === side ? 'is-active' : ''
                      }`}
                    >
                      {side === 'right' ? 'Справа (над контентом)' : 'Слева'}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl border cp-subborder cursor-pointer self-end">
                <div>
                  <div className="text-xs font-mono font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                    Золотые солнечные пылинки
                  </div>
                  <div className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                    Мягкие мерцающие блики в лучах
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.sunMotes}
                  onChange={(e) => updateDraft((prev) => ({ ...prev, sunMotes: e.target.checked }))}
                  className="w-4 h-4 accent-[var(--color-primary)]"
                />
              </label>
            </div>
          )}

          {/* New Year glowing decor sub-toggles */}
          {draft.effect === 'newyear' && (
            <div className="space-y-2 pt-1">
              <label className="block text-xs font-mono font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                Элементы новогоднего декора (светящиеся рисунки)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {NY_SUBITEMS.map((sub) => {
                  const checked = draft.newYear[sub.key];
                  return (
                    <button
                      key={sub.key}
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          newYear: { ...prev.newYear, [sub.key]: !prev.newYear[sub.key] },
                        }))
                      }
                      className="flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors nx-press"
                      style={{
                        backgroundColor: checked
                          ? 'color-mix(in srgb, #ffd54f 10%, transparent)'
                          : 'transparent',
                        borderColor: checked
                          ? 'color-mix(in srgb, #ffd54f 42%, transparent)'
                          : 'color-mix(in srgb, var(--color-border) 45%, transparent)',
                      }}
                    >
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden"
                        style={{
                          backgroundColor: 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                          border: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
                        }}
                      >
                        {sub.img ? (
                          <img src={sub.img} alt="" className="w-6 h-8 object-contain" />
                        ) : (
                          <Snowflake className="w-4 h-4 text-sky-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-mono font-bold truncate" style={{ color: checked ? '#ffd54f' : 'var(--color-text-primary)' }}>
                          {sub.label}
                        </div>
                        <div className="text-[10px] font-mono truncate" style={{ color: 'var(--color-text-tertiary)' }}>
                          {sub.hint}
                        </div>
                      </div>
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center flex-shrink-0 border ${
                          checked ? 'bg-amber-400 border-amber-400 text-black' : 'border-white/25'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Scope: whole site including public pages */}
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl border cp-subborder cursor-pointer">
            <div className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--color-primary)' }} />
              <div>
                <div className="text-xs font-mono font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                  Действовать по всему сайту (включая вход и публичные страницы)
                </div>
                <div className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                  Если выключить — эффект будет отображаться только внутри рабочей CRM после входа
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.showOnPublic}
              onChange={(e) => updateDraft((prev) => ({ ...prev, showOnPublic: e.target.checked }))}
              className="w-4 h-4 accent-[var(--color-primary)] flex-shrink-0"
            />
          </label>
        </div>
      )}

      {/* Save action bar */}
      <div className="nx-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-mono" style={{ color: isDirty ? '#eab308' : 'var(--color-text-secondary)' }}>
          {isDirty ? (
            <>Есть несохранённые изменения — пока видны только вам (предпросмотр)</>
          ) : saved.effect === 'none' ? (
            <>На сайте сейчас фоновые эффекты выключены</>
          ) : (
            <>Сохранено · действует по всему сайту: <b style={{ color: savedMeta.accent }}>{savedMeta.label}</b></>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDirty && (
            <button
              type="button"
              onClick={handleResetDraft}
              disabled={saving}
              className="cp-mini-btn flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-mono font-semibold disabled:opacity-50 nx-press"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Отменить
            </button>
          )}
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => saveConfig(draft)}
            className="btn-primary flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl text-xs font-mono font-bold disabled:opacity-50 nx-press"
          >
            <Save className="w-4 h-4" />
            {saving ? 'СОХРАНЕНИЕ…' : isDirty ? 'СОХРАНИТЬ ДЛЯ ВСЕХ' : 'ПРИМЕНИТЬ ДЛЯ ВСЕХ'}
          </button>
        </div>
      </div>
    </div>
  );
}
