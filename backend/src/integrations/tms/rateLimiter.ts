import { redisService } from '../redis/client.js';
import { sha256 } from '../../utils/crypto.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Coordinates TMS requests across workers so a given API key never exceeds 30 RPM.
 * Uses Upstash Redis when configured and falls back cleanly to in-memory tracking.
 */
export class TmsRateLimiter {
  private readonly maxPerMinute: number;
  private readonly localChains = new Map<string, Promise<void>>();
  private readonly blockedUntilByKey = new Map<string, number>();

  constructor(maxPerMinute = 30) {
    this.maxPerMinute = maxPerMinute;
  }

  private keyHash(apiKey: string): string {
    return sha256(apiKey).slice(0, 16);
  }

  noteRetryAfter(apiKey: string, retryAfterSeconds: number): void {
    const hash = this.keyHash(apiKey);
    const delayMs = Math.max(500, retryAfterSeconds * 1000);
    const until = Date.now() + delayMs;
    const prev = this.blockedUntilByKey.get(hash) ?? 0;
    if (until > prev) {
      this.blockedUntilByKey.set(hash, until);
    }
  }

  async acquireSlot(apiKey: string): Promise<void> {
    const hash = this.keyHash(apiKey);
    const previous = this.localChains.get(hash) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((res) => {
      release = res;
    });
    this.localChains.set(hash, next);

    await previous;
    try {
      while (true) {
        const blockedUntil = this.blockedUntilByKey.get(hash) ?? 0;
        if (blockedUntil > Date.now()) {
          await sleep(blockedUntil - Date.now() + 50);
          continue;
        }

        const bucket = Math.floor(Date.now() / 60000);
        const windowKey = `tms:rl:${hash}:${bucket}`;
        const { count, ttlMs } = await redisService.incrementFixedWindow(windowKey, 61000);

        if (count <= this.maxPerMinute) {
          return;
        }

        const waitMs = Math.min(Math.max(ttlMs, 250), 61000) + Math.floor(Math.random() * 150);
        await sleep(waitMs);
      }
    } finally {
      release();
    }
  }
}

export const tmsRateLimiter = new TmsRateLimiter();
