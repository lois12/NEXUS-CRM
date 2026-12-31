import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  setCached,
  getCached,
  hasCached,
  invalidateCache,
  clearPageCache,
} from '../src/utils/pageCache';
import {
  effectiveRoles,
  isAdmin,
  isManager,
  canWriteContent,
  canEditRecord,
} from '../src/utils/permissions';
import { parseLocalDate, formatLocalDate, stripHtml } from '../src/components/content/contentHelpers';
import {
  CRUMB_RESET_EVENT,
  CRUMB_DETAIL_EVENT,
  dispatchCrumbReset,
  emitCrumbDetail,
} from '../src/utils/breadcrumbs';

describe('Client pageCache utility', () => {
  beforeEach(() => {
    clearPageCache();
  });

  it('stores, reads, expires TTL, invalidates by prefix, and clears cache', () => {
    setCached('events:list', [{ id: '1' }]);
    setCached('projects:list', [{ id: '2' }]);
    expect(hasCached('events:list')).toBe(true);
    expect(getCached<any[]>('events:list')?.[0].id).toBe('1');

    expect(getCached('events:list', -1)).toBeUndefined();

    invalidateCache('events:');
    expect(hasCached('events:list')).toBe(false);
    expect(hasCached('projects:list')).toBe(true);

    clearPageCache();
    expect(hasCached('projects:list')).toBe(false);
  });
});

describe('Client permissions helpers', () => {
  it('resolves v2 and legacy roles cleanly and enforces manager/admin/content rules', () => {
    expect(isAdmin({ role: 'super_admin', roles: ['super_admin'] })).toBe(true);
    expect(isAdmin({ role: 'руководитель', roles: ['руководитель'] })).toBe(false);
    expect(isManager({ role: 'руководитель', roles: ['руководитель'] })).toBe(true);
    expect(isManager({ role: 'smm', roles: ['smm'] })).toBe(false);

    expect(canWriteContent({ role: 'информационный' })).toBe(true);
    expect(canWriteContent({ role: 'редактор' })).toBe(true);
    expect(canWriteContent({ role: 'туризм' })).toBe(false);
    expect(canWriteContent({ role: 'мол' })).toBe(false);

    expect(canEditRecord({ id: 'u1', role: 'информационный' }, 'u1')).toBe(true);
    expect(canEditRecord({ id: 'u1', role: 'информационный' }, 'u2')).toBe(false);
    expect(canEditRecord({ id: 'u1', role: 'руководитель' }, 'u2')).toBe(true);

    expect(effectiveRoles({ role: 'мол', roles: ['мол'] })).toContain('туризм');
  });
});

describe('Client contentHelpers date parsing & HTML stripping', () => {
  it('parses SQLite UTC timestamps as UTC and datetime-local as local wall clock', () => {
    const utc = parseLocalDate('2026-05-10 03:00:00');
    expect(utc.toISOString()).toBe('2026-05-10T03:00:00.000Z');

    const local = parseLocalDate('2026-05-10T10:30');
    expect(local.getFullYear()).toBe(2026);
    expect(local.getMonth()).toBe(4);
    expect(local.getDate()).toBe(10);
    expect(local.getHours()).toBe(10);
    expect(local.getMinutes()).toBe(30);
    expect(formatLocalDate(local)).toBe('2026-05-10T10:30');

    expect(stripHtml('<p>Привет&nbsp;<b>мир</b></p>')).toBe('Привет мир');
  });
});

describe('Client breadcrumbs custom events', () => {
  beforeEach(() => {
    window.dispatchEvent = vi.fn(window.dispatchEvent.bind(window));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('dispatches reset and detail events with expected payloads', () => {
    const resetSpy = vi.fn();
    const detailSpy = vi.fn();
    window.addEventListener(CRUMB_RESET_EVENT, resetSpy);
    window.addEventListener(CRUMB_DETAIL_EVENT, detailSpy as EventListener);

    dispatchCrumbReset();
    emitCrumbDetail('/events', 'Фестиваль');

    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(detailSpy).toHaveBeenCalledTimes(1);
    expect((detailSpy.mock.calls[0][0] as CustomEvent).detail).toEqual({
      pathname: '/events',
      label: 'Фестиваль',
    });

    window.removeEventListener(CRUMB_RESET_EVENT, resetSpy);
    window.removeEventListener(CRUMB_DETAIL_EVENT, detailSpy as EventListener);
  });
});
