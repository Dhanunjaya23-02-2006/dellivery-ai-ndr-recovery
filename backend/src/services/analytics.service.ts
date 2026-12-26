import { prisma } from '../integrations/db/prisma.js';
import { apiCache } from '../utils/cache.js';

interface MetricsQueryRow {
  totalShipments: number;
  totalNdrs: number;
  conversationsStarted: number;
  pendingTakeovers: number;
  activeBrands: number;
  totalExecutions: number;
  totalLlmInr: number;
  resolvedShipments: number;
  rescuedShipments: number;
  rtoConfirmed: number;
  avgTimeToResolveMinutes: number | null;
  costSettingJson: {
    messagingCostPerConversationInr?: number;
    rtoSavingsPerShipmentInr?: number;
  } | null;
}

interface DailyTrendRawItem {
  label: string;
  ndrCount: number;
  contactedCount: number;
  rescuedCount: number;
  rtoCount: number;
}

interface RecoveryAnalyticsRawRow {
  outcomeCounts: Array<{ outcome: string; count: number; savingsInr: number }>;
  reasonDistribution: Array<{ reasonCode: string; count: number }>;
  languageDistribution: Array<{ language: string; count: number }>;
  brandStats: Array<{ brand: string; shipments: number; conversations: number }>;
  dailyTrend: DailyTrendRawItem[];
  recentShipments: Array<{
    awb: string;
    brand: string;
    customerNameMasked: string;
    status: string;
    reasonCode: string;
    conversationId: string | null;
    updatedAt: string;
  }>;
}

export class AnalyticsService {
  async getDashboardMetrics() {
    return apiCache.getOrSet('dashboard', 'metrics', 120_000, async () => {
      const rows = await prisma.$queryRaw<MetricsQueryRow[]>`
        SELECT
          (SELECT COUNT(*)::int FROM "Shipment") AS "totalShipments",
          (SELECT COUNT(*)::int FROM "NDR") AS "totalNdrs",
          (SELECT COUNT(*)::int FROM "Conversation") AS "conversationsStarted",
          (SELECT COUNT(*)::int FROM "HumanTakeover" WHERE "status" IN ('PENDING', 'ACTIVE')) AS "pendingTakeovers",
          (SELECT COUNT(*)::int FROM "Brand" WHERE "active" = true) AS "activeBrands",
          (SELECT COUNT(*)::int FROM "AgentExecution") AS "totalExecutions",
          (SELECT COALESCE(SUM("costInr"), 0)::double precision FROM "AgentExecution") AS "totalLlmInr",
          (SELECT COUNT(*)::int FROM "RecoveryOutcome") AS "resolvedShipments",
          (SELECT COUNT(*)::int FROM "RecoveryOutcome" WHERE "outcome" IN ('REATTEMPT_SCHEDULED', 'ADDRESS_UPDATED', 'PREPAID_CONVERSION')) AS "rescuedShipments",
          (SELECT COUNT(*)::int FROM "RecoveryOutcome" WHERE "outcome" = 'RTO_CONFIRMED') AS "rtoConfirmed",
          (
            SELECT AVG(GREATEST(0, EXTRACT(EPOCH FROM (COALESCE(c."resolvedAt", ro."confirmedAt") - c."startedAt")) / 60.0))::double precision
            FROM "RecoveryOutcome" ro
            INNER JOIN "Conversation" c ON c."id" = ro."conversationId"
          ) AS "avgTimeToResolveMinutes",
          (SELECT "valueJson" FROM "SystemSetting" WHERE "key" = 'cost_model' LIMIT 1) AS "costSettingJson"
      `;

      const row = rows[0];
      const totalShipments = Number(row?.totalShipments ?? 0);
      const totalNdrs = Number(row?.totalNdrs ?? 0);
      const conversationsStarted = Number(row?.conversationsStarted ?? 0);
      const resolvedShipments = Number(row?.resolvedShipments ?? 0);
      const rescuedShipments = Number(row?.rescuedShipments ?? 0);
      const rtoConfirmed = Number(row?.rtoConfirmed ?? 0);
      const pendingTakeovers = Number(row?.pendingTakeovers ?? 0);
      const activeBrands = Number(row?.activeBrands ?? 0);
      const totalExecutions = Number(row?.totalExecutions ?? 0);
      const totalLlmInr = Number(row?.totalLlmInr ?? 0);
      const avgTimeToResolveMinutes = row?.avgTimeToResolveMinutes
        ? Number(Number(row.avgTimeToResolveMinutes).toFixed(1))
        : 0;

      const rescuePercentage =
        conversationsStarted > 0
          ? Number(((rescuedShipments / conversationsStarted) * 100).toFixed(1))
          : 0;

      const costCfg = row?.costSettingJson ?? {};
      const msgCostPerConv = costCfg.messagingCostPerConversationInr ?? 0.25;
      const rtoSavingUnit = costCfg.rtoSavingsPerShipmentInr ?? 175;

      const totalEstimatedCostInr = totalLlmInr + conversationsStarted * msgCostPerConv;
      const costPerRescuedShipmentInr =
        rescuedShipments > 0 ? Number((totalEstimatedCostInr / rescuedShipments).toFixed(2)) : 0;

      return {
        totalShipments,
        ndrEvents: totalNdrs,
        customersContacted: conversationsStarted,
        resolvedShipments,
        rescuedShipments,
        rtoConfirmed,
        rescuePercentage,
        avgTimeToResolveMinutes,
        pendingHumanIntervention: pendingTakeovers,
        estimatedSavingsInr: rescuedShipments * rtoSavingUnit,
        costPerRescuedShipmentInr,
        totalExecutions,
        activeBrands,
      };
    });
  }

  async getRecoveryAnalytics(days?: number) {
    const validDays = days && Number.isFinite(days) && days > 0 ? Math.floor(days) : null;
    const cacheKey = `recovery:days=${validDays ?? 'all'}`;

    return apiCache.getOrSet('dashboard', cacheKey, 120_000, async () => {
      const since = validDays
        ? new Date(Date.now() - validDays * 24 * 60 * 60 * 1000)
        : new Date(0);

      const rows = await prisma.$queryRaw<RecoveryAnalyticsRawRow[]>`
        WITH
          outcomes AS (
            SELECT
              "outcome"::text AS "outcome",
              COUNT(*)::int AS "count",
              COALESCE(SUM("estimatedSavingsInr"), 0)::double precision AS "savingsInr"
            FROM "RecoveryOutcome"
            WHERE "confirmedAt" >= ${since}
            GROUP BY "outcome"
          ),
          reasons AS (
            SELECT
              "reasonCode"::text AS "reasonCode",
              COUNT(*)::int AS "count"
            FROM "NDR"
            WHERE "attemptedAt" >= ${since}
            GROUP BY "reasonCode"
            ORDER BY "count" DESC
          ),
          langs AS (
            SELECT
              COALESCE("detectedLanguage"::text, 'UNKNOWN') AS "language",
              COUNT(*)::int AS "count"
            FROM "Conversation"
            WHERE "startedAt" >= ${since}
            GROUP BY "detectedLanguage"
          ),
          brands AS (
            SELECT
              b."name" AS "brand",
              (SELECT COUNT(*)::int FROM "Shipment" s WHERE s."brandId" = b."id") AS "shipments",
              (SELECT COUNT(*)::int FROM "Conversation" c WHERE c."brandId" = b."id") AS "conversations"
            FROM "Brand" b
            ORDER BY b."name" ASC
          ),
          daily_trend AS (
            SELECT
              DATE(n."attemptedAt") AS "day",
              TO_CHAR(DATE(n."attemptedAt"), 'Mon DD') AS "label",
              COUNT(DISTINCT n."id")::int AS "ndrCount",
              COUNT(DISTINCT c."id")::int AS "contactedCount",
              COUNT(DISTINCT CASE WHEN ro."outcome" IN ('REATTEMPT_SCHEDULED', 'ADDRESS_UPDATED', 'PREPAID_CONVERSION') THEN ro."id" END)::int AS "rescuedCount",
              COUNT(DISTINCT CASE WHEN ro."outcome" = 'RTO_CONFIRMED' THEN ro."id" END)::int AS "rtoCount"
            FROM "NDR" n
            LEFT JOIN "Conversation" c ON c."ndrId" = n."id"
            LEFT JOIN "RecoveryOutcome" ro ON ro."ndrId" = n."id"
            WHERE n."attemptedAt" >= ${since}
            GROUP BY 1, 2
            ORDER BY 1 ASC
          ),
          recent AS (
            SELECT
              s."awb" AS "awb",
              b."name" AS "brand",
              s."customerNameMasked" AS "customerNameMasked",
              COALESCE(
                (SELECT ro."outcome"::text FROM "RecoveryOutcome" ro WHERE ro."shipmentId" = s."id" LIMIT 1),
                s."status"::text
              ) AS "status",
              COALESCE(
                (SELECT n."reasonCode"::text FROM "NDR" n WHERE n."shipmentId" = s."id" ORDER BY n."attemptedAt" DESC LIMIT 1),
                'NDR'
              ) AS "reasonCode",
              (SELECT c."id" FROM "Conversation" c WHERE c."shipmentId" = s."id" ORDER BY c."startedAt" DESC LIMIT 1) AS "conversationId",
              COALESCE(
                (SELECT n."attemptedAt" FROM "NDR" n WHERE n."shipmentId" = s."id" ORDER BY n."attemptedAt" DESC LIMIT 1),
                s."updatedAt"
              ) AS "updatedAt"
            FROM "Shipment" s
            INNER JOIN "Brand" b ON b."id" = s."brandId"
            ORDER BY s."updatedAt" DESC
            LIMIT 3
          )
        SELECT
          (SELECT COALESCE(json_agg(outcomes), '[]'::json) FROM outcomes) AS "outcomeCounts",
          (SELECT COALESCE(json_agg(reasons), '[]'::json) FROM reasons) AS "reasonDistribution",
          (SELECT COALESCE(json_agg(langs), '[]'::json) FROM langs) AS "languageDistribution",
          (SELECT COALESCE(json_agg(brands), '[]'::json) FROM brands) AS "brandStats",
          (SELECT COALESCE(json_agg(json_build_object(
            'label', dt."label",
            'ndrCount', dt."ndrCount",
            'contactedCount', dt."contactedCount",
            'rescuedCount', dt."rescuedCount",
            'rtoCount', dt."rtoCount"
          ) ORDER BY dt."day" ASC), '[]'::json) FROM daily_trend dt) AS "dailyTrend",
          (SELECT COALESCE(json_agg(recent), '[]'::json) FROM recent) AS "recentShipments"
      `;

      const row = rows[0];
      const dailyTrend = (row?.dailyTrend ?? []).map((d) => ({
        label: d.label,
        ndrCount: d.ndrCount,
        contactedCount: d.contactedCount,
        rescuedCount: d.rescuedCount,
        rtoCount: d.rtoCount,
        rescueRate:
          d.contactedCount > 0 ? Number(((d.rescuedCount / d.contactedCount) * 100).toFixed(1)) : 0,
        contactRate:
          d.ndrCount > 0 ? Number(((d.contactedCount / d.ndrCount) * 100).toFixed(1)) : 0,
        rtoRate: d.ndrCount > 0 ? Number(((d.rtoCount / d.ndrCount) * 100).toFixed(1)) : 0,
      }));

      return {
        outcomeCounts: row?.outcomeCounts ?? [],
        reasonDistribution: row?.reasonDistribution ?? [],
        languageDistribution: row?.languageDistribution ?? [],
        brandStats: row?.brandStats ?? [],
        dailyTrend,
        recentShipments: (row?.recentShipments ?? []).map((r) => ({
          ...r,
          updatedAt: new Date(r.updatedAt).toISOString(),
        })),
      };
    });
  }
}

export const analyticsService = new AnalyticsService();
