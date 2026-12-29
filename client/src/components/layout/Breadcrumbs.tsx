import { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { ChevronRight, ChevronDown, Home, Check } from 'lucide-react';
import { navGroups, type NavChild } from './Sidebar';
import { useAuth } from '../../context/AuthContext';
import { preloadRoute } from '../../utils/routePreload';
import {
  CRUMB_RESET_EVENT,
  CRUMB_DETAIL_EVENT,
  dispatchCrumbReset,
  type CrumbDetailPayload,
} from '../../utils/breadcrumbs';

/** Под-страницы, которые дополняют крошку (id-сегменты пропускаем) */
const SUB_ROUTE_NAMES: Record<string, string> = {
  participants: 'Участники',
  mandarins: 'Мандариновая бойня',
  'office-to-pdf': 'Office → PDF',
  'pdf-to-docx': 'PDF → Word',
  'pdf-to-xlsx': 'PDF → Excel',
  'pdf-to-pptx': 'PDF → PowerPoint',
  'csv-to-pdf': 'CSV → PDF',
  'xlsx-to-pdf': 'Excel → PDF',
  'csv-to-xlsx': 'CSV → Excel',
  'xlsx-to-csv': 'Excel → CSV',
  merge: 'Объединить PDF',
  split: 'Разделить PDF',
  watermark: 'Водяной знак',
  'jpg-to-pdf': 'JPG → PDF',
  rotate: 'Повернуть PDF',
  organize: 'Организовать страницы',
  pagenum: 'Номера страниц',
  crop: 'Обрезать PDF',
  compress: 'Сжать PDF',
  sign: 'Подписать PDF',
  redact: 'Замазка (цензура)',
  protect: 'Защита паролем',
};

/** Маршруты, которых нет в левом меню */
const FALLBACK_NAMES: Record<string, string> = {
  vacations: 'Отпуска',
  'checkin-scanner': 'Сканер QR',
  sessions: 'Активность и сессии',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RouteMeta {
  to: string;
  label: string;
  groupId: string;
  groupLabel: string;
  groupIcon: typeof Home;
  groupChildren: NavChild[];
}

/** Индекс из реального меню: маршрут → { группа, страница } */
const routeIndex = new Map<string, RouteMeta>();
for (const g of navGroups) {
  for (const c of g.children) {
    if (!routeIndex.has(c.to)) {
      routeIndex.set(c.to, {
        to: c.to,
        label: c.label,
        groupId: g.id,
        groupLabel: g.label,
        groupIcon: g.icon,
        groupChildren: g.children,
      });
    }
  }
}

function matchRoute(pathname: string): RouteMeta | null {
  let best: RouteMeta | null = null;
  for (const [to, meta] of routeIndex) {
    if (pathname === to || pathname.startsWith(to + '/')) {
      if (!best || to.length > best.to.length) best = meta;
    }
  }
  return best;
}

/** Группы из 2 страниц — показываем прямые переключатели обеих страниц прямо в крошках */
const TWO_PAGE_GROUPS = new Set(['tourism', 'profile']);

export default function Breadcrumbs() {
  const location = useLocation();
  const { hasRole } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [crumbDetail, setCrumbDetail] = useState<CrumbDetailPayload | null>(null);
  const groupBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close group dropdown on route change
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  // Clear local detail badge whenever route changes
  useEffect(() => {
    setCrumbDetail((prev) => (prev && prev.pathname === location.pathname ? prev : null));
  }, [location.pathname]);

  // Listen for active detail/subview title from current page (e.g. open event, project, survey, article)
  useEffect(() => {
    const onDetail = (e: Event) => {
      const detail = (e as CustomEvent<CrumbDetailPayload>).detail;
      if (!detail?.pathname) return;
      setCrumbDetail((prev) => {
        if (!detail.label) return prev && prev.pathname === detail.pathname ? null : prev;
        return detail;
      });
    };
    const onReset = () => {
      setCrumbDetail(null);
    };
    window.addEventListener(CRUMB_DETAIL_EVENT, onDetail as EventListener);
    window.addEventListener(CRUMB_RESET_EVENT, onReset);
    return () => {
      window.removeEventListener(CRUMB_DETAIL_EVENT, onDetail as EventListener);
      window.removeEventListener(CRUMB_RESET_EVENT, onReset);
    };
  }, []);

  // Close dropdown on outside click, Escape, or page scroll
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (
        groupBtnRef.current && !groupBtnRef.current.contains(t) &&
        menuRef.current && !menuRef.current.contains(t)
      ) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onScroll = () => setMenuOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [menuOpen]);

  const pathParts = location.pathname.split('/').filter(Boolean);

  if (pathParts.length === 0) return null;
  // прячем на публичных, embed и auth-страницах
  if (
    location.pathname.startsWith('/login') ||
    location.pathname.startsWith('/reg/') ||
    location.pathname.startsWith('/embed/') ||
    location.pathname.startsWith('/control') ||
    location.pathname.startsWith('/opros/') ||
    location.pathname.startsWith('/survey/') ||
    location.pathname.startsWith('/quiz/') ||
    location.pathname.startsWith('/kviz/') ||
    location.pathname.startsWith('/w/') ||
    location.pathname.startsWith('/lists/public/') ||
    location.pathname.startsWith('/qr-confirm') ||
    location.pathname.startsWith('/pd-request')
  ) {
    return null;
  }

  const meta = matchRoute(location.pathname);
  if ((location.pathname.startsWith('/admin') || meta?.groupId === 'admin') && !hasRole('super_admin')) {
    return null;
  }
  const activityGroup = navGroups.find((g) => g.id === 'activity');
  const activityAccessibleChildren = activityGroup
    ? activityGroup.children.filter((c) => hasRole(c.roles))
    : [];
  const registrationsChild = activityAccessibleChildren.find((c) => c.to === '/registrations');
  const isCheckinScanner = location.pathname === '/checkin-scanner';
  const isAdminSessions = location.pathname === '/admin/sessions';

  // Accessible sibling pages in current group (filtered by user role)
  const accessibleChildren = meta
    ? meta.groupChildren.filter((c) => hasRole(c.roles))
    : isCheckinScanner && activityGroup
      ? activityAccessibleChildren
      : [];
  const groupLabel = meta
    ? meta.groupLabel
    : isCheckinScanner && activityGroup
      ? activityGroup.label
      : '';
  const hasGroupMenu = Boolean(groupLabel && accessibleChildren.length > 1 && (!meta || groupLabel !== meta.label));

  // Sub-route tail segments (e.g. /registrations/:id/participants, /ny2027/mandarins, /doc-converter/:tool)
  let tailSegments: string[] = [];
  if (meta) {
    if (meta.to === '/registrations' && location.pathname.startsWith('/registrations/') && location.pathname.endsWith('/participants')) {
      tailSegments = ['participants'];
    } else {
      tailSegments = location.pathname
        .slice(meta.to.length)
        .split('/')
        .filter(Boolean)
        .filter((s) => !UUID_RE.test(s) && !/^\d+$/.test(s));
    }
  }

  const showDirectSiblings = Boolean(
    meta && TWO_PAGE_GROUPS.has(meta.groupId) && accessibleChildren.length > 1 && tailSegments.length === 0
  );

  const activeDetailLabel = crumbDetail && crumbDetail.pathname === location.pathname ? crumbDetail.label : null;

  const openGroupMenu = () => {
    if (!groupBtnRef.current) return;
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const r = groupBtnRef.current.getBoundingClientRect();
    const clampedX = Math.max(8, Math.min(r.left, window.innerWidth - 240));
    setMenuPos({ x: clampedX, y: r.bottom + 6 });
    setMenuOpen(true);
  };

  const handleResetCurrent = () => {
    setCrumbDetail(null);
    dispatchCrumbReset();
  };

  return (
    <>
      <nav aria-label="Хлебные крошки" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mb-4 font-mono text-xs min-w-0">
        {/* 1. Home */}
        <Link
          to="/"
          onClick={dispatchCrumbReset}
          onMouseEnter={() => preloadRoute('/')}
          onFocus={() => preloadRoute('/')}
          className="nx-crumb-link"
          style={{ color: 'var(--color-text-tertiary)', opacity: 0.85 }}
          title="На главную"
        >
          <Home className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Главная</span>
        </Link>

        <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--color-text-tertiary)', opacity: 0.45 }} />

        {isCheckinScanner ? (
          /* Сканер QR — внутри раздела «Активность» → «Регистрация» */
          <>
            {activityGroup && (
              <>
                {hasGroupMenu ? (
                  <button
                    ref={groupBtnRef}
                    type="button"
                    onClick={openGroupMenu}
                    aria-expanded={menuOpen}
                    aria-haspopup="menu"
                    className="nx-crumb-link"
                    style={{ color: menuOpen ? 'var(--color-primary)' : 'var(--color-text-secondary)' }}
                    title={`Раздел «${activityGroup.label}» — перейти к другой странице`}
                  >
                    <span className="truncate max-w-[190px] sm:max-w-none">{activityGroup.label}</span>
                    <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`} />
                  </button>
                ) : (
                  <span className="px-1.5 py-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                    {activityGroup.label}
                  </span>
                )}
                <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--color-text-tertiary)', opacity: 0.45 }} />
              </>
            )}
            {registrationsChild && (
              <>
                <Link
                  to={registrationsChild.to}
                  onClick={dispatchCrumbReset}
                  onMouseEnter={() => preloadRoute(registrationsChild.to)}
                  onFocus={() => preloadRoute(registrationsChild.to)}
                  className="nx-crumb-link"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  {registrationsChild.label}
                </Link>
                <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--color-text-tertiary)', opacity: 0.45 }} />
              </>
            )}
            <span className="nx-eyebrow nx-crumb-in">Сканер QR</span>
          </>
        ) : isAdminSessions ? (
          /* /admin/sessions → Активность и сессии */
          <>
            {(() => {
              const adminGroup = navGroups.find((g) => g.id === 'admin');
              return adminGroup ? (
                <>
                  <span className="px-1.5 py-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                    {adminGroup.label}
                  </span>
                  <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--color-text-tertiary)', opacity: 0.45 }} />
                </>
              ) : null;
            })()}
            <span className="nx-eyebrow nx-crumb-in">Активность и сессии</span>
          </>
        ) : meta ? (
          <>
            {/* 2. Group breadcrumb — clickable dropdown menu with all pages in this group */}
            {meta.groupLabel !== meta.label && (
              <>
                {hasGroupMenu ? (
                  <button
                    ref={groupBtnRef}
                    type="button"
                    onClick={openGroupMenu}
                    aria-expanded={menuOpen}
                    aria-haspopup="menu"
                    className="nx-crumb-link"
                    style={{
                      color: menuOpen ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                    }}
                    title={`Раздел «${meta.groupLabel}» — перейти к другой странице`}
                  >
                    <span className="truncate max-w-[190px] sm:max-w-none">{meta.groupLabel}</span>
                    <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`} />
                  </button>
                ) : (
                  <Link
                    to={accessibleChildren[0]?.to || meta.to}
                    onClick={handleResetCurrent}
                    className="nx-crumb-link truncate max-w-[190px] sm:max-w-none"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {meta.groupLabel}
                  </Link>
                )}
                <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--color-text-tertiary)', opacity: 0.45 }} />
              </>
            )}

            {/* 3. Direct sibling quick-switcher for 2-page groups (Мероприятия / Проекты, Мои задачи / Профиль) */}
            {showDirectSiblings ? (
              <div className="inline-flex items-center gap-1 flex-wrap">
                {accessibleChildren.map((child, idx) => {
                  const isCurrent = location.pathname === child.to || location.pathname.startsWith(child.to + '/');
                  return (
                    <span key={child.to} className="inline-flex items-center gap-1">
                      {idx > 0 && <span style={{ color: 'var(--color-text-tertiary)', opacity: 0.4 }}>/</span>}
                      {isCurrent ? (
                        <button
                          type="button"
                          onClick={handleResetCurrent}
                          className="nx-eyebrow nx-crumb-in cursor-pointer hover:brightness-110 transition-all"
                          title={`Вернуться к списку «${child.label}»`}
                        >
                          {child.label}
                        </button>
                      ) : (
                        <Link
                          to={child.to}
                          onClick={dispatchCrumbReset}
                          onMouseEnter={() => preloadRoute(child.to)}
                          onFocus={() => preloadRoute(child.to)}
                          className="nx-crumb-link font-medium"
                          style={{ color: 'var(--color-text-secondary)' }}
                        >
                          {child.label}
                        </Link>
                      )}
                    </span>
                  );
                })}
              </div>
            ) : tailSegments.length > 0 ? (
              /* Current page is intermediate because there is a sub-route tail (e.g. /ny2027/mandarins or /registrations/:id/participants) */
              <>
                <Link
                  to={meta.to}
                  onClick={dispatchCrumbReset}
                  className="nx-crumb-link"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  {meta.label}
                </Link>
                {tailSegments.map((seg, idx) => {
                  const isLast = idx === tailSegments.length - 1;
                  const isRegParticipants = meta.to === '/registrations' && location.pathname.startsWith('/registrations/') && location.pathname.endsWith('/participants');
                  const segPath = isRegParticipants && isLast
                    ? location.pathname
                    : `${meta.to}/${tailSegments.slice(0, idx + 1).join('/')}`;
                  const segLabel = SUB_ROUTE_NAMES[seg] || seg.replace(/-/g, ' ');
                  return (
                    <span key={segPath} className="inline-flex items-center gap-1.5">
                      <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--color-text-tertiary)', opacity: 0.45 }} />
                      {isLast && !activeDetailLabel ? (
                        <span className="nx-eyebrow nx-crumb-in">{segLabel}</span>
                      ) : (
                        <Link to={segPath} onClick={dispatchCrumbReset} className="nx-crumb-link" style={{ color: 'var(--color-text-secondary)' }}>
                          {segLabel}
                        </Link>
                      )}
                    </span>
                  );
                })}
              </>
            ) : (
              /* Active current page badge (clickable to reset inner detail view back to list!) */
              <button
                type="button"
                onClick={handleResetCurrent}
                className="nx-eyebrow nx-crumb-in cursor-pointer hover:brightness-110 transition-all"
                title={`К списку «${meta.label}»`}
              >
                {meta.label}
              </button>
            )}

            {/* 4. Active detail/subview title emitted by the current page */}
            {activeDetailLabel && (
              <>
                <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--color-text-tertiary)', opacity: 0.45 }} />
                <span
                  className="nx-eyebrow nx-crumb-in max-w-[240px] sm:max-w-[340px] truncate normal-case tracking-normal"
                  title={activeDetailLabel}
                >
                  {activeDetailLabel}
                </span>
              </>
            )}
          </>
        ) : (
          /* Fallback route not in sidebar (e.g. /vacations) */
          (() => {
            const last = pathParts[pathParts.length - 1];
            const currentLabel = FALLBACK_NAMES[last] || last.replace(/-/g, ' ');
            return (
              <button
                type="button"
                onClick={handleResetCurrent}
                className="nx-eyebrow nx-crumb-in cursor-pointer hover:brightness-110 transition-all"
                title={`К разделу «${currentLabel}»`}
              >
                {currentLabel}
              </button>
            );
          })()
        )}
      </nav>

      {/* Portal dropdown menu for switching between any page inside the active group */}
      {menuOpen && menuPos && accessibleChildren.length > 0 && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-[260] min-w-[220px] max-w-[290px] rounded-2xl p-1.5 nx-surface"
          style={{
            left: menuPos.x,
            top: menuPos.y,
            border: '1px solid color-mix(in srgb, var(--color-primary) 26%, var(--color-border))',
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.32)',
          }}
        >
          <div className="px-3 py-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--reg-text-muted)]">
            {groupLabel}
          </div>
          <div className="space-y-0.5">
            {accessibleChildren.map((child) => {
              const isCurrent = location.pathname === child.to || location.pathname.startsWith(child.to + '/');
              return (
                <Link
                  key={child.to}
                  to={child.to}
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    if (isCurrent) handleResetCurrent();
                    else dispatchCrumbReset();
                  }}
                  onMouseEnter={() => preloadRoute(child.to)}
                  onFocus={() => preloadRoute(child.to)}
                  className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors hover:bg-[color-mix(in_srgb,var(--color-primary)_12%,transparent)]"
                  style={{
                    color: isCurrent ? 'var(--color-primary)' : 'var(--color-text-primary)',
                    background: isCurrent ? 'color-mix(in srgb, var(--color-primary) 12%, transparent)' : 'transparent',
                  }}
                >
                  <span className="truncate">{child.label}</span>
                  {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                </Link>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
