import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../integrations/db/prisma.js';
import { apiCache } from '../utils/cache.js';

export const ndrsRouter = Router();

interface NdrListRawRow {
  total: number;
  items: unknown[];
}

ndrsRouter.get('/ndrs', async (req, res, next) => {
  try {
    const {
      reasonCode,
      status,
      brand,
      awb,
      search,
      days,
      page = '1',
      limit = '25',
    } = req.query as Record<string, string | undefined>;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 25));

    const cacheKey = JSON.stringify({
      reasonCode: reasonCode || '',
      status: status || '',
      brand: brand || '',
      awb: awb?.trim() || '',
      search: search?.trim() || '',
      days: days || '',
      pageNum,
      limitNum,
    });

    const payload = await apiCache.getOrSet('ndrs', `list:${cacheKey}`, 120_000, async () => {
      const conditions: Prisma.Sql[] = [];
      if (reasonCode && reasonCode.trim()) {
        conditions.push(Prisma.sql`n."reasonCode"::text = ${reasonCode.trim()}`);
      }
      if (status && status.trim()) {
        conditions.push(Prisma.sql`n."resolutionStatus"::text = ${status.trim()}`);
      }
      if (awb && awb.trim()) {
        conditions.push(Prisma.sql`n."awb" ILIKE ${`%${awb.trim()}%`}`);
      }
      if (brand && brand.trim()) {
        conditions.push(Prisma.sql`LOWER(b."name") = LOWER(${brand.trim()})`);
      }
      if (days && Number(days) > 0) {
        const since = new Date(Date.now() - Number(days) * 24 * 60 * 60 * 1000);
        conditions.push(Prisma.sql`n."attemptedAt" >= ${since}`);
      }
      if (search && search.trim()) {
        const qLike = `%${search.trim()}%`;
        conditions.push(
          Prisma.sql`(n."awb" ILIKE ${qLike} OR n."ndrId" ILIKE ${qLike} OR b."name" ILIKE ${qLike} OR s."customerNameMasked" ILIKE ${qLike})`
        );
      }

      const whereSql = conditions.length > 0 ? Prisma.join(conditions, ' AND ') : Prisma.sql`TRUE`;
      const offsetNum = (pageNum - 1) * limitNum;

      const [rows, stats] = await Promise.all([
        prisma.$queryRaw<NdrListRawRow[]>`
          WITH filtered AS (
            SELECT
              n."id",
              n."ndrId",
              n."awb",
              n."reasonCode"::text AS "reasonCode",
              n."courierRemark",
              n."attemptNo",
              n."attemptedAt",
              n."resolutionStatus"::text AS "resolutionStatus",
              s."status"::text AS "ship_status",
              s."paymentMode"::text AS "ship_paymentMode",
              s."codAmount" AS "ship_codAmount",
              s."addressCity" AS "ship_addressCity",
              s."addressPincode" AS "ship_addressPincode",
              s."customerNameMasked" AS "ship_customerNameMasked",
              s."customerPhoneMasked" AS "ship_customerPhoneMasked",
              s."optedOut" AS "ship_optedOut",
              b."name" AS "brand_name"
            FROM "NDR" n
            INNER JOIN "Shipment" s ON s."id" = n."shipmentId"
            INNER JOIN "Brand" b ON b."id" = s."brandId"
            WHERE ${whereSql}
          ),
          total_cnt AS (
            SELECT COUNT(*)::int AS "total" FROM filtered
          ),
          paged AS (
            SELECT * FROM filtered
            ORDER BY "attemptedAt" DESC, "ndrId" ASC
            LIMIT ${limitNum} OFFSET ${offsetNum}
          )
          SELECT
            (SELECT "total" FROM total_cnt) AS "total",
            (
              SELECT COALESCE(json_agg(row_data), '[]'::json)
              FROM (
                SELECT
                  p."id",
                  p."ndrId",
                  p."awb",
                  p."reasonCode",
                  p."courierRemark",
                  p."attemptNo",
                  p."attemptedAt",
                  p."resolutionStatus",
                  json_build_object(
                    'awb', p."awb",
                    'status', p."ship_status",
                    'paymentMode', p."ship_paymentMode",
                    'codAmount', p."ship_codAmount",
                    'addressCity', p."ship_addressCity",
                    'addressPincode', p."ship_addressPincode",
                    'customerNameMasked', p."ship_customerNameMasked",
                    'customerPhoneMasked', p."ship_customerPhoneMasked",
                    'optedOut', p."ship_optedOut",
                    'brand', json_build_object('name', p."brand_name")
                  ) AS "shipment",
                  (
                    SELECT json_build_object('outcome', ro."outcome"::text, 'confirmedAt', ro."confirmedAt")
                    FROM "RecoveryOutcome" ro
                    WHERE ro."ndrId" = p."id"
                    LIMIT 1
                  ) AS "recoveryOutcome",
                  COALESCE((
                    SELECT json_agg(json_build_object(
                      'id', c."id",
                      'status', c."status"::text,
                      'detectedLanguage', c."detectedLanguage"::text
                    ))
                    FROM (
                      SELECT "id", "status", "detectedLanguage"
                      FROM "Conversation"
                      WHERE "ndrId" = p."id"
                      ORDER BY "startedAt" DESC
                      LIMIT 1
                    ) c
                  ), '[]'::json) AS "conversations"
                FROM paged p
                ORDER BY p."attemptedAt" DESC, p."ndrId" ASC
              ) row_data
            ) AS "items"
        `,
        apiCache.getOrSet('ndrs', 'global_stats', 120_000, async () => {
          const groupedStats = await prisma.nDR.groupBy({
            by: ['resolutionStatus'],
            _count: { id: true },
          });
          const statusCountMap = new Map(groupedStats.map((g) => [g.resolutionStatus, g._count.id]));
          return {
            totalAll: groupedStats.reduce((sum, g) => sum + g._count.id, 0),
            pendingTriage: statusCountMap.get('OPEN') ?? 0,
            inProgress:
              (statusCountMap.get('IN_PROGRESS') ?? 0) + (statusCountMap.get('AWAITING_CUSTOMER') ?? 0),
            resolved:
              (statusCountMap.get('RESOLVED') ?? 0) + (statusCountMap.get('CLOSED') ?? 0),
            escalated: statusCountMap.get('ESCALATED') ?? 0,
          };
        }),
      ]);

      const total = Number(rows[0]?.total ?? 0);
      const data = rows[0]?.items ?? [];

      return { data, page: pageNum, limit: limitNum, total, stats };
    });

    res.json(payload);
  } catch (err) {
    next(err);
  }
});
