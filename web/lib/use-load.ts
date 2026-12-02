"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { getMe, getToken } from "./api";
import type { User } from "./types";

type LoadState<T> = { data: T | null; error: string | null; status: number | null; key: unknown };

// Last good result per cache key, for this tab only. A page shows it at once and refreshes it in the
// background (stale-while-revalidate), so moving between pages does not flash empty states.
const memory = new Map<string, unknown>();
const cacheId = (cacheKey: string | undefined, key: unknown) => (cacheKey ? `${cacheKey}:${JSON.stringify(key)}` : null);

/** Forget cached results, e.g. after logout or an action that changes them. */
export function clearLoadCache(prefix?: string) {
  if (!prefix) memory.clear();
  else for (const k of memory.keys()) if (k.startsWith(prefix)) memory.delete(k);
}

/**
 * Loads data when `key` changes; `reload()` fetches again. State is only set from promise callbacks,
 * so no effect sets state synchronously. `data` stays null until the first load finishes, unless a
 * `cacheKey` is given and an earlier result for the same key is in memory.
 */
export function useLoad<T>(fetcher: () => Promise<T>, key: unknown, cacheKey?: string) {
  const id = cacheId(cacheKey, key);
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<LoadState<T>>(() =>
    id && memory.has(id) ? { data: memory.get(id) as T, error: null, status: null, key } : { data: null, error: null, status: null, key: undefined },
  );

  useEffect(() => {
    let alive = true;
    fetcher().then(
      (data) => {
        if (id) memory.set(id, data);
        if (alive) setState({ data, error: null, status: null, key });
      },
      (e: Error & { status?: number }) => alive && setState({ data: null, error: e.message, status: e.status ?? null, key }),
    );
    return () => {
      alive = false;
    };
    // fetcher is recreated each render; key and tick decide when to load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const fresh = state.key === key;
  const cached = !fresh && id && memory.has(id) ? (memory.get(id) as T) : null;
  return {
    data: fresh ? state.data : cached,
    error: fresh ? state.error : null,
    status: fresh ? state.status : null,
    reload,
    setData: (data: T) => {
      if (id) memory.set(id, data);
      setState({ data, error: null, status: null, key });
    },
  };
}

const noopSubscribe = () => () => {};

/** The stored token, or null on the server and before hydration. */
export function useToken(): string | null {
  return useSyncExternalStore(noopSubscribe, getToken, () => null);
}

/** The logged-in user (role, wallet), or null when logged out. Reloads when the token changes. */
export function useMe() {
  const token = useToken();
  return useLoad<User | null>(() => (token ? getMe() : Promise.resolve(null)), token, "me");
}
