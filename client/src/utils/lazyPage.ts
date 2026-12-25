import { lazy, ComponentType, LazyExoticComponent } from 'react';

export type PreloadableComponent<T extends ComponentType<any>> = LazyExoticComponent<T> & {
  preload: () => Promise<void>;
};

/**
 * React.lazy with one silent retry — absorbs transient chunk 404 after deploy.
 * Exposes .preload() so route modules can be fetched on hover/focus or idle time.
 */
export function lazyPage<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): PreloadableComponent<T> {
  let loaded = false;
  let pending: Promise<{ default: T }> | null = null;

  const load = () => {
    if (!pending) {
      pending = (async () => {
        try {
          return await importer();
        } catch (err) {
          await new Promise((r) => setTimeout(r, 350));
          return await importer();
        }
      })()
        .then((mod) => {
          loaded = true;
          return mod;
        })
        .catch((err) => {
          pending = null;
          throw err;
        });
    }
    return pending;
  };

  const Comp = lazy(load) as PreloadableComponent<T>;
  Comp.preload = () => (loaded ? Promise.resolve() : load().then(() => {}));
  return Comp;
}
