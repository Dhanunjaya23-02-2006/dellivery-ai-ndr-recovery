import { env } from '../config/env.js';
import { redisService } from '../integrations/redis/client.js';
import { prisma } from '../integrations/db/prisma.js';
import { emitRealtimeEvent } from '../realtime/socket.js';
import { conversationService } from './conversation.service.js';
import { ndrSyncService } from './ndrSync.service.js';
import { runEvalHarness, type EvalProgressPayload, type EvalReport } from '../eval/runHarness.js';
import { apiCache } from '../utils/cache.js';

export class EvalService {
  private currentProgress: EvalProgressPayload | null = null;

  async startEvalConversation(params: { awb: string; tmsApiKey: string }) {
    const syncRes = await ndrSyncService.syncSingleAwbFromTms(params.awb, params.tmsApiKey);
    const started = await conversationService.startConversationForAwb({
      awb: params.awb,
      channel: 'EVAL',
      tmsApiKey: params.tmsApiKey,
      maskingContext: {
        customerName: syncRes.rawCustomerContext.customerName,
        customerPhone: syncRes.rawCustomerContext.customerPhone,
        savedAddressLine1: syncRes.rawCustomerContext.savedAddressLine1,
      },
      itemName: syncRes.rawCustomerContext.itemName,
    });

    return {
      conversation_id: started.conversation.id,
      messages: started.messages.map((m) => ({ text: m.text })),
    };
  }

  async processEvalMessage(params: { conversationId: string; text: string }) {
    const keyFromRedis = await redisService.getJson<string>(`eval:key:${params.conversationId}`);
    const tmsApiKey = keyFromRedis || env.TMS_API_KEY || undefined;

    const result = await conversationService.processCustomerMessage({
      conversationId: params.conversationId,
      text: params.text,
      senderType: 'CUSTOMER',
      tmsApiKey,
    });

    return {
      messages: result.replies.map((r) => ({ text: r.text })),
    };
  }

  async getLatestEvalSummary() {
    const data = await apiCache.getOrSet('eval', 'summary', 300_000, async () => {
      const [latestSetting, historySetting] = await Promise.all([
        prisma.systemSetting.findUnique({ where: { key: 'latest_eval_report' } }),
        prisma.systemSetting.findUnique({ where: { key: 'eval_run_history' } }),
      ]);
      const summary = (latestSetting?.valueJson as EvalReport | null) ?? null;
      const history = Array.isArray(historySetting?.valueJson)
        ? (historySetting.valueJson as unknown as EvalReport[])
        : summary
          ? [summary]
          : [];
      return { summary, history };
    });

    return {
      summary: data.summary,
      history: data.history,
      progress: this.currentProgress,
    };
  }

  async triggerEvalHarness(limit?: number) {
    try {
      const report = await runEvalHarness({
        limit,
        onProgress: (p) => {
          this.currentProgress = p;
          emitRealtimeEvent('eval:progress', p);
        },
      });

      const historySetting = await prisma.systemSetting.findUnique({
        where: { key: 'eval_run_history' },
      });
      const existing = Array.isArray(historySetting?.valueJson)
        ? (historySetting.valueJson as unknown as EvalReport[])
        : [];
      const nextHistory = [report, ...existing].slice(0, 10);

      await Promise.all([
        prisma.systemSetting.upsert({
          where: { key: 'latest_eval_report' },
          update: { valueJson: report as never },
          create: { key: 'latest_eval_report', valueJson: report as never },
        }),
        prisma.systemSetting.upsert({
          where: { key: 'eval_run_history' },
          update: { valueJson: nextHistory as never },
          create: { key: 'eval_run_history', valueJson: nextHistory as never },
        }),
      ]);

      this.currentProgress = null;
      apiCache.invalidate('eval');
      emitRealtimeEvent('eval:completed', report);
      return report;
    } catch (err) {
      this.currentProgress = null;
      throw err;
    }
  }
}

export const evalService = new EvalService();
