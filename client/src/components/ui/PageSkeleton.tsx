import { useEffect } from 'react';
import { SkeletonHeader, SkeletonGrid } from './Skeleton';

/**
 * Lightweight in-content fallback for lazy routes inside Layout.
 * Delayed fade-in (90ms) guarantees prefetched/fast chunks never flash a loader.
 * Notifies Layout so a slim top neon progress bar appears only during real chunk waits.
 */
export function PageSkeleton() {
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('nexus:route-loading', { detail: { active: true } }));
    return () => {
      window.dispatchEvent(new CustomEvent('nexus:route-loading', { detail: { active: false } }));
    };
  }, []);

  return (
    <div className="nx-page-skeleton space-y-6 py-2">
      <SkeletonHeader />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="nx-tile p-4 h-20 animate-pulse opacity-60" />
        <div className="nx-tile p-4 h-20 animate-pulse opacity-50" />
        <div className="nx-tile p-4 h-20 animate-pulse opacity-40" />
      </div>
      <SkeletonGrid count={3} />
    </div>
  );
}
