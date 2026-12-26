interface CacheRecord {
  data: unknown;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 300;
const store = new Map<string, CacheRecord>();
const inFlight = new Map<string, Promise<unknown>>();

export function getDefaultTableLimit(): number {
  if (typeof window === 'undefined') return 6;
  return window.innerHeight < 760 ? 5 : 6;
}

export function buildCacheKey(prefix: string, params?: Record<string, string | number | undefined>): string {
  if (!params) return prefix;
  const normalizedEntries = Object.entries(params)
    .filter(([, val]) => val !== undefined && val !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  return `${prefix}:${JSON.stringify(normalizedEntries)}`;
}

function pruneIfNeeded(): void {
  if (store.size < MAX_CACHE_ENTRIES) return;
  const now = Date.now();
  for (const [k, record] of store.entries()) {
    if (now > record.expiresAt + 60_000) {
      store.delete(k);
    }
  }
  while (store.size >= MAX_CACHE_ENTRIES) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
}

export const clientCache = {
  peek<T>(key: string): T | undefined {
    return store.get(key)?.data as T | undefined;
  },

  isFresh(key: string): boolean {
    const entry = store.get(key);
    return Boolean(entry && Date.now() < entry.expiresAt);
  },

  async get<T>(
    key: string,
    fetcher: () => Promise<T>,
    ttlMs = 15_000,
    force = false
  ): Promise<T> {
    if (!force && this.isFresh(key)) {
      return store.get(key)!.data as T;
    }

    if (!force) {
      const pending = inFlight.get(key);
      if (pending) {
        return pending as Promise<T>;
      }
    }

    const promise = fetcher()
      .then((data) => {
        pruneIfNeeded();
        store.set(key, { data, expiresAt: Date.now() + ttlMs });
        return data;
      })
      .finally(() => {
        inFlight.delete(key);
      });

    inFlight.set(key, promise);
    return promise;
  },

  /**
   * Marks keys stale while preserving their data for instant SWR rendering.
   */
  markStale(...prefixes: string[]): void {
    for (const key of store.keys()) {
      if (prefixes.some((p) => key.startsWith(p))) {
        const entry = store.get(key);
        if (entry) {
          entry.expiresAt = 0;
        }
      }
    }
  },

  clear(): void {
    store.clear();
    inFlight.clear();
  },
};
