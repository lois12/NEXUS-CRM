import { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Snowflake,
  Leaf,
  Sprout,
  Sun,
  Gift,
  Check,
  Save,
  RotateCcw,
  Power,
  Search,
  X,
  CloudRain,
  CloudLightning,
  CloudFog,
  Flower2,
  Flame,
  Wind,
  Sparkles as SparkleIcon,
  Waves,
  CloudSnow,
  Moon,
  PartyPopper,
  Award,
  Building2,
  Ghost,
  Terminal,
  ScanLine,
  Activity,
  MousePointer2,
  MousePointerClick,
} from 'lucide-react';
import { dashboardApi } from '../../services/api';
import { showToast } from '../ui/NexusModal';
import { formatDateTimeKR } from '../../utils/timezone';
import {
  ACTIVE_EFFECT_CARDS,
  DEFAULT_SITE_EFFECTS,
  SITE_EFFECT_CATEGORIES,
  SITE_EFFECT_PRESETS,
  dispatchEffectsPreview,
  getActiveEffects,
  getEffectMeta,
  normalizeSiteEffects,
  writeCachedSiteEffects,
  type ActiveSiteEffectKind,
  type ClickBurstStyle,
  type CursorTrailStyle,
  type SiteEffectCategory,
  type SiteEffectIntensity,
  type SiteEffectKind,
  type SiteEffectsConfig,
} from '../../config/siteEffects';

function EffectIcon({
  kind,
  className = 'w-3.5 h-3.5',
  style,
}: {
  kind: SiteEffectKind;
  className?: string;
  style?: React.CSSProperties;
}) {
  switch (kind) {
    case 'snow': return <Snowflake className={className} style={style} />;
    case 'autumn': return <Leaf className={className} style={style} />;
    case 'spring': return <Sprout className={className} style={style} />;
    case 'summer': return <Sun className={className} style={style} />;
    case 'rain': return <CloudRain className={className} style={style} />;
    case 'storm': return <CloudLightning className={className} style={style} />;
    case 'fog': return <CloudFog className={className} style={style} />;
    case 'sakura': return <Flower2 className={className} style={style} />;
    case 'fireflies': return <Flame className={className} style={style} />;
    case 'indian_summer': return <Wind className={className} style={style} />;
    case 'frost': return <SparkleIcon className={className} style={style} />;
    case 'aurora': return <Waves className={className} style={style} />;
    case 'blizzard': return <CloudSnow className={className} style={style} />;
    case 'polar_night': return <Moon className={className} style={style} />;
    case 'newyear': return <Gift className={className} style={style} />;
    case 'confetti': return <PartyPopper className={className} style={style} />;
    case 'fireworks': return <SparkleIcon className={className} style={style} />;
    case 'victory_day': return <Award className={className} style={style} />;
    case 'norilsk_day': return <Building2 className={className} style={style} />;
    case 'halloween': return <Ghost className={className} style={style} />;
    case 'matrix': return <Terminal className={className} style={style} />;
    case 'cyber_scan': return <ScanLine className={className} style={style} />;
    case 'glitch_pulse': return <Activity className={className} style={style} />;
    case 'cursor_trail': return <MousePointer2 className={className} style={style} />;
    case 'click_burst': return <MousePointerClick className={className} style={style} />;
    default: return <Power className={className} style={style} />;
  }
}

const INTENSITY_OPTIONS: Array<{ value: SiteEffectIntensity; label: string }> = [
  { value: 'low', label: 'Лёгкая' },
  { value: 'medium', label: 'Средняя' },
  { value: 'high', label: 'Высокая' },
];

const TRAIL_STYLES: Array<{ value: CursorTrailStyle; label: string }> = [
  { value: 'neon', label: 'Неон' },
  { value: 'gold', label: 'Золото' },
  { value: 'snow', label: 'Снег' },
];

const BURST_STYLES: Array<{ value: ClickBurstStyle; label: string }> = [
  { value: 'neon', label: 'Искры' },
  { value: 'confetti', label: 'Конфетти' },
  { value: 'hearts', label: 'Сердечки' },
];

const NY_SUBITEMS: Array<{ key: keyof SiteEffectsConfig['newYear']; label: string; img?: string }> = [
  { key: 'tree', label: 'Ёлочка', img: '/glow-tree.png' },
  { key: 'gifts', label: 'Подарки', img: '/glow-gift.png' },
  { key: 'balls', label: 'Шары', img: '/glow-ball.png' },
  { key: 'bells', label: 'Колокольчики', img: '/glow-bell.png' },
  { key: 'stars', label: 'Звёзды', img: '/glow-snow.png' },
  { key: 'snow', label: 'Мягкий снег' },
];

export default function AdminEffectsPanel() {
  const [saved, setSaved] = useState<SiteEffectsConfig>(DEFAULT_SITE_EFFECTS);
  const [draft, setDraft] = useState<SiteEffectsConfig>(DEFAULT_SITE_EFFECTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [category, setCategory] = useState<SiteEffectCategory | 'all'>('all');
  const [search, setSearch] = useState('');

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
      dispatchEffectsPreview(null);
    };
  }, []);

  const savedEffects = getActiveEffects(saved);
  const draftEffects = getActiveEffects(draft);
  const isDirty =
    JSON.stringify({ ...draft, updatedAt: undefined }) !==
    JSON.stringify({ ...saved, updatedAt: undefined });

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ACTIVE_EFFECT_CARDS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (q && !`${item.label} ${item.shortLabel} ${item.subtitle} ${item.badge}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [category, search]);

  const updateDraft = (updater: (prev: SiteEffectsConfig) => SiteEffectsConfig) => {
    setDraft((prev) => {
      const next = normalizeSiteEffects(updater(prev));
      dispatchEffectsPreview(next);
      return next;
    });
  };

  const toggleEffect = (id: ActiveSiteEffectKind) => {
    updateDraft((prev) => {
      const cur = getActiveEffects(prev);
      const nextList = cur.includes(id) ? cur.filter((k) => k !== id) : [...cur, id];
      return { ...prev, effects: nextList, effect: nextList[0] ?? 'none' };
    });
  };

  const applyPreset = (effects: ActiveSiteEffectKind[]) => {
    updateDraft((prev) => ({ ...prev, effects, effect: effects[0] ?? 'none' }));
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
        const list = getActiveEffects(next);
        showToast(
          label ||
            (list.length === 0
              ? 'Эффекты выключены по всему сайту'
              : `Сохранено (${list.length})`),
          'success'
        );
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

  const hasSummer = draftEffects.includes('summer');
  const hasNewYear = draftEffects.includes('newyear');
  const hasCursorTrail = draftEffects.includes('cursor_trail');
  const hasClickBurst = draftEffects.includes('click_burst');

  return (
    <div className="space-y-3">
      {/* Compact top bar: active summary + quick actions */}
      <div className="nx-panel px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-xs font-bold flex-shrink-0" style={{ color: 'var(--color-text-primary)' }}>
            <Sparkles className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
            <span>ЭФФЕКТЫ</span>
          </div>

          <span style={{ color: 'var(--color-text-tertiary)' }}>·</span>

          {loading ? (
            <span className="text-[11px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>Загрузка…</span>
          ) : draftEffects.length === 0 ? (
            <span className="text-[11px] font-mono" style={{ color: 'var(--color-text-secondary)' }}>
              Выключено {savedEffects.length > 0 ? '(было сохранено)' : ''}
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              {draftEffects.map((id) => {
                const m = getEffectMeta(id);
                return (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-[11px] font-mono font-medium border"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${m.accent} 14%, transparent)`,
                      color: m.accent,
                      borderColor: `color-mix(in srgb, ${m.accent} 35%, transparent)`,
                    }}
                  >
                    <span>{m.shortLabel}</span>
                    <button
                      type="button"
                      onClick={() => toggleEffect(id)}
                      className="p-0.5 rounded-full hover:bg-black/15 transition-colors"
                      title={`Убрать ${m.label}`}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {draftEffects.length > 0 && (
            <button
              type="button"
              onClick={() => applyPreset([])}
              disabled={saving || loading}
              className="cp-mini-btn flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-mono text-red-500 disabled:opacity-50"
              title="Выключить все выбранные эффекты"
            >
              <Power className="w-3 h-3" /> Снять все
            </button>
          )}
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => saveConfig(draft)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold transition-opacity disabled:opacity-50 nx-press ${
              isDirty ? 'btn-primary' : 'cp-mini-btn'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'СОХРАНЕНИЕ…' : isDirty ? `СОХРАНИТЬ (${draftEffects.length})` : 'СОХРАНИТЬ'}
          </button>
        </div>
      </div>

      {/* Quick presets + Category filter + Search in 2 tight rows */}
      <div className="nx-panel px-3 py-2.5 space-y-2">
        {/* Presets row */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-mono uppercase tracking-wider flex-shrink-0 mr-1" style={{ color: 'var(--color-text-tertiary)' }}>
            Пресеты:
          </span>
          {SITE_EFFECT_PRESETS.map((preset) => {
            const same =
              draftEffects.length === preset.effects.length &&
              preset.effects.every((e) => draftEffects.includes(e));
            return (
              <button
                key={preset.id}
                type="button"
                disabled={loading || saving}
                onClick={() => applyPreset(preset.effects)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium border transition-colors flex-shrink-0 nx-press"
                style={
                  same
                    ? {
                        backgroundColor: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                        color: 'var(--color-primary)',
                        borderColor: 'color-mix(in srgb, var(--color-primary) 42%, transparent)',
                      }
                    : {
                        color: 'var(--color-text-secondary)',
                        borderColor: 'color-mix(in srgb, var(--color-border) 45%, transparent)',
                      }
                }
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Category tabs + search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t cp-subborder">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition-colors flex-shrink-0 ${
                category === 'all' ? 'cp-segmented is-active border' : ''
              }`}
              style={category !== 'all' ? { color: 'var(--color-text-secondary)' } : undefined}
            >
              Все ({ACTIVE_EFFECT_CARDS.length})
            </button>
            {SITE_EFFECT_CATEGORIES.map((cat) => {
              const count = ACTIVE_EFFECT_CARDS.filter((c) => c.category === cat.id).length;
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition-colors flex-shrink-0 ${
                    active ? 'cp-segmented is-active border' : ''
                  }`}
                  style={!active ? { color: 'var(--color-text-secondary)' } : undefined}
                >
                  {cat.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative sm:w-52 flex-shrink-0">
            <Search
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--color-text-tertiary)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Найти эффект…"
              className="w-full pl-8 pr-7 py-1 rounded-lg cp-field text-xs font-mono"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5"
                style={{ color: 'var(--color-text-tertiary)' }}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Compact dense multi-toggle grid */}
      <div className="nx-panel p-3">
        {filteredCards.length === 0 ? (
          <p className="text-xs font-mono py-4 text-center" style={{ color: 'var(--color-text-tertiary)' }}>
            Ничего не найдено
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5">
            {filteredCards.map((item) => {
              const selected = draftEffects.includes(item.id);
              const isLive = savedEffects.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={loading || saving}
                  onClick={() => toggleEffect(item.id)}
                  aria-pressed={selected}
                  title={`${item.label} — ${item.subtitle}`}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors nx-press min-w-0 disabled:opacity-50"
                  style={{
                    backgroundColor: selected
                      ? `color-mix(in srgb, ${item.accent} 13%, transparent)`
                      : 'transparent',
                    borderColor: selected
                      ? `color-mix(in srgb, ${item.accent} 48%, transparent)`
                      : 'color-mix(in srgb, var(--color-border) 42%, transparent)',
                  }}
                >
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${item.accent} 15%, transparent)`,
                      color: item.accent,
                    }}
                  >
                    <EffectIcon kind={item.id} />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-mono font-semibold truncate leading-tight" style={{ color: selected ? item.accent : 'var(--color-text-primary)' }}>
                      {item.label}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[10px] font-mono truncate" style={{ color: 'var(--color-text-tertiary)' }}>
                        {item.badge}
                      </span>
                      {isLive && (
                        <span
                          className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: item.accent }}
                          title="Активно на сайте"
                        />
                      )}
                    </div>
                  </div>

                  <span
                    className="w-4 h-4 rounded flex items-center justify-center flex-shrink-0 border transition-colors"
                    style={
                      selected
                        ? { backgroundColor: item.accent, borderColor: item.accent, color: '#000' }
                        : { borderColor: 'color-mix(in srgb, var(--color-border) 70%, transparent)' }
                    }
                  >
                    {selected && <Check className="w-3 h-3" />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Compact inline settings bar (only when >=1 effect selected) */}
      {draftEffects.length > 0 && (
        <div className="nx-panel px-3.5 py-2.5 space-y-2.5 text-xs font-mono">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
            {/* Intensity */}
            <div className="flex items-center gap-2">
              <span style={{ color: 'var(--color-text-secondary)' }}>Интенсивность:</span>
              <div className="inline-flex p-0.5 rounded-lg cp-segmented">
                {INTENSITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateDraft((prev) => ({ ...prev, intensity: opt.value }))}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      draft.intensity === opt.value ? 'is-active' : ''
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scope toggle */}
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draft.showOnPublic}
                onChange={(e) => updateDraft((prev) => ({ ...prev, showOnPublic: e.target.checked }))}
                className="w-3.5 h-3.5 accent-[var(--color-primary)]"
              />
              <span style={{ color: 'var(--color-text-secondary)' }}>По всему сайту (вкл. публичные)</span>
            </label>

            {/* Summer inline options */}
            {hasSummer && (
              <>
                <div className="flex items-center gap-2">
                  <span style={{ color: '#fbbf24' }}>Лучи:</span>
                  <div className="inline-flex p-0.5 rounded-lg cp-segmented">
                    {(['right', 'left'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onClick={() => updateDraft((prev) => ({ ...prev, sunCorner: side }))}
                        className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                          draft.sunCorner === side ? 'is-active' : ''
                        }`}
                      >
                        {side === 'right' ? 'Справа' : 'Слева'}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.sunMotes}
                    onChange={(e) => updateDraft((prev) => ({ ...prev, sunMotes: e.target.checked }))}
                    className="w-3.5 h-3.5 accent-[var(--color-primary)]"
                  />
                  <span style={{ color: 'var(--color-text-secondary)' }}>Солнечные пылинки</span>
                </label>
              </>
            )}

            {/* Cursor trail style */}
            {hasCursorTrail && (
              <div className="flex items-center gap-2">
                <span style={{ color: '#2dd4bf' }}>Шлейф:</span>
                <div className="inline-flex p-0.5 rounded-lg cp-segmented">
                  {TRAIL_STYLES.map((st) => (
                    <button
                      key={st.value}
                      type="button"
                      onClick={() => updateDraft((prev) => ({ ...prev, cursorTrailStyle: st.value }))}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        draft.cursorTrailStyle === st.value ? 'is-active' : ''
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Click burst style */}
            {hasClickBurst && (
              <div className="flex items-center gap-2">
                <span style={{ color: '#f472b6' }}>Клик:</span>
                <div className="inline-flex p-0.5 rounded-lg cp-segmented">
                  {BURST_STYLES.map((st) => (
                    <button
                      key={st.value}
                      type="button"
                      onClick={() => updateDraft((prev) => ({ ...prev, clickBurstStyle: st.value }))}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        draft.clickBurstStyle === st.value ? 'is-active' : ''
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* New Year compact sub-toggles row */}
          {hasNewYear && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t cp-subborder">
              <span className="mr-1 flex items-center gap-1" style={{ color: '#ffd54f' }}>
                <Gift className="w-3.5 h-3.5" /> Новый год:
              </span>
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] transition-colors nx-press"
                    style={{
                      backgroundColor: checked ? 'color-mix(in srgb, #ffd54f 12%, transparent)' : 'transparent',
                      color: checked ? '#ffd54f' : 'var(--color-text-secondary)',
                      borderColor: checked
                        ? 'color-mix(in srgb, #ffd54f 45%, transparent)'
                        : 'color-mix(in srgb, var(--color-border) 48%, transparent)',
                    }}
                  >
                    {sub.img ? (
                      <img src={sub.img} alt="" className="w-3.5 h-4 object-contain" />
                    ) : (
                      <Snowflake className="w-3 h-3 text-sky-400" />
                    )}
                    <span>{sub.label}</span>
                    {checked && <Check className="w-3 h-3" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Slim bottom status / dirty bar */}
      <div className="px-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <span style={{ color: isDirty ? '#eab308' : 'var(--color-text-tertiary)' }}>
          {isDirty
            ? 'Предпросмотр — изменения видны только вам до сохранения'
            : savedEffects.length === 0
              ? 'На сайте сейчас фоновые эффекты выключены'
              : `Активно на сайте: ${savedEffects.length} · обновлено ${saved.updatedAt ? formatDateTimeKR(saved.updatedAt) : '—'}`}
        </span>

        {isDirty && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleResetDraft}
              disabled={saving}
              className="cp-mini-btn flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" /> Отменить
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => saveConfig(draft)}
              className="btn-primary flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold disabled:opacity-50"
            >
              <Save className="w-3 h-3" /> Сохранить для всех
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
