import { Redis as UpstashRestRedis } from '@upstash/redis';
import { Redis as IoRedis } from 'ioredis';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

class MemoryStore {
  private readonly store = new Map<string, MemoryEntry>();

  private cleanupIfExpired(key: string): void {
    const entry = this.store.get(key);
    if (entry && entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.store.delete(key);
    }
  }

  async get(key: string): Promise<string | null> {
    this.cleanupIfExpired(key);
    return this.store.get(key)?.value ?? null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : null;
    this.store.set(key, { value, expiresAt });
  }

  async setNxPx(key: string, value: string, ttlMs: number): Promise<boolean> {
    this.cleanupIfExpired(key);
    if (this.store.has(key)) return false;
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
    return true;
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
  }

  async incrWithWindow(key: string, windowMs: number): Promise<{ count: number; ttlMs: number }> {
    this.cleanupIfExpired(key);
    const existing = this.store.get(key);
    const now = Date.now();
    if (!existing) {
      this.store.set(key, { value: '1', expiresAt: now + windowMs });
      return { count: 1, ttlMs: windowMs };
    }
    const next = Number(existing.value || '0') + 1;
    const expiresAt = existing.expiresAt ?? now + windowMs;
    this.store.set(key, { value: String(next), expiresAt });
    return { count: next, ttlMs: Math.max(100, expiresAt - now) };
  }
}

export type RedisMode = 'upstash-tls' | 'upstash-rest' | 'memory';

export class RedisService {
  private readonly upstashRest: UpstashRestRedis | null = null;
  private readonly ioRedis: IoRedis | null = null;
  private readonly memory = new MemoryStore();

  constructor() {
    if (env.REDIS_URL) {
      const useTls = env.REDIS_URL.startsWith('rediss://');
      this.ioRedis = new IoRedis(env.REDIS_URL, {
        ...(useTls ? { tls: {} } : {}),
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: false,
      });
      this.ioRedis.on('error', (err) => {
        logger.warn('Upstash TLS Redis error', { error: err.message });
      });
      logger.info('Upstash Redis TLS client initialized');
    } else if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
      this.upstashRest = new UpstashRestRedis({
        url: env.UPSTASH_REDIS_REST_URL,
        token: env.UPSTASH_REDIS_REST_TOKEN,
      });
      logger.info('Upstash Redis REST client initialized');
    } else {
      logger.warn('Upstash Redis credentials missing; using in-memory coordination fallback');
    }
  }

  getMode(): RedisMode {
    if (this.ioRedis) return 'upstash-tls';
    if (this.upstashRest) return 'upstash-rest';
    return 'memory';
  }

  isUpstashConfigured(): boolean {
    return this.ioRedis !== null || this.upstashRest !== null;
  }

  async disconnect(): Promise<void> {
    if (this.ioRedis) {
      await this.ioRedis.quit();
    }
  }

  async healthCheck(): Promise<{ ok: boolean; mode: RedisMode; error?: string }> {
    const mode = this.getMode();
    if (this.ioRedis) {
      try {
        const pong = await this.ioRedis.ping();
        return { ok: pong === 'PONG', mode };
      } catch (err) {
        return {
          ok: false,
          mode,
          error: err instanceof Error ? err.message : 'Upstash TLS ping failed',
        };
      }
    }
    if (this.upstashRest) {
      try {
        const pong = await this.upstashRest.ping();
        return { ok: pong === 'PONG' || Boolean(pong), mode };
      } catch (err) {
        return {
          ok: false,
          mode,
          error: err instanceof Error ? err.message : 'Upstash REST ping failed',
        };
      }
    }
    return { ok: true, mode };
  }

  async getJson<T>(key: string): Promise<T | null> {
    try {
      if (this.ioRedis) {
        const raw = await this.ioRedis.get(key);
        return raw ? (JSON.parse(raw) as T) : null;
      }
      if (this.upstashRest) {
        const val = await this.upstashRest.get<T>(key);
        return val ?? null;
      }
    } catch (err) {
      logger.warn('Redis getJson fallback to memory', {
        key,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    const raw = await this.memory.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async setJson<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const serialized = JSON.stringify(value);
    try {
      if (this.ioRedis) {
        if (ttlSeconds) {
          await this.ioRedis.set(key, serialized, 'EX', ttlSeconds);
        } else {
          await this.ioRedis.set(key, serialized);
        }
        return;
      }
      if (this.upstashRest) {
        if (ttlSeconds) {
          await this.upstashRest.set(key, value, { ex: ttlSeconds });
        } else {
          await this.upstashRest.set(key, value);
        }
        return;
      }
    } catch (err) {
      logger.warn('Redis setJson fallback to memory', {
        key,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    await this.memory.set(key, serialized, ttlSeconds);
  }

  async del(key: string): Promise<void> {
    try {
      if (this.ioRedis) {
        await this.ioRedis.del(key);
        return;
      }
      if (this.upstashRest) {
        await this.upstashRest.del(key);
        return;
      }
    } catch (err) {
      logger.warn('Redis del fallback', {
        key,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    await this.memory.del(key);
  }

  async acquireLock(key: string, token: string, ttlMs: number): Promise<boolean> {
    try {
      if (this.ioRedis) {
        const res = await this.ioRedis.set(key, token, 'PX', ttlMs, 'NX');
        return res === 'OK';
      }
      if (this.upstashRest) {
        const res = await this.upstashRest.set(key, token, { nx: true, px: ttlMs });
        return res === 'OK';
      }
    } catch (err) {
      logger.warn('Redis acquireLock fallback to memory', {
        key,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return this.memory.setNxPx(key, token, ttlMs);
  }

  async releaseLock(key: string, token: string): Promise<void> {
    try {
      if (this.ioRedis) {
        const existing = await this.ioRedis.get(key);
        if (existing === token) {
          await this.ioRedis.del(key);
        }
        return;
      }
      if (this.upstashRest) {
        const existing = await this.upstashRest.get<string>(key);
        if (existing === token) {
          await this.upstashRest.del(key);
        }
        return;
      }
    } catch (err) {
      logger.warn('Redis releaseLock fallback', {
        key,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    const current = await this.memory.get(key);
    if (current === JSON.stringify(token) || current === token) {
      await this.memory.del(key);
    }
  }

  async incrementFixedWindow(key: string, windowMs: number): Promise<{ count: number; ttlMs: number }> {
    try {
      if (this.ioRedis) {
        const count = await this.ioRedis.incr(key);
        if (count === 1) {
          await this.ioRedis.pexpire(key, windowMs);
          return { count, ttlMs: windowMs };
        }
        const ttl = await this.ioRedis.pttl(key);
        return { count, ttlMs: ttl > 0 ? ttl : windowMs };
      }
      if (this.upstashRest) {
        const count = await this.upstashRest.incr(key);
        if (count === 1) {
          await this.upstashRest.pexpire(key, windowMs);
          return { count, ttlMs: windowMs };
        }
        const ttl = await this.upstashRest.pttl(key);
        return { count, ttlMs: ttl > 0 ? ttl : windowMs };
      }
    } catch (err) {
      logger.warn('Redis rate window fallback to memory', {
        key,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return this.memory.incrWithWindow(key, windowMs);
  }
}

export const redisService = new RedisService();
