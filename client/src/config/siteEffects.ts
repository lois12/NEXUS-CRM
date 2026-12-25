export type SiteEffectKind = 'none' | 'snow' | 'autumn' | 'spring' | 'summer' | 'newyear';
export type ActiveSiteEffectKind = Exclude<SiteEffectKind, 'none'>;
export type SiteEffectIntensity = 'low' | 'medium' | 'high';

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
  newYear: SiteNewYearOptions;
  updatedAt?: string | null;
}

export const SITE_EFFECTS_CACHE_KEY = 'nexus_site_effects';
export const SITE_EFFECTS_PREVIEW_EVENT = 'nexus:effects-preview';

export const ACTIVE_SITE_EFFECTS: ActiveSiteEffectKind[] = ['snow', 'autumn', 'spring', 'summer', 'newyear'];

export const DEFAULT_SITE_EFFECTS: SiteEffectsConfig = {
  effect: 'none',
  effects: [],
  intensity: 'medium',
  showOnPublic: true,
  sunCorner: 'right',
  sunMotes: true,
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

export interface SiteEffectMeta {
  id: SiteEffectKind;
  label: string;
  shortLabel: string;
  subtitle: string;
  accent: string;
  badge: string;
}

export const SITE_EFFECT_CARDS: SiteEffectMeta[] = [
  {
    id: 'none',
    label: 'Без эффектов',
    shortLabel: 'Выкл.',
    subtitle: 'Стандартный чистый интерфейс без фоновой анимации',
    accent: '#8b8fa3',
    badge: 'Выкл.',
  },
  {
    id: 'snow',
    label: 'Снег',
    shortLabel: 'Снег',
    subtitle: 'Мягкий падающий снег и зимние снежинки по всему сайту',
    accent: '#7dd3fc',
    badge: 'Зима',
  },
  {
    id: 'autumn',
    label: 'Жёлтые листья',
    shortLabel: 'Осень',
    subtitle: 'Осенние золотисто-янтарные и багряные листья кружатся на ветру',
    accent: '#f59e0b',
    badge: 'Осень',
  },
  {
    id: 'spring',
    label: 'Зелёные листья',
    shortLabel: 'Весна',
    subtitle: 'Свежие весенние листочки и лёгкие лепестки в тёплом воздухе',
    accent: '#22c55e',
    badge: 'Весна',
  },
  {
    id: 'summer',
    label: 'Солнечные лучи',
    shortLabel: 'Лето',
    subtitle: 'Тёплые летние лучи света из верхнего угла и золотые блики',
    accent: '#fbbf24',
    badge: 'Лето',
  },
  {
    id: 'newyear',
    label: 'Новогодний декор',
    shortLabel: 'Новый год',
    subtitle: 'Светящиеся ёлочка, подарки, шары, колокольчики и звёзды',
    accent: '#ffd54f',
    badge: 'Новый год',
  },
];

export const ACTIVE_EFFECT_CARDS: Array<SiteEffectMeta & { id: ActiveSiteEffectKind }> =
  SITE_EFFECT_CARDS.filter((c): c is SiteEffectMeta & { id: ActiveSiteEffectKind } => c.id !== 'none');

export function getActiveEffects(cfg: SiteEffectsConfig): ActiveSiteEffectKind[] {
  if (Array.isArray(cfg.effects)) {
    return ACTIVE_SITE_EFFECTS.filter((k) => cfg.effects.includes(k));
  }
  return cfg.effect && cfg.effect !== 'none' ? [cfg.effect] : [];
}

export function normalizeSiteEffects(raw: any): SiteEffectsConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validIntensities: SiteEffectIntensity[] = ['low', 'medium', 'high'];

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
  const ny = src.newYear && typeof src.newYear === 'object' ? src.newYear : {};
  return {
    effect,
    effects,
    intensity,
    showOnPublic: src.showOnPublic !== false,
    sunCorner: src.sunCorner === 'left' ? 'left' : 'right',
    sunMotes: src.sunMotes !== false,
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
