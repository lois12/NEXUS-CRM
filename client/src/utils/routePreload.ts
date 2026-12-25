type PreloadFn = () => Promise<void>;

const routePreloads = new Map<string, PreloadFn>();
const warmed = new Set<string>();

/** Register a route path (e.g. '/kanban') with its lazy component's preload function. */
export function registerRoutePreload(path: string, fn: PreloadFn): void {
  routePreloads.set(path, fn);
}

function normalizePath(raw: string): string {
  const clean = raw.split('?')[0].split('#')[0];
  if (!clean || clean === '/') return '/';
  return clean.replace(/\/+$/, '');
}

/** Trigger module preload for a route path (matches exact path or longest prefix). */
export function preloadRoute(rawPath: string): void {
  if (!rawPath) return;
  const path = normalizePath(rawPath);
  const exact = routePreloads.get(path);
  if (exact) {
    if (!warmed.has(path)) {
      warmed.add(path);
      exact().catch(() => warmed.delete(path));
    }
    return;
  }
  let bestKey = '';
  let bestFn: PreloadFn | undefined;
  for (const [key, fn] of routePreloads.entries()) {
    if (key !== '/' && (path === key || path.startsWith(key + '/')) && key.length > bestKey.length) {
      bestKey = key;
      bestFn = fn;
    }
  }
  if (bestKey && bestFn && !warmed.has(bestKey)) {
    warmed.add(bestKey);
    bestFn().catch(() => warmed.delete(bestKey));
  }
}

const DEFAULT_CORE_ROUTES = [
  '/content',
  '/kanban',
  '/materials',
  '/surveys',
  '/events',
  '/projects',
  '/registrations',
  '/lists',
  '/quizzes',
  '/knowledge',
  '/partners',
  '/weather',
  '/analytics',
  '/brandbank',
  '/widgets',
  '/profile',
];

let corePreloadStarted = false;

/**
 * Quietly warms up the most-used app route chunks during browser idle time
 * after the initial view has painted, so first clicks feel instant.
 */
export function preloadCoreRoutes(paths: string[] = DEFAULT_CORE_ROUTES): void {
  if (corePreloadStarted || typeof window === 'undefined') return;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') return;
  corePreloadStarted = true;

  const scheduleIdle = (cb: () => void, timeout = 2000) => {
    if ('requestIdleCallback' in window) {
      (window as Window & { requestIdleCallback: (fn: () => void, opts?: { timeout: number }) => void })
        .requestIdleCallback(cb, { timeout });
    } else {
      setTimeout(cb, 250);
    }
  };

  let idx = 0;
  const step = () => {
    if (idx >= paths.length) return;
    const p = paths[idx++];
    scheduleIdle(() => {
      preloadRoute(p);
      setTimeout(step, 180);
    }, 2500);
  };

  setTimeout(step, 650);
}
