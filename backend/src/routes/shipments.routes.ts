import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../integrations/db/prisma.js';
import { ndrSyncService } from '../services/ndrSync.service.js';
import { apiCache } from '../utils/cache.js';

export const shipmentsRouter = Router();

interface ShipmentListRawRow {
  total: number;
  items: unknown[];
}

shipmentsRouter.get('/shipments', async (req, res, next) => {
  try {
    const {
      awb,
      brand,
      reasonCode,
      status,
      language,
      from,
      to,
      page = '1',
      limit = '25',
    } = req.query as Record<string, string | undefined>;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 25));

    const cacheKey = JSON.stringify({
      awb: awb?.trim() || '',
      brand: brand || '',
      reasonCode: reasonCode || '',
      status: status || '',
      language: language || '',
      from: from || '',
      to: to || '',
      pageNum,
      limitNum,
    });

    const payload = await apiCache.getOrSet('shipments', `list:${cacheKey}`, 120_000, async () => {
      const conditions: Prisma.Sql[] = [];
      if (awb && awb.trim()) {
        conditions.push(Prisma.sql`s."awb" ILIKE ${`%${awb.trim()}%`}`);
      }
      if (brand && brand.trim()) {
        conditions.push(Prisma.sql`LOWER(b."name") = LOWER(${brand.trim()})`);
      }
      if (status && status.trim()) {
        conditions.push(Prisma.sql`s."status"::text = ${status.trim()}`);
      }
      if (language && language.trim()) {
        conditions.push(Prisma.sql`LOWER(COALESCE(s."preferredLanguage", '')) = LOWER(${language.trim()})`);
      }
      if (reasonCode || from || to) {
        const ndrConds: Prisma.Sql[] = [Prisma.sql`nf."shipmentId" = s."id"`];
        if (reasonCode && reasonCode.trim()) {
          ndrConds.push(Prisma.sql`nf."reasonCode"::text = ${reasonCode.trim()}`);
        }
        if (from && from.trim()) {
          ndrConds.push(Prisma.sql`nf."attemptedAt" >= ${new Date(from)}`);
        }
        if (to && to.trim()) {
          ndrConds.push(Prisma.sql`nf."attemptedAt" <= ${new Date(to)}`);
        }
        conditions.push(
          Prisma.sql`EXISTS (SELECT 1 FROM "NDR" nf WHERE ${Prisma.join(ndrConds, ' AND ')})`
        );
      }

      const whereSql = conditions.length > 0 ? Prisma.join(conditions, ' AND ') : Prisma.sql`TRUE`;
      const offsetNum = (pageNum - 1) * limitNum;

      const rows = await prisma.$queryRaw<ShipmentListRawRow[]>`
        WITH filtered AS (
          SELECT
            s."id",
            s."awb",
            s."status"::text AS "status",
            s."paymentMode"::text AS "paymentMode",
            s."codAmount",
            s."addressCity",
            s."addressPincode",
            s."customerNameMasked",
            s."preferredLanguage",
            s."optedOut",
            s."updatedAt",
            b."id" AS "brand_id",
            b."name" AS "brand_name",
            b."slug" AS "brand_slug"
          FROM "Shipment" s
          INNER JOIN "Brand" b ON b."id" = s."brandId"
          WHERE ${whereSql}
        ),
        total_cnt AS (
          SELECT COUNT(*)::int AS "total" FROM filtered
        ),
        paged AS (
          SELECT * FROM filtered
          ORDER BY "updatedAt" DESC, "awb" ASC
          LIMIT ${limitNum} OFFSET ${offsetNum}
        )
        SELECT
          (SELECT "total" FROM total_cnt) AS "total",
          (
            SELECT COALESCE(json_agg(row_data), '[]'::json)
            FROM (
              SELECT
                p."id",
                p."awb",
                p."status",
                p."paymentMode",
                p."codAmount",
                p."addressCity",
                p."addressPincode",
                p."customerNameMasked",
                p."preferredLanguage",
                p."optedOut",
                p."updatedAt",
                json_build_object('id', p."brand_id", 'name', p."brand_name", 'slug', p."brand_slug") AS "brand",
                COALESCE((
                  SELECT json_agg(json_build_object(
                    'id', n."id",
                    'ndrId', n."ndrId",
                    'reasonCode', n."reasonCode"::text,
                    'attemptedAt', n."attemptedAt",
                    'resolutionStatus', n."resolutionStatus"::text
                  ))
                  FROM (
                    SELECT "id", "ndrId", "reasonCode", "attemptedAt", "resolutionStatus"
                    FROM "NDR"
                    WHERE "shipmentId" = p."id"
                    ORDER BY "attemptedAt" DESC
                    LIMIT 1
                  ) n
                ), '[]'::json) AS "ndrs",
                COALESCE((
                  SELECT json_agg(json_build_object(
                    'id', c."id",
                    'status', c."status"::text,
                    'detectedLanguage', c."detectedLanguage"::text
                  ))
                  FROM (
                    SELECT "id", "status", "detectedLanguage"
                    FROM "Conversation"
                    WHERE "shipmentId" = p."id"
                    ORDER BY "startedAt" DESC
                    LIMIT 1
                  ) c
                ), '[]'::json) AS "conversations",
                COALESCE((
                  SELECT json_agg(json_build_object('outcome', ro."outcome"::text))
                  FROM (
                    SELECT "outcome"
                    FROM "RecoveryOutcome"
                    WHERE "shipmentId" = p."id"
                    LIMIT 1
                  ) ro
                ), '[]'::json) AS "recoveryOutcomes"
              FROM paged p
              ORDER BY p."updatedAt" DESC, p."awb" ASC
            ) row_data
          ) AS "items"
      `;

      const total = Number(rows[0]?.total ?? 0);
      const items = rows[0]?.items ?? [];

      return {
        data: items,
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      };
    });

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

shipmentsRouter.get('/shipments/:awb', async (req, res, next) => {
  try {
    const awb = req.params.awb;
    const shipment = await apiCache.getOrSet('shipments', `detail:${awb}`, 120_000, async () => {
      return prisma.shipment.findUnique({
        where: { awb },
        include: {
          brand: { include: { config: true } },
          ndrs: { orderBy: { attemptedAt: 'desc' } },
          conversations: { orderBy: { startedAt: 'desc' } },
          recoveryOutcomes: true,
          writebacks: { orderBy: { createdAt: 'desc' } },
          optOut: true,
        },
      });
    });
    if (!shipment) {
      res.status(404).json({ error: 'Shipment not found' });
      return;
    }
    res.json(shipment);
  } catch (err) {
    next(err);
  }
});

shipmentsRouter.get('/shipments/:awb/timeline', async (req, res, next) => {
  try {
    const awb = req.params.awb;
    const payload = await apiCache.getOrSet('shipments', `timeline:${awb}`, 120_000, async () => {
      const shipment = await prisma.shipment.findUnique({
        where: { awb },
        select: {
          awb: true,
          status: true,
          paymentMode: true,
          codAmount: true,
          addressCity: true,
          addressPincode: true,
          customerNameMasked: true,
          customerPhoneMasked: true,
          preferredLanguage: true,
          optedOut: true,
          brand: { select: { name: true } },
          timelines: { orderBy: { occurredAt: 'asc' } },
          writebacks: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              operationId: true,
              idempotencyKey: true,
              actionType: true,
              status: true,
              attemptCount: true,
              reconciledAt: true,
            },
          },
          conversations: {
            orderBy: { startedAt: 'desc' },
            take: 1,
            select: {
              id: true,
              status: true,
              detectedLanguage: true,
              executions: { select: { costInr: true } },
            },
          },
          recoveryOutcomes: {
            orderBy: { confirmedAt: 'desc' },
            take: 1,
            select: { outcome: true, confirmedAt: true, estimatedSavingsInr: true },
          },
        },
      });
      if (!shipment) return null;
      const latestConv = shipment.conversations[0];
      const aiCostInr = latestConv
        ? Number(latestConv.executions.reduce((sum, e) => sum + (e.costInr ?? 0), 0).toFixed(2))
        : 0;
      return {
        awb: shipment.awb,
        brand: shipment.brand.name,
        status: shipment.status,
        paymentMode: shipment.paymentMode,
        codAmount: shipment.codAmount,
        addressCity: shipment.addressCity,
        addressPincode: shipment.addressPincode,
        customerNameMasked: shipment.customerNameMasked,
        customerPhoneMasked: shipment.customerPhoneMasked,
        language: latestConv?.detectedLanguage ?? shipment.preferredLanguage ?? 'EN',
        conversationId: latestConv?.id ?? null,
        recoveryAction: shipment.recoveryOutcomes[0]?.outcome ?? null,
        aiCostInr,
        optedOut: shipment.optedOut,
        timeline: shipment.timelines,
        writebacks: shipment.writebacks,
      };
    });
    if (!payload) {
      res.status(404).json({ error: 'Shipment not found' });
      return;
    }
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

shipmentsRouter.post('/shipments/:awb/reconcile', async (req, res, next) => {
  try {
    const apiKey = (req.body as { tmsApiKey?: string })?.tmsApiKey || env.TMS_API_KEY;
    if (!apiKey) {
      res.status(400).json({ error: 'TMS_API_KEY is required for live TMS reconciliation' });
      return;
    }
    const result = await ndrSyncService.reconcileShipmentFromTms(req.params.awb, apiKey);
    apiCache.invalidate('shipments', 'ndrs', 'dashboard', 'conversations');
    res.json(result);
  } catch (err) {
    next(err);
  }
});
