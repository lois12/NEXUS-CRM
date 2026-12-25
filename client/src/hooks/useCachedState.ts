import { useState, useCallback } from 'react';
import { getCached, setCached } from '../utils/pageCache';

/**
 * useState backed by a short-lived in-memory SWR cache.
 * Returning to a previously visited page paints cached data immediately (0ms)
 * while the component's own fetch silently revalidates fresh data from the server.
 */
export function useCachedState<T>(key: string, initialValue: T, ttlMs?: number) {
  const [value, setValue] = useState<T>(() => {
    const cached = getCached<T>(key, ttlMs);
    return cached !== undefined ? cached : initialValue;
  });

  const setAndCache = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        setCached(key, resolved);
        return resolved;
      });
    },
    [key]
  );

  return [value, setAndCache] as const;
}
