import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { aiProviderService } from '../ai/provider.js';
import { env } from '../config/env.js';
import { checkDbHealth, prisma } from '../integrations/db/prisma.js';
import { redisService } from '../integrations/redis/client.js';
import { ndrSyncService } from '../services/ndrSync.service.js';
import { tmsWebhookNdrSchema } from '../types/tms.js';
import { apiCache } from '../utils/cache.js';
import { logger } from '../utils/logger.js';

export const opsRouter = Router();

const createBrandSchema = z.object({
  name: z.string().min(2).max(60),
  opsContactInfo: z.string().min(3).optional(),
  reminderDelayMinutes: z.number().int().min(5).max(180).optional(),
  toneGuidelines: z.string().min(5).max(500).optional(),
});

const brandConfigPatchSchema = z.object({
  allowReattempt: z.boolean().optional(),
  allowAddressUpdate: z.boolean().optional(),
  allowPrepaidConversion: z.boolean().optional(),
  allowRto: z.boolean().optional(),
  maxAttempts: z.number().int().min(1).max(5).optional(),
  maxReminders: z.number().int().min(0).max(1).optional(),
  reminderDelayMinutes: z.number().int().min(5).max(180).optional(),
  opsContactInfo: z.string().min(3).optional(),
  allowedSlotsJson: z.array(z.enum(['morning', 'afternoon', 'evening'])).optional(),
  defaultLanguage: z.enum(['EN', 'HI', 'HINGLISH', 'TA']).optional(),
  toneGuidelines: z.string().min(5).optional(),
});

opsRouter.get('/takeovers', async (req, res, next) => {
  try {
    const status = req.query.status as string | undefined;
    const takeovers = await apiCache.getOrSet('takeovers', `list:${status ?? 'all'}`, 120_000, async () => {
      return prisma.humanTakeover.findMany({
        where: status ? { status: status as 'PENDING' | 'ACTIVE' | 'RESOLVED' } : undefined,
        include: {
          shipment: {
            select: {
              awb: true,
              codAmount: true,
              addressCity: true,
              customerNameMasked: true,
              customerPhoneMasked: true,
              brand: { select: { name: true } },
            },
          },
          conversation: {
            select: {
              id: true,
              status: true,
              detectedLanguage: true,
              ndr: { select: { reasonCode: true } },
              messages: {
                select: { id: true, rawText: true, createdAt: true },
                orderBy: { createdAt: 'desc' },
                take: 3,
              },
            },
          },
        },
        orderBy: { takenOverAt: 'desc' },
      });
    });
    res.json({ data: takeovers });
  } catch (err) {
    next(err);
  }
});

opsRouter.get('/brands', async (_req, res, next) => {
  try {
    const brands = await apiCache.getOrSet('brands', 'all', 300_000, async () => {
      return prisma.brand.findMany({
        include: {
          config: true,
          _count: { select: { shipments: true, conversations: true } },
        },
        orderBy: { name: 'asc' },
      });
    });
    res.json({ data: brands });
  } catch (err) {
    next(err);
  }
});

opsRouter.post('/brands', async (req, res, next) => {
  try {
    const parsed = createBrandSchema.parse(req.body);
    const name = parsed.name.trim();
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `brand-${Date.now()}`;
    const created = await prisma.brand.create({
      data: {
        name,
        slug,
        active: true,
        config: {
          create: {
            opsContactInfo: parsed.opsContactInfo ?? `ops-${slug}@dellivery.example | +91-124-400-0100`,
            reminderDelayMinutes: parsed.reminderDelayMinutes ?? 30,
            toneGuidelines:
              parsed.toneGuidelines ??
              'Be friendly, concise and helpful. Never promise discounts, refunds, or delivery guarantees.',
          },
        },
      },
      include: {
        config: true,
        _count: { select: { shipments: true, conversations: true } },
      },
    });
    apiCache.invalidate('brands', 'dashboard');
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

opsRouter.patch('/brands/:id/config', async (req, res, next) => {
  try {
    const parsed = brandConfigPatchSchema.parse(req.body);
    const updated = await prisma.brandConfig.update({
      where: { brandId: req.params.id },
      data: {
        ...parsed,
        allowedSlotsJson: parsed.allowedSlotsJson as Prisma.InputJsonValue | undefined,
      },
    });
    apiCache.invalidate('brands', 'conversations');
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

opsRouter.get('/settings', async (_req, res, next) => {
  try {
    const payload = await apiCache.getOrSet('settings', 'current', 180_000, async () => {
      const [costSetting, runtimeSetting] = await Promise.all([
        prisma.systemSetting.findUnique({ where: { key: 'cost_model' } }),
        prisma.systemSetting.findUnique({ where: { key: 'runtime_preferences' } }),
      ]);
      return {
        tmsBaseUrl: env.TMS_BASE_URL,
        tmsKeyConfigured: Boolean(env.TMS_API_KEY),
        tmsRateLimitPerMin: env.TMS_RATE_LIMIT_PER_MIN,
        tmsTimeoutMs: env.TMS_TIMEOUT_MS,
        aiProvider: aiProviderService.getConfiguredProvider(),
        aiModel: env.GROQ_MODEL,
        redisMode: redisService.getMode(),
        evalEndpointsEnabled: env.ENABLE_EVAL_ENDPOINTS,
        piiSaltConfigured: Boolean(env.PII_HASH_SALT),
        costModel: costSetting?.valueJson ?? {
          usdToInr: env.USD_TO_INR_RATE,
          rtoSavingsPerShipmentInr: 175,
          messagingCostPerConversationInr: 0.25,
        },
        runtimePreferences: runtimeSetting?.valueJson ?? {
          autoPollEnabled: env.TMS_POLL_ENABLED,
          pollIntervalMs: env.TMS_POLL_INTERVAL_MS,
        },
      };
    });
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

opsRouter.patch('/settings', async (req, res, next) => {
  try {
    const body = z
      .object({
        costModel: z.record(z.unknown()).optional(),
        runtimePreferences: z.record(z.unknown()).optional(),
      })
      .parse(req.body);

    if (body.costModel) {
      await prisma.systemSetting.upsert({
        where: { key: 'cost_model' },
        update: { valueJson: body.costModel as Prisma.InputJsonValue },
        create: { key: 'cost_model', valueJson: body.costModel as Prisma.InputJsonValue },
      });
    }
    if (body.runtimePreferences) {
      await prisma.systemSetting.upsert({
        where: { key: 'runtime_preferences' },
        update: { valueJson: body.runtimePreferences as Prisma.InputJsonValue },
        create: {
          key: 'runtime_preferences',
          valueJson: body.runtimePreferences as Prisma.InputJsonValue,
        },
      });
    }
    apiCache.invalidate('settings', 'dashboard');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

opsRouter.post('/settings/test', async (req, res, next) => {
  try {
    const { service = 'all' } = z
      .object({ service: z.enum(['db', 'redis', 'ai', 'all']).optional() })
      .parse(req.body ?? {});

    const results: Record<string, unknown> = {};

    if (service === 'db' || service === 'all') {
      const t0 = Date.now();
      const db = await checkDbHealth();
      results.db = { ...db, latencyMs: Date.now() - t0 };
    }

    if (service === 'redis' || service === 'all') {
      const t0 = Date.now();
      const redis = await redisService.healthCheck();
      results.redis = { ...redis, latencyMs: Date.now() - t0 };
    }

    if (service === 'ai' || service === 'all') {
      const t0 = Date.now();
      const configured = aiProviderService.getConfiguredProvider();
      if (configured === 'groq') {
        const probe = await aiProviderService.classifyMaskedTurn({
          systemPrompt:
            'Respond ONLY with JSON {"language":"en","intent":"CONFIRM","confidence":1}.',
          maskedUserPrompt: 'Yes confirm delivery tomorrow morning',
        });
        results.ai = {
          ok: !probe.errorMessage,
          provider: probe.provider,
          model: probe.model,
          latencyMs: probe.latencyMs || Date.now() - t0,
          error: probe.errorMessage,
        };
      } else {
        results.ai = {
          ok: true,
          provider: 'deterministic',
          model: 'rule-nlu-v1',
          latencyMs: Date.now() - t0,
        };
      }
    }

    res.json({ timestamp: new Date().toISOString(), results });
  } catch (err) {
    next(err);
  }
});

opsRouter.post('/tms/sync', async (req, res, next) => {
  try {
    const body = z
      .object({
        tenantApiKey: z.string().optional(),
        maxPages: z.number().int().min(1).max(40).optional(),
        datasetLimit: z.number().int().min(1).max(2000).optional(),
      })
      .parse(req.body ?? {});

    const result = await ndrSyncService.syncFromTmsOrDataset({
      tmsApiKey: body.tenantApiKey,
      maxPages: body.maxPages,
      datasetLimit: body.datasetLimit,
    });
    apiCache.invalidate('shipments', 'ndrs', 'dashboard', 'conversations', 'brands');
    res.json(result);
  } catch (err) {
    next(err);
  }
});

opsRouter.post('/webhooks/tms', async (req, res, next) => {
  try {
    const payload = tmsWebhookNdrSchema.parse(req.body);
    const event = payload.data ?? payload.ndr;
    if (event) {
      await ndrSyncService.upsertNdrAndShipment(event, null);
      apiCache.invalidate('shipments', 'ndrs', 'dashboard', 'conversations', 'brands');
      logger.info('Ingested TMS webhook NDR event', { awb: event.awb, ndrId: event.ndr_id });
    }
    res.status(200).json({ received: true });
  } catch (err) {
    next(err);
  }
});
