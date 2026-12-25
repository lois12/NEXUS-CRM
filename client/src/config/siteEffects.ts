export type ActiveSiteEffectKind =
  // Сезоны и природа
  | 'snow'
  | 'autumn'
  | 'spring'
  | 'summer'
  | 'rain'
  | 'storm'
  | 'fog'
  | 'sakura'
  | 'fireflies'
  | 'indian_summer'
  | 'frost'
  // Норильск и Север
  | 'aurora'
  | 'blizzard'
  | 'polar_night'
  // Праздники и события
  | 'newyear'
  | 'confetti'
  | 'fireworks'
  | 'victory_day'
  | 'norilsk_day'
  | 'halloween'
  // NEXUS и киберпанк
  | 'matrix'
  | 'cyber_scan'
  | 'glitch_pulse'
  // Интерактив
  | 'cursor_trail'
  | 'click_burst';

export type SiteEffectKind = 'none' | ActiveSiteEffectKind;
export type SiteEffectIntensity = 'low' | 'medium' | 'high';
export type CursorTrailStyle = 'neon' | 'gold' | 'snow';
export type ClickBurstStyle = 'neon' | 'confetti' | 'hearts';
export type SiteEffectCategory = 'nature' | 'north' | 'holiday' | 'cyber' | 'interactive';

export interface SiteNewYearOptions {
  tree: boolean;
  gifts: boolean;
  bells: boolean;
  stars: boolean;
  balls: boolean;
  snow: boolean;
}

export interface SiteEffectsConfig {
  /** Legacy primary active effect (effects[0] || 'none') */
  effect: SiteEffectKind;
  /** All active effects enabled simultaneously */
  effects: ActiveSiteEffectKind[];
  intensity: SiteEffectIntensity;
  showOnPublic: boolean;
  sunCorner: 'right' | 'left';
  sunMotes: boolean;
  cursorTrailStyle: CursorTrailStyle;
  clickBurstStyle: ClickBurstStyle;
  newYear: SiteNewYearOptions;
  updatedAt?: string | null;
}

export const SITE_EFFECTS_CACHE_KEY = 'nexus_site_effects';
export const SITE_EFFECTS_PREVIEW_EVENT = 'nexus:effects-preview';

export const ACTIVE_SITE_EFFECTS: ActiveSiteEffectKind[] = [
  'snow', 'autumn', 'spring', 'summer', 'rain', 'storm', 'fog', 'sakura', 'fireflies', 'indian_summer', 'frost',
  'aurora', 'blizzard', 'polar_night',
  'newyear', 'confetti', 'fireworks', 'victory_day', 'norilsk_day', 'halloween',
  'matrix', 'cyber_scan', 'glitch_pulse',
  'cursor_trail', 'click_burst',
];

export const DEFAULT_SITE_EFFECTS: SiteEffectsConfig = {
  effect: 'none',
  effects: [],
  intensity: 'medium',
  showOnPublic: true,
  sunCorner: 'right',
  sunMotes: true,
  cursorTrailStyle: 'neon',
  clickBurstStyle: 'neon',
  newYear: {
    tree: true,
    gifts: true,
    bells: true,
    stars: true,
    balls: true,
    snow: true,
  },
  updatedAt: null,
};

export const SITE_EFFECT_CATEGORIES: Array<{ id: SiteEffectCategory; label: string }> = [
  { id: 'nature', label: 'Природа' },
  { id: 'north', label: 'Норильск' },
  { id: 'holiday', label: 'Праздники' },
  { id: 'cyber', label: 'NEXUS' },
  { id: 'interactive', label: 'Курсор' },
];

export interface SiteEffectMeta {
  id: SiteEffectKind;
  category: SiteEffectCategory | 'none';
  label: string;
  shortLabel: string;
  subtitle: string;
  accent: string;
  badge: string;
}

export const SITE_EFFECT_CARDS: SiteEffectMeta[] = [
  // none
  { id: 'none', category: 'none', label: 'Без эффектов', shortLabel: 'Выкл.', subtitle: 'Стандартный чистый интерфейс без фоновой анимации', accent: '#8b8fa3', badge: 'Выкл.' },

  // Сезоны и природа
  { id: 'snow', category: 'nature', label: 'Снег', shortLabel: 'Снег', subtitle: 'Мягкий падающий снег и зимние снежинки по всему сайту', accent: '#7dd3fc', badge: 'Зима' },
  { id: 'autumn', category: 'nature', label: 'Жёлтые листья', shortLabel: 'Осень', subtitle: 'Осенние золотисто-янтарные и багряные листья кружатся на ветру', accent: '#f59e0b', badge: 'Осень' },
  { id: 'spring', category: 'nature', label: 'Зелёные листья', shortLabel: 'Весна', subtitle: 'Свежие весенние листочки и лёгкие лепестки в тёплом воздухе', accent: '#22c55e', badge: 'Весна' },
  { id: 'summer', category: 'nature', label: 'Солнечные лучи', shortLabel: 'Лето', subtitle: 'Тёплые летние лучи света из верхнего угла и золотые блики', accent: '#fbbf24', badge: 'Лето' },
  { id: 'rain', category: 'nature', label: 'Дождь', shortLabel: 'Дождь', subtitle: 'Косые струи дождя и лёгкие круги от капель внизу', accent: '#60a5fa', badge: 'Дождь' },
  { id: 'storm', category: 'nature', label: 'Гроза и молнии', shortLabel: 'Гроза', subtitle: 'Изредка мягкая далёкая вспышка на пол-экрана без резкого мигания', accent: '#a78bfa', badge: 'Гроза' },
  { id: 'fog', category: 'nature', label: 'Туман / дымка', shortLabel: 'Туман', subtitle: 'Медленные полупрозрачные облака северной дымки по краям экрана', accent: '#94a3b8', badge: 'Туман' },
  { id: 'sakura', category: 'nature', label: 'Сакура / лепестки', shortLabel: 'Сакура', subtitle: 'Нежные розовые лепестки, медленно кружащиеся в воздухе', accent: '#f472b6', badge: 'Весна' },
  { id: 'fireflies', category: 'nature', label: 'Светлячки', shortLabel: 'Светлячки', subtitle: 'Тёплые мерцающие огоньки, плавно всплывающие в воздухе', accent: '#fde047', badge: 'Вечер' },
  { id: 'indian_summer', category: 'nature', label: 'Бабье лето', shortLabel: 'Паутинка', subtitle: 'Тонкие светлые нити паутинки, медленно проплывающие по диагонали', accent: '#fcd34d', badge: 'Осень' },
  { id: 'frost', category: 'nature', label: 'Изморозь / иней', shortLabel: 'Иней', subtitle: 'Деликатная морозная кайма по углам экрана и холодный ореол', accent: '#bae6fd', badge: 'Зима' },

  // Норильск и Север
  { id: 'aurora', category: 'north', label: 'Северное сияние', shortLabel: 'Аврора', subtitle: 'Переливающиеся изумрудно-фиолетовые волны в верхней части экрана', accent: '#34d399', badge: 'Север' },
  { id: 'blizzard', category: 'north', label: 'Позёмка (метель)', shortLabel: 'Позёмка', subtitle: 'Быстрые низкие горизонтальные потоки снега в нижней трети экрана', accent: '#93c5fd', badge: 'Метель' },
  { id: 'polar_night', category: 'north', label: 'Полярная ночь', shortLabel: 'Поляр. ночь', subtitle: 'Мягкое сине-фиолетовое затемнение по краям с далёкими мерцающими звёздами', accent: '#818cf8', badge: 'Ночь' },

  // Праздники и события
  { id: 'newyear', category: 'holiday', label: 'Новогодний декор', shortLabel: 'Новый год', subtitle: 'Светящиеся ёлочка, подарки, шары, колокольчики и звёзды (glow-*.png)', accent: '#ffd54f', badge: 'Новый год' },
  { id: 'confetti', category: 'holiday', label: 'Конфетти', shortLabel: 'Конфетти', subtitle: 'Яркие разноцветные кусочки конфетти, плавно осыпающиеся сверху', accent: '#fb7185', badge: 'Праздник' },
  { id: 'fireworks', category: 'holiday', label: 'Фейерверки в небе', shortLabel: 'Фейерверки', subtitle: 'Редкие красивые залпы салютов в верхней части экрана', accent: '#f43f5e', badge: 'Салют' },
  { id: 'victory_day', category: 'holiday', label: 'День Победы', shortLabel: '9 Мая', subtitle: 'Парящие георгиевские ленты и мягкие алые искры в воздухе', accent: '#e11d48', badge: '9 Мая' },
  { id: 'norilsk_day', category: 'holiday', label: 'День города Норильска', shortLabel: 'День города', subtitle: 'Тёплое праздничное сияние с золотистыми искрами и конфетти', accent: '#38bdf8', badge: 'Норильск' },
  { id: 'halloween', category: 'holiday', label: 'Хэллоуин', shortLabel: 'Хэллоуин', subtitle: 'Плавно летящие вдалеке силуэты летучих мышей и тёплые огоньки', accent: '#f97316', badge: 'Хэллоуин' },

  // NEXUS и киберпанк
  { id: 'matrix', category: 'cyber', label: 'Неоновый дождь (Matrix)', shortLabel: 'Matrix', subtitle: 'Полупрозрачные неоновые символы и искры в цвет активной темы', accent: '#00ff88', badge: 'Cyber' },
  { id: 'cyber_scan', category: 'cyber', label: 'Сканирующая линия', shortLabel: 'Скан-линия', subtitle: 'Тонкая неоновая линия проходит сверху вниз + мягкая виньетка темы', accent: '#00d4ff', badge: 'HUD' },
  { id: 'glitch_pulse', category: 'cyber', label: 'Пульс ядра NEXUS', shortLabel: 'Пульс ядра', subtitle: 'Деликатный неоновый пульс по верхней кромке и лёгкое свечение углов', accent: '#c084fc', badge: 'Ядро' },

  // Интерактив
  { id: 'cursor_trail', category: 'interactive', label: 'Шлейф курсора', shortLabel: 'Шлейф мыши', subtitle: 'Короткий затухающий шлейф за курсором (авто-выкл. на тач-экранах)', accent: '#2dd4bf', badge: 'Мышь' },
  { id: 'click_burst', category: 'interactive', label: 'Вспышка по клику', shortLabel: 'Клик-вспышка', subtitle: 'Аккуратный взрыв искр, сердечек или конфетти при клике', accent: '#f472b6', badge: 'Клик' },
];

export const ACTIVE_EFFECT_CARDS: Array<SiteEffectMeta & { id: ActiveSiteEffectKind }> =
  SITE_EFFECT_CARDS.filter((c): c is SiteEffectMeta & { id: ActiveSiteEffectKind } => c.id !== 'none');

export interface SiteEffectPreset {
  id: string;
  label: string;
  effects: ActiveSiteEffectKind[];
}

export const SITE_EFFECT_PRESETS: SiteEffectPreset[] = [
  { id: 'clear', label: 'Выкл. всё', effects: [] },
  { id: 'winter', label: 'Зима', effects: ['snow', 'frost'] },
  { id: 'autumn_mix', label: 'Осень', effects: ['autumn', 'indian_summer'] },
  { id: 'spring_mix', label: 'Весна', effects: ['spring', 'sakura'] },
  { id: 'summer_mix', label: 'Лето', effects: ['summer', 'fireflies'] },
  { id: 'norilsk', label: 'Норильск', effects: ['aurora', 'blizzard', 'polar_night'] },
  { id: 'ny_mix', label: 'Новый год', effects: ['newyear', 'snow'] },
  { id: 'cyber_mix', label: 'NEXUS', effects: ['cyber_scan', 'cursor_trail', 'click_burst'] },
];

export function getActiveEffects(cfg: SiteEffectsConfig): ActiveSiteEffectKind[] {
  if (Array.isArray(cfg.effects)) {
    return ACTIVE_SITE_EFFECTS.filter((k) => cfg.effects.includes(k));
  }
  return cfg.effect && cfg.effect !== 'none' ? [cfg.effect] : [];
}

export function normalizeSiteEffects(raw: any): SiteEffectsConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validIntensities: SiteEffectIntensity[] = ['low', 'medium', 'high'];
  const validTrail: CursorTrailStyle[] = ['neon', 'gold', 'snow'];
  const validBurst: ClickBurstStyle[] = ['neon', 'confetti', 'hearts'];

  let effects: ActiveSiteEffectKind[] = [];
  if (Array.isArray(src.effects)) {
    const set = new Set<ActiveSiteEffectKind>();
    for (const item of src.effects) {
      if (ACTIVE_SITE_EFFECTS.includes(item)) set.add(item);
    }
    effects = ACTIVE_SITE_EFFECTS.filter((k) => set.has(k));
  } else if (ACTIVE_SITE_EFFECTS.includes(src.effect)) {
    effects = [src.effect as ActiveSiteEffectKind];
  }

  const effect: SiteEffectKind = effects[0] ?? 'none';
  const intensity: SiteEffectIntensity = validIntensities.includes(src.intensity) ? src.intensity : 'medium';
  const cursorTrailStyle: CursorTrailStyle = validTrail.includes(src.cursorTrailStyle) ? src.cursorTrailStyle : 'neon';
  const clickBurstStyle: ClickBurstStyle = validBurst.includes(src.clickBurstStyle) ? src.clickBurstStyle : 'neon';
  const ny = src.newYear && typeof src.newYear === 'object' ? src.newYear : {};
  return {
    effect,
    effects,
    intensity,
    showOnPublic: src.showOnPublic !== false,
    sunCorner: src.sunCorner === 'left' ? 'left' : 'right',
    sunMotes: src.sunMotes !== false,
    cursorTrailStyle,
    clickBurstStyle,
    newYear: {
      tree: ny.tree !== false,
      gifts: ny.gifts !== false,
      bells: ny.bells !== false,
      stars: ny.stars !== false,
      balls: ny.balls !== false,
      snow: ny.snow !== false,
    },
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : null,
  };
}

export function readCachedSiteEffects(): SiteEffectsConfig {
  try {
    const raw = sessionStorage.getItem(SITE_EFFECTS_CACHE_KEY);
    if (raw) return normalizeSiteEffects(JSON.parse(raw));
  } catch { /* ignore */ }
  return { ...DEFAULT_SITE_EFFECTS };
}

export function writeCachedSiteEffects(cfg: SiteEffectsConfig): void {
  try {
    sessionStorage.setItem(SITE_EFFECTS_CACHE_KEY, JSON.stringify(cfg));
  } catch { /* ignore */ }
}

export function dispatchEffectsPreview(cfg: SiteEffectsConfig | null): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SITE_EFFECTS_PREVIEW_EVENT, { detail: cfg }));
}

export function isPublicRoute(pathname: string): boolean {
  return (
    pathname.startsWith('/login') ||
    pathname.startsWith('/qr-confirm') ||
    pathname.startsWith('/reg') ||
    pathname.startsWith('/control') ||
    pathname.startsWith('/w/') ||
    pathname.startsWith('/opros/') ||
    pathname.startsWith('/survey/') ||
    pathname.startsWith('/quiz/') ||
    pathname.startsWith('/kviz/') ||
    pathname.startsWith('/lists/public/') ||
    pathname.startsWith('/pd-request')
  );
}

export function getEffectMeta(kind: SiteEffectKind): SiteEffectMeta {
  return SITE_EFFECT_CARDS.find((c) => c.id === kind) || SITE_EFFECT_CARDS[0];
}
