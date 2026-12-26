import { env } from '../../config/env.js';
import {
  tmsPaginatedNdrSchema,
  tmsPincodeSchema,
  tmsShipmentSchema,
  tmsTenantResponseSchema,
  tmsWriteResponseSchema,
  type TmsAddressUpdateInput,
  type TmsPaginatedNdrResponse,
  type TmsPincodeServiceability,
  type TmsReattemptInput,
  type TmsRtoInput,
  type TmsShipmentRecord,
  type TmsTenantResponse,
  type TmsWriteResponse,
} from '../../types/tms.js';
import { ndrEventSchema, type NdrEventRecord } from '../../types/dataset.js';
import { redisService } from '../redis/client.js';
import { logger } from '../../utils/logger.js';
import { TmsRateLimiter, tmsRateLimiter } from './rateLimiter.js';

export class TmsApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryable: boolean;

  constructor(message: string, status: number, code?: string, retryable = false) {
    super(message);
    this.name = 'TmsApiError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(attempt: number, baseMs = 300, maxMs = 4500): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, attempt));
  const jitter = Math.floor(Math.random() * Math.max(100, exp * 0.4));
  return exp + jitter;
}

export interface TmsClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  rateLimiter?: TmsRateLimiter;
  fetchFn?: typeof fetch;
}

export class TmsClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly rateLimiter: TmsRateLimiter;
  private readonly fetchFn?: typeof fetch;

  constructor(options: TmsClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? env.TMS_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? env.TMS_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? 4;
    this.rateLimiter = options.rateLimiter ?? tmsRateLimiter;
    this.fetchFn = options.fetchFn;
  }

  private async requestJson<T>(params: {
    method: 'GET' | 'POST';
    path: string;
    apiKey?: string;
    body?: unknown;
    idempotencyKey?: string;
    skipRateLimit?: boolean;
  }): Promise<{ status: number; data: T }> {
    const url = `${this.baseUrl}${params.path}`;
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (params.apiKey && !params.skipRateLimit) {
        await this.rateLimiter.acquireSlot(params.apiKey);
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const headers: Record<string, string> = {
          Accept: 'application/json',
        };
        if (params.apiKey) {
          headers.Authorization = `Bearer ${params.apiKey}`;
        }
        if (params.body !== undefined) {
          headers['Content-Type'] = 'application/json';
        }
        if (params.idempotencyKey) {
          headers['Idempotency-Key'] = params.idempotencyKey;
        }

        const fetchImpl = this.fetchFn ?? globalThis.fetch;
        const res = await fetchImpl(url, {
          method: params.method,
          headers,
          body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
          signal: controller.signal,
        });

        clearTimeout(timer);

        const rawText = await res.text();
        let parsed: unknown = null;
        if (rawText) {
          try {
            parsed = JSON.parse(rawText);
          } catch {
            parsed = rawText;
          }
        }

        if (res.status === 429) {
          const retryAfter = Number(res.headers.get('retry-after') ?? '2') || 2;
          if (params.apiKey) {
            this.rateLimiter.noteRetryAfter(params.apiKey, retryAfter);
          }
          logger.warn('TMS rate limit hit (429)', {
            path: params.path,
            attempt,
            retryAfter,
          });
          if (attempt < this.maxRetries) {
            await sleep(retryAfter * 1000 + Math.floor(Math.random() * 250));
            continue;
          }
          throw new TmsApiError('TMS rate limit exceeded', 429, 'RATE_LIMIT', true);
        }

        if (res.status >= 500) {
          logger.warn('TMS 5xx response', {
            path: params.path,
            method: params.method,
            status: res.status,
            attempt,
          });
          if (attempt < this.maxRetries) {
            await sleep(computeBackoffMs(attempt));
            continue;
          }
          throw new TmsApiError(`TMS upstream error ${res.status}`, res.status, 'UPSTREAM_5XX', true);
        }

        if (!res.ok) {
          const errObj =
            parsed && typeof parsed === 'object' && 'error' in parsed
              ? (parsed as { error?: { code?: string; message?: string } }).error
              : undefined;
          throw new TmsApiError(
            errObj?.message || `TMS request failed with HTTP ${res.status}`,
            res.status,
            errObj?.code,
            false
          );
        }

        return { status: res.status, data: parsed as T };
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof TmsApiError && !err.retryable) {
          throw err;
        }
        lastError = err;
        const isAbort = err instanceof Error && err.name === 'AbortError';
        logger.warn('TMS request transport/retryable failure', {
          path: params.path,
          method: params.method,
          attempt,
          isTimeout: isAbort,
          error: err instanceof Error ? err.message : String(err),
        });
        if (attempt < this.maxRetries) {
          await sleep(computeBackoffMs(attempt));
          continue;
        }
      }
    }

    if (lastError instanceof TmsApiError) {
      throw lastError;
    }
    throw new TmsApiError(
      lastError instanceof Error ? lastError.message : 'TMS request failed after retries',
      504,
      'TMS_UNREACHABLE',
      true
    );
  }

  async createSandboxTenant(name: string): Promise<TmsTenantResponse> {
    const { data } = await this.requestJson<unknown>({
      method: 'POST',
      path: '/v1/sandbox/tenants',
      body: { name },
      skipRateLimit: true,
    });
    return tmsTenantResponseSchema.parse(data);
  }

  async listNdrs(
    apiKey: string,
    opts: { status?: 'open' | 'closed'; page?: number; perPage?: number; awb?: string } = {}
  ): Promise<TmsPaginatedNdrResponse> {
    const qs = new URLSearchParams();
    if (opts.awb) {
      qs.set('awb', opts.awb);
    } else {
      qs.set('status', opts.status ?? 'open');
      qs.set('page', String(opts.page ?? 1));
      qs.set('per_page', String(opts.perPage ?? 50));
    }
    const { data } = await this.requestJson<unknown>({
      method: 'GET',
      path: `/v1/ndr?${qs.toString()}`,
      apiKey,
    });
    return tmsPaginatedNdrSchema.parse(data);
  }

  async getNdrByAwb(apiKey: string, awb: string): Promise<NdrEventRecord | null> {
    const res = await this.listNdrs(apiKey, { awb });
    return res.data[0] ?? null;
  }

  async getAllOpenNdrs(apiKey: string, maxPages = 40): Promise<NdrEventRecord[]> {
    const all: NdrEventRecord[] = [];
    let page: number | null = 1;
    let pagesRead = 0;

    while (page !== null && pagesRead < maxPages) {
      const res = await this.listNdrs(apiKey, { status: 'open', page, perPage: 50 });
      all.push(...res.data);
      page = res.next_page;
      pagesRead++;
    }
    return all;
  }

  async getShipment(apiKey: string, awb: string): Promise<TmsShipmentRecord> {
    const { data } = await this.requestJson<unknown>({
      method: 'GET',
      path: `/v1/shipments/${encodeURIComponent(awb)}`,
      apiKey,
    });
    return tmsShipmentSchema.parse(data);
  }

  async checkPincode(apiKey: string, pincode: string): Promise<TmsPincodeServiceability> {
    const cleanPin = pincode.trim();
    const cacheKey = `tms:pincode:${cleanPin}`;
    const cached = await redisService.getJson<TmsPincodeServiceability>(cacheKey);
    if (cached) {
      return cached;
    }

    const { data } = await this.requestJson<unknown>({
      method: 'GET',
      path: `/v1/pincodes/${encodeURIComponent(cleanPin)}`,
      apiKey,
    });
    const parsed = tmsPincodeSchema.parse(data);
    await redisService.setJson(cacheKey, parsed, 86400);
    return parsed;
  }

  async scheduleReattempt(
    apiKey: string,
    awb: string,
    payload: TmsReattemptInput,
    idempotencyKey: string
  ): Promise<TmsWriteResponse> {
    const { data } = await this.requestJson<unknown>({
      method: 'POST',
      path: `/v1/shipments/${encodeURIComponent(awb)}/reattempt`,
      apiKey,
      body: payload,
      idempotencyKey,
    });
    return tmsWriteResponseSchema.parse(data);
  }

  async updateAddress(
    apiKey: string,
    awb: string,
    payload: TmsAddressUpdateInput,
    idempotencyKey: string
  ): Promise<TmsWriteResponse> {
    const { data } = await this.requestJson<unknown>({
      method: 'POST',
      path: `/v1/shipments/${encodeURIComponent(awb)}/address`,
      apiKey,
      body: payload,
      idempotencyKey,
    });
    return tmsWriteResponseSchema.parse(data);
  }

  async convertToPrepaid(
    apiKey: string,
    awb: string,
    idempotencyKey: string
  ): Promise<TmsWriteResponse> {
    const { data } = await this.requestJson<unknown>({
      method: 'POST',
      path: `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`,
      apiKey,
      body: { mode: 'prepaid' },
      idempotencyKey,
    });
    return tmsWriteResponseSchema.parse(data);
  }

  async confirmRto(
    apiKey: string,
    awb: string,
    payload: TmsRtoInput,
    idempotencyKey: string
  ): Promise<TmsWriteResponse> {
    const { data } = await this.requestJson<unknown>({
      method: 'POST',
      path: `/v1/shipments/${encodeURIComponent(awb)}/rto`,
      apiKey,
      body: payload,
      idempotencyKey,
    });
    return tmsWriteResponseSchema.parse(data);
  }

  async optOut(apiKey: string, awb: string, idempotencyKey: string): Promise<TmsWriteResponse> {
    const { data } = await this.requestJson<unknown>({
      method: 'POST',
      path: `/v1/shipments/${encodeURIComponent(awb)}/opt-out`,
      apiKey,
      body: {},
      idempotencyKey,
    });
    return tmsWriteResponseSchema.parse(data);
  }

  async registerWebhook(apiKey: string, url: string): Promise<unknown> {
    const { data } = await this.requestJson<unknown>({
      method: 'POST',
      path: '/v1/webhooks',
      apiKey,
      body: { url },
    });
    return data;
  }

  async createSandboxNdr(
    apiKey: string,
    payload: { reason_code: string; language?: string; customer_name?: string }
  ): Promise<NdrEventRecord> {
    const { data } = await this.requestJson<unknown>({
      method: 'POST',
      path: '/v1/sandbox/ndr',
      apiKey,
      body: payload,
    });
    return ndrEventSchema.parse(data);
  }
}

export const tmsClient = new TmsClient();
