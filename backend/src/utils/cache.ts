import { redisService } from '../integrations/redis/client.js';

export type CacheNamespace =
  | 'dashboard'
  | 'shipments'
  | 'ndrs'
  | 'conversations'
  | 'brands'
  | 'takeovers'
  | 'settings'
  | 'eval';

interface L1Entry {
  value: unknown;
  expiresAt: number;
}

const MAX_L1_ENTRIES = 600;

class ApiCacheService {
  private readonly l1 = new Map<string, L1Entry>();
  private readonly versions = new Map<CacheNamespace, number>();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  private getVersion(ns: CacheNamespace): number {
    return this.versions.get(ns) ?? 1;
  }

  private buildKey(ns: CacheNamespace, key: string): string {
    return `${ns}:v${this.getVersion(ns)}:${key}`;
  }

  private pruneIfNeeded(): void {
    if (this.l1.size < MAX_L1_ENTRIES) return;
    const now = Date.now();
    for (const [k, entry] of this.l1.entries()) {
      if (now > entry.expiresAt) {
        this.l1.delete(k);
      }
    }
    while (this.l1.size >= MAX_L1_ENTRIES) {
      const oldest = this.l1.keys().next().value;
      if (!oldest) break;
      this.l1.delete(oldest);
    }
  }

  async getOrSet<T>(
    namespace: CacheNamespace,
    key: string,
    ttlMs: number,
    loader: () => Promise<T>,
    options?: { useRedisL2?: boolean }
  ): Promise<T> {
    const fullKey = this.buildKey(namespace, key);
    const now = Date.now();
    const cached = this.l1.get(fullKey);
    if (cached && now < cached.expiresAt) {
      return cached.value as T;
    }

    const pending = this.inFlight.get(fullKey);
    if (pending) {
      return pending as Promise<T>;
    }

    const promise = (async () => {
      if (options?.useRedisL2 && redisService.isUpstashConfigured()) {
        const verKey = `api_cache:${fullKey}`;
        const l2 = await redisService.getJson<T>(verKey);
        if (l2 !== null) {
          this.pruneIfNeeded();
          this.l1.set(fullKey, { value: l2, expiresAt: Date.now() + ttlMs });
          return l2;
        }
      }

      const fresh = await loader();
      this.pruneIfNeeded();
      this.l1.set(fullKey, { value: fresh, expiresAt: Date.now() + ttlMs });

      if (options?.useRedisL2 && redisService.isUpstashConfigured()) {
        const ttlSec = Math.max(5, Math.round(ttlMs / 1000));
        void redisService.setJson(`api_cache:${fullKey}`, fresh, ttlSec);
      }

      return fresh;
    })().finally(() => {
      this.inFlight.delete(fullKey);
    });

    this.inFlight.set(fullKey, promise);
    return promise;
  }

  invalidate(...namespaces: CacheNamespace[]): void {
    for (const ns of namespaces) {
      this.versions.set(ns, this.getVersion(ns) + 1);
      const prefix = `${ns}:v`;
      for (const k of this.l1.keys()) {
        if (k.startsWith(prefix)) {
          this.l1.delete(k);
        }
      }
      for (const k of this.inFlight.keys()) {
        if (k.startsWith(prefix)) {
          this.inFlight.delete(k);
        }
      }
    }
  }

  invalidateAll(): void {
    this.invalidate(
      'dashboard',
      'shipments',
      'ndrs',
      'conversations',
      'brands',
      'takeovers',
      'settings',
      'eval'
    );
  }
}

export const apiCache = new ApiCacheService();
