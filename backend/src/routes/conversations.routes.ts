import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../integrations/db/prisma.js';
import { conversationService } from '../services/conversation.service.js';
import { reminderService } from '../services/reminder.service.js';
import { takeoverService } from '../services/takeover.service.js';
import { apiCache } from '../utils/cache.js';

export const conversationsRouter = Router();

interface ConvListRawRow {
  total: number;
  items: unknown[];
}

const startSchema = z.object({
  awb: z.string().min(1),
  tmsApiKey: z.string().optional(),
});

const messageSchema = z.object({
  text: z.string().min(1),
  senderType: z.enum(['CUSTOMER', 'HUMAN_AGENT']).optional(),
});

const takeoverSchema = z.object({
  operatorName: z.string().min(1).default('Ops Desk Lead'),
  reason: z.string().min(1).default('Manual operator intervention'),
});

const resolveTakeoverSchema = z.object({
  notes: z.string().min(1),
  outcome: z
    .enum([
      'REATTEMPT_SCHEDULED',
      'ADDRESS_UPDATED',
      'PREPAID_CONVERSION',
      'RTO_CONFIRMED',
      'REDIRECT_REQUESTED',
      'CUSTOMER_OPTED_OUT',
      'NO_RESPONSE',
      'HUMAN_HANDOFF',
      'POLITELY_CLOSED',
    ])
    .optional(),
});

conversationsRouter.get('/conversations', async (req, res, next) => {
  try {
    const {
      status,
      language,
      brand,
      reasonCode,
      search,
      days,
      page = '1',
      limit = '25',
    } = req.query as Record<string, string | undefined>;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 25));

    const cacheKey = JSON.stringify({
      status: status || '',
      language: language || '',
      brand: brand || '',
      reasonCode: reasonCode || '',
      search: search?.trim() || '',
      days: days || '',
      pageNum,
      limitNum,
    });

    const payload = await apiCache.getOrSet('conversations', `list:${cacheKey}`, 120_000, async () => {
      const conditions: Prisma.Sql[] = [];
      if (status && status.trim()) {
        conditions.push(Prisma.sql`c."status"::text = ${status.trim()}`);
      }
      if (language && language.trim()) {
        conditions.push(Prisma.sql`c."detectedLanguage"::text = ${language.trim()}`);
      }
      if (brand && brand.trim()) {
        conditions.push(Prisma.sql`LOWER(b."name") = LOWER(${brand.trim()})`);
      }
      if (reasonCode && reasonCode.trim()) {
        conditions.push(Prisma.sql`n."reasonCode"::text = ${reasonCode.trim()}`);
      }
      if (days && Number(days) > 0) {
        const since = new Date(Date.now() - Number(days) * 24 * 60 * 60 * 1000);
        conditions.push(Prisma.sql`c."startedAt" >= ${since}`);
      }
      if (search && search.trim()) {
        const qLike = `%${search.trim()}%`;
        conditions.push(
          Prisma.sql`(s."awb" ILIKE ${qLike} OR s."customerNameMasked" ILIKE ${qLike} OR c."id" ILIKE ${qLike} OR EXISTS (SELECT 1 FROM "Message" m WHERE m."conversationId" = c."id" AND m."maskedText" ILIKE ${qLike}))`
        );
      }

      const whereSql = conditions.length > 0 ? Prisma.join(conditions, ' AND ') : Prisma.sql`TRUE`;
      const offsetNum = (pageNum - 1) * limitNum;

      const [rows, stats] = await Promise.all([
        prisma.$queryRaw<ConvListRawRow[]>`
          WITH filtered AS (
            SELECT
              c."id",
              c."status"::text AS "status",
              c."detectedLanguage"::text AS "detectedLanguage",
              c."startedAt",
              c."resolvedAt",
              c."updatedAt",
              b."name" AS "brand_name",
              s."awb" AS "ship_awb",
              s."status"::text AS "ship_status",
              s."codAmount" AS "ship_codAmount",
              s."addressCity" AS "ship_addressCity",
              s."customerNameMasked" AS "ship_customerNameMasked",
              s."optedOut" AS "ship_optedOut",
              n."ndrId" AS "ndr_ndrId",
              n."reasonCode"::text AS "ndr_reasonCode",
              n."courierRemark" AS "ndr_courierRemark"
            FROM "Conversation" c
            INNER JOIN "Brand" b ON b."id" = c."brandId"
            INNER JOIN "Shipment" s ON s."id" = c."shipmentId"
            INNER JOIN "NDR" n ON n."id" = c."ndrId"
            WHERE ${whereSql}
          ),
          total_cnt AS (
            SELECT COUNT(*)::int AS "total" FROM filtered
          ),
          paged AS (
            SELECT * FROM filtered
            ORDER BY "updatedAt" DESC, "id" ASC
            LIMIT ${limitNum} OFFSET ${offsetNum}
          )
          SELECT
            (SELECT "total" FROM total_cnt) AS "total",
            (
              SELECT COALESCE(json_agg(row_data), '[]'::json)
              FROM (
                SELECT
                  p."id",
                  p."status",
                  p."detectedLanguage",
                  p."startedAt",
                  p."resolvedAt",
                  json_build_object('name', p."brand_name") AS "brand",
                  json_build_object(
                    'awb', p."ship_awb",
                    'status', p."ship_status",
                    'codAmount', p."ship_codAmount",
                    'addressCity', p."ship_addressCity",
                    'customerNameMasked', p."ship_customerNameMasked",
                    'optedOut', p."ship_optedOut"
                  ) AS "shipment",
                  json_build_object(
                    'ndrId', p."ndr_ndrId",
                    'reasonCode', p."ndr_reasonCode",
                    'courierRemark', p."ndr_courierRemark"
                  ) AS "ndr",
                  (
                    SELECT json_build_object('outcome', ro."outcome"::text, 'confirmedAt', ro."confirmedAt")
                    FROM "RecoveryOutcome" ro
                    WHERE ro."conversationId" = p."id"
                    LIMIT 1
                  ) AS "recoveryOutcome",
                  COALESCE((
                    SELECT json_agg(json_build_object(
                      'id', m."id",
                      'rawText', m."rawText",
                      'createdAt', m."createdAt"
                    ))
                    FROM (
                      SELECT "id", "rawText", "createdAt"
                      FROM "Message"
                      WHERE "conversationId" = p."id"
                      ORDER BY "createdAt" DESC
                      LIMIT 1
                    ) m
                  ), '[]'::json) AS "messages"
                FROM paged p
                ORDER BY p."updatedAt" DESC, p."id" ASC
              ) row_data
            ) AS "items"
        `,
        apiCache.getOrSet('conversations', 'global_stats', 120_000, async () => {
          const grouped = await prisma.conversation.groupBy({
            by: ['status', 'humanTakeoverActive'],
            _count: { id: true },
          });
          let totalAll = 0;
          let resolved = 0;
          let pending = 0;
          let aiHandled = 0;
          for (const row of grouped) {
            totalAll += row._count.id;
            if (row.status === 'RESOLVED' || row.status === 'CLOSED') {
              resolved += row._count.id;
            } else {
              pending += row._count.id;
            }
            if (!row.humanTakeoverActive) {
              aiHandled += row._count.id;
            }
          }
          const aiHandledPct = totalAll > 0 ? Math.round((aiHandled / totalAll) * 100) : 100;
          return { totalAll, resolved, pending, aiHandledPct };
        }),
      ]);

      const total = Number(rows[0]?.total ?? 0);
      const data = rows[0]?.items ?? [];

      return {
        data,
        page: pageNum,
        limit: limitNum,
        total,
        stats,
      };
    });

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

conversationsRouter.post('/conversations/start', async (req, res, next) => {
  try {
    const parsed = startSchema.parse(req.body);
    const result = await conversationService.startConversationForAwb({
      awb: parsed.awb,
      channel: 'WEB_CHAT',
      tmsApiKey: parsed.tmsApiKey,
    });
    apiCache.invalidate('conversations', 'dashboard', 'shipments', 'ndrs');
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

conversationsRouter.get('/conversations/:id', async (req, res, next) => {
  try {
    const convId = req.params.id;
    const conversation = await apiCache.getOrSet('conversations', `detail:${convId}`, 60_000, async () => {
      return prisma.conversation.findUnique({
        where: { id: convId },
        select: {
          id: true,
          status: true,
          detectedLanguage: true,
          humanTakeoverActive: true,
          startedAt: true,
          resolvedAt: true,
          brand: { select: { name: true, config: true } },
          shipment: {
            select: {
              awb: true,
              status: true,
              paymentMode: true,
              paymentLink: true,
              codAmount: true,
              addressCity: true,
              addressPincode: true,
              customerNameMasked: true,
              optedOut: true,
              writebacks: {
                orderBy: { createdAt: 'desc' },
                select: {
                  id: true,
                  operationId: true,
                  actionType: true,
                  status: true,
                  reconciledAt: true,
                },
              },
            },
          },
          ndr: {
            select: {
              ndrId: true,
              reasonCode: true,
              courierRemark: true,
              attemptNo: true,
              resolutionStatus: true,
            },
          },
          messages: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              senderType: true,
              rawText: true,
              language: true,
              intent: true,
              createdAt: true,
            },
          },
          recoveryOutcome: {
            select: {
              outcome: true,
              estimatedSavingsInr: true,
              confirmedAt: true,
            },
          },
          executions: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              provider: true,
              model: true,
              promptMasked: true,
              intent: true,
              costInr: true,
              piiMaskingApplied: true,
            },
          },
        },
      });
    });
    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    res.json(conversation);
  } catch (err) {
    next(err);
  }
});

conversationsRouter.post('/conversations/:id/messages', async (req, res, next) => {
  try {
    const parsed = messageSchema.parse(req.body);
    const result = await conversationService.processCustomerMessage({
      conversationId: req.params.id,
      text: parsed.text,
      senderType: parsed.senderType,
    });
    apiCache.invalidate('conversations', 'dashboard', 'shipments', 'ndrs', 'takeovers');
    res.json(result);
  } catch (err) {
    next(err);
  }
});

conversationsRouter.post('/conversations/:id/reminder', async (req, res, next) => {
  try {
    const result = await reminderService.sendSingleReminderOrEscalate(req.params.id);
    apiCache.invalidate('conversations', 'dashboard', 'shipments', 'ndrs', 'takeovers');
    res.json(result);
  } catch (err) {
    next(err);
  }
});

conversationsRouter.post('/conversations/:id/takeover', async (req, res, next) => {
  try {
    const parsed = takeoverSchema.parse(req.body ?? {});
    const takeover = await takeoverService.initiateTakeover({
      conversationId: req.params.id,
      operatorName: parsed.operatorName,
      reason: parsed.reason,
    });
    apiCache.invalidate('takeovers', 'conversations', 'dashboard', 'ndrs');
    res.status(201).json(takeover);
  } catch (err) {
    next(err);
  }
});

conversationsRouter.post('/conversations/:id/resolve-takeover', async (req, res, next) => {
  try {
    const parsed = resolveTakeoverSchema.parse(req.body);
    const result = await takeoverService.resolveTakeover({
      conversationId: req.params.id,
      notes: parsed.notes,
      outcome: parsed.outcome,
    });
    apiCache.invalidate('takeovers', 'conversations', 'dashboard', 'shipments', 'ndrs');
    res.json(result);
  } catch (err) {
    next(err);
  }
});
