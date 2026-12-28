import { Sparkles, Bug, Zap, LucideIcon } from 'lucide-react';
import type { SystemUpdate, SystemUpdateCategory } from '../types';

export interface SystemUpdateCategoryMeta {
  id: SystemUpdateCategory;
  label: string;
  badge: string;
  hint: string;
  colorDark: string;
  colorLight: string;
  icon: LucideIcon;
}

export const SYSTEM_UPDATE_CATEGORIES: SystemUpdateCategoryMeta[] = [
  {
    id: 'feature',
    label: 'Фича',
    badge: 'ФИЧА',
    hint: 'Новая возможность в системе',
    colorDark: '#00ff88',
    colorLight: '#0f766e',
    icon: Sparkles,
  },
  {
    id: 'bug',
    label: 'Баг',
    badge: 'БАГ',
    hint: 'Исправление ошибки',
    colorDark: '#ff4d6d',
    colorLight: '#dc2626',
    icon: Bug,
  },
  {
    id: 'optimization',
    label: 'Оптимизация',
    badge: 'ОПТИМИЗАЦИЯ',
    hint: 'Улучшение скорости и работы',
    colorDark: '#00d4ff',
    colorLight: '#0284c7',
    icon: Zap,
  },
];

export const SYSTEM_UPDATE_CATEGORY_MAP: Record<SystemUpdateCategory, SystemUpdateCategoryMeta> =
  SYSTEM_UPDATE_CATEGORIES.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<SystemUpdateCategory, SystemUpdateCategoryMeta>);

export function getUpdateCategoryMeta(category: SystemUpdateCategory, isLight: boolean) {
  const meta = SYSTEM_UPDATE_CATEGORY_MAP[category] || SYSTEM_UPDATE_CATEGORY_MAP.feature;
  return {
    ...meta,
    color: isLight ? meta.colorLight : meta.colorDark,
  };
}

const USER_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function getLocalTimezone(): string {
  return USER_TZ;
}

/** Parse both ISO-8601 strings and SQLite UTC `YYYY-MM-DD HH:MM:SS` cleanly */
export function parseUpdateDate(raw: string): Date {
  if (!raw) return new Date();
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    return new Date(`${s.replace(' ', 'T')}Z`);
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? new Date() : d;
}

export function formatUpdateFullDate(raw: string): string {
  const d = parseUpdateDate(raw);
  return d.toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: USER_TZ,
  });
}

/** Human-friendly label: «Сегодня, 14:35» / «Вчера, 09:10» / «14 мая 2026, 14:35» */
export function formatUpdateDateLabel(raw: string): string {
  const d = parseUpdateDate(raw);
  const now = new Date();

  const dLocal = new Date(d.toLocaleString('en-US', { timeZone: USER_TZ }));
  const nowLocal = new Date(now.toLocaleString('en-US', { timeZone: USER_TZ }));
  const yesterdayLocal = new Date(nowLocal);
  yesterdayLocal.setDate(yesterdayLocal.getDate() - 1);

  const timeStr = d.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: USER_TZ,
  });

  if (dLocal.toDateString() === nowLocal.toDateString()) {
    return `Сегодня, ${timeStr}`;
  }
  if (dLocal.toDateString() === yesterdayLocal.toDateString()) {
    return `Вчера, ${timeStr}`;
  }

  const sameYear = dLocal.getFullYear() === nowLocal.getFullYear();
  const datePart = d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: USER_TZ,
  });
  return `${datePart}, ${timeStr}`;
}

export function toLocalDateInputValue(raw: string): string {
  const d = parseUpdateDate(raw);
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: USER_TZ,
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${day}`;
}

export function isUpdateUnread(update: SystemUpdate, lastSeenIso: string | null): boolean {
  if (!lastSeenIso) return true;
  const itemTs = parseUpdateDate(update.createdAt || update.updateDate).getTime();
  const seenTs = parseUpdateDate(lastSeenIso).getTime();
  return itemTs > seenTs;
}

function seenStorageKey(userId?: string): string {
  return `nexus_updates_seen_${userId || 'default'}`;
}

export function getLastSeenUpdateIso(userId?: string): string | null {
  try {
    return localStorage.getItem(seenStorageKey(userId));
  } catch {
    return null;
  }
}

export function markUpdatesAsSeen(userId: string | undefined, updates: SystemUpdate[]): string | null {
  if (!updates.length) return null;
  let maxTs = 0;
  for (const u of updates) {
    const ts = parseUpdateDate(u.createdAt || u.updateDate).getTime();
    if (ts > maxTs) maxTs = ts;
  }
  if (!maxTs) return null;
  const iso = new Date(maxTs).toISOString();
  try {
    localStorage.setItem(seenStorageKey(userId), iso);
  } catch { /* ignore */ }
  return iso;
}
