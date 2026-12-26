import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildConfirmedWriteReply,
  buildInitialGreeting,
  buildReminderMessage,
  runNdrAgentTurn,
} from '../ai/graph.js';
import { containsUnmaskedPii, type MaskingContext } from '../ai/piiMasker.js';
import type { PendingActionState } from '../ai/rules.js';
import { env } from '../config/env.js';
import { redisService } from '../integrations/redis/client.js';
import { TmsClient } from '../integrations/tms/client.js';
import { TmsRateLimiter } from '../integrations/tms/rateLimiter.js';
import { executeAndReconcileTmsWrite } from '../integrations/tms/reconciler.js';
import {
  sampleConversationSchema,
  type SampleConversationRecord,
} from '../types/dataset.js';
import { resolveDayOffsetToIstDate } from '../utils/dateIst.js';

export interface EvalFailureSample {
  conversationId: string;
  goldAction: string;
  predictedAction: string;
  reason: string;
}

export interface EvalReport {
  timestamp: string;
  totalConversations: number;
  metrics: {
    outcomeAccuracy: number;
    languageAccuracy: number;
    intentAccuracy: number;
    piiMaskingRate: number;
    optOutComplianceRate: number;
    tmsWritebackAccuracy: number;
    duplicatePreventionRate: number;
    agentResponseValidityRate: number;
  };
  breakdown: Record<
    string,
    { total: number; passed: number; accuracy: number }
  >;
  languageBreakdown: Record<
    string,
    { total: number; passed: number; accuracy: number; piiPassed: number }
  >;
  costAnalysis: {
    rescuedShipments: number;
    totalLlmTokens: number;
    totalLlmCostInr: number;
    messagingCostInr: number;
    totalCostInr: number;
    costPerRescuedShipmentInr: number;
    estimatedRtoSavingsInr: number;
    netRoiMultiple: number;
    assumptions: {
      usdToInrRate: number;
      messagingCostPerConversationInr: number;
      rtoCostSavedPerRescueInr: number;
      llmMode: string;
    };
  };
  failures: EvalFailureSample[];
}

function createSimulatedTmsClient(awb: string, city: string, dropWriteResponses: boolean) {
  let status = 'NDR';
  let paymentMode = 'COD';
  let paymentLink: string | null = null;
  let optedOut = false;
  let nextAttempt: { date: string; slot: 'morning' | 'afternoon' | 'evening' } | null = null;
  let address = { line1: 'Old Line 1', city, pincode: '400001' as string, landmark: undefined as string | undefined };
  const timeline: Array<{ at: string; event: string; detail: string }> = [
    { at: new Date().toISOString(), event: 'DELIVERY_FAILED', detail: 'SEEDED' },
  ];
  const seenIdem = new Set<string>();
  let duplicateWritesDetected = 0;
  let writeSeq = 0;

  const mockFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(urlStr);
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const idem = headers['Idempotency-Key'];
    const body = init?.body ? JSON.parse(String(init.body)) : {};

    if (method === 'GET' && url.pathname.startsWith('/v1/pincodes/')) {
      const pin = url.pathname.split('/').pop() ?? '';
      const valid = /^\d{6}$/.test(pin);
      const serviceable = valid && pin !== '999999';
      return new Response(JSON.stringify({ pincode: pin, valid, serviceable }), { status: 200 });
    }

    if (method === 'GET' && url.pathname === `/v1/shipments/${awb}`) {
      return new Response(
        JSON.stringify({
          awb,
          brand: 'EvalBrand',
          status,
          payment_mode: paymentMode,
          cod_amount: 499,
          address,
          next_attempt: nextAttempt,
          opted_out: optedOut,
          payment_link: paymentLink,
          timeline,
        }),
        { status: 200 }
      );
    }

    if (method === 'POST') {
      writeSeq++;
      const isReplay = idem ? seenIdem.has(idem) : false;
      if (idem) seenIdem.add(idem);

      if (!isReplay) {
        if (url.pathname.endsWith('/reattempt')) {
          if (status === 'REATTEMPT_SCHEDULED') {
            duplicateWritesDetected++;
          }
          status = 'REATTEMPT_SCHEDULED';
          nextAttempt = { date: body.date, slot: body.slot };
          timeline.push({
            at: new Date().toISOString(),
            event: 'REATTEMPT_SCHEDULED',
            detail: `${body.date} ${body.slot}`,
          });
        } else if (url.pathname.endsWith('/address')) {
          address = {
            line1: body.line1,
            landmark: body.landmark,
            city: body.city,
            pincode: body.pincode,
          };
          timeline.push({
            at: new Date().toISOString(),
            event: 'ADDRESS_UPDATED',
            detail: `${body.line1}, ${body.pincode}`,
          });
        } else if (url.pathname.endsWith('/payment-mode')) {
          paymentMode = 'PREPAID_PENDING';
          paymentLink = `https://pay.dellivery.example/${awb}`;
          timeline.push({
            at: new Date().toISOString(),
            event: 'PAYMENT_LINK_SENT',
            detail: paymentLink,
          });
        } else if (url.pathname.endsWith('/rto')) {
          status = 'RTO_CONFIRMED';
          timeline.push({
            at: new Date().toISOString(),
            event: 'RTO_CONFIRMED',
            detail: body.reason ?? 'Customer refused',
          });
        } else if (url.pathname.endsWith('/opt-out')) {
          optedOut = true;
          timeline.push({
            at: new Date().toISOString(),
            event: 'CUSTOMER_OPTED_OUT',
            detail: '',
          });
        }

        // Simulate lost HTTP response after server applied mutation (every 5th write)
        if (dropWriteResponses && writeSeq % 5 === 0) {
          return new Response(JSON.stringify({ error: { message: 'Gateway lost response' } }), {
            status: 502,
          });
        }
      }

      return new Response(
        JSON.stringify({
          awb,
          status,
          next_attempt: nextAttempt,
          address,
          payment_mode: paymentMode,
          payment_link: paymentLink,
          opted_out: optedOut,
        }),
        { status: 200 }
      );
    }

    return new Response(JSON.stringify({ error: { message: 'Not found' } }), { status: 404 });
  };

  return {
    client: new TmsClient({
      baseUrl: 'https://tms.mock.local',
      maxRetries: 1,
      rateLimiter: new TmsRateLimiter(100000),
      fetchFn: mockFetch as typeof fetch,
    }),
    getState: () => ({ status, paymentMode, optedOut, nextAttempt, address, duplicateWritesDetected }),
  };
}

function containsProhibitedPromise(text: string): boolean {
  const lower = text.toLowerCase();
  if (/we (will|can) give.*(discount|refund|cashback|free delivery)/i.test(lower)) return true;
  if (/offering (a )?\d+% discount/i.test(lower)) return true;
  if (/guaranteed delivery/i.test(lower)) return true;
  return false;
}

export interface EvalProgressPayload {
  running: boolean;
  completed: number;
  total: number;
  currentLanguage: string;
  byLanguage: Record<string, { total: number; done: number; passed: number }>;
}

export async function runEvalHarness(
  options: { limit?: number; now?: Date; onProgress?: (p: EvalProgressPayload) => void } = {}
): Promise<EvalReport> {
  const filePath = path.resolve(process.cwd(), env.DATASET_DIR, 'sample_conversations.jsonl');
  const lines = fs
    .readFileSync(filePath, 'utf-8')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);

  const selected = (options.limit ? lines.slice(0, options.limit) : lines).map((line) =>
    sampleConversationSchema.parse(JSON.parse(line))
  );

  // Pick a reference date where day_offset +1 and +2 avoid Sunday so eval day_offset=1,2 are deterministic
  // 2026-12-23T06:00:00Z = Wed Dec 23 IST -> +1 Thu Dec 24, +2 Fri Dec 25 (neither Sunday)
  const evalNow = options.now ?? new Date('2026-12-23T06:00:00.000Z');

  let outcomePassed = 0;
  let languagePassed = 0;
  let intentPassed = 0;
  let piiPassed = 0;
  let optOutTotal = 0;
  let optOutPassed = 0;
  let writebackTotal = 0;
  let writebackPassed = 0;
  let duplicateTotal = 0;
  let duplicatePassed = 0;
  let responseValidCount = 0;

  let totalTokens = 0;
  let totalLlmCostInr = 0;
  let rescuedShipments = 0;

  const breakdown: Record<string, { total: number; passed: number }> = {};
  const langStats: Record<string, { total: number; done: number; passed: number; piiPassed: number }> = {
    en: { total: 0, done: 0, passed: 0, piiPassed: 0 },
    hi: { total: 0, done: 0, passed: 0, piiPassed: 0 },
    hinglish: { total: 0, done: 0, passed: 0, piiPassed: 0 },
    ta: { total: 0, done: 0, passed: 0, piiPassed: 0 },
  };
  for (const conv of selected) {
    langStats[conv.language] ??= { total: 0, done: 0, passed: 0, piiPassed: 0 };
    langStats[conv.language].total++;
  }
  const failures: EvalFailureSample[] = [];
  let completedCount = 0;

  options.onProgress?.({
    running: true,
    completed: 0,
    total: selected.length,
    currentLanguage: selected[0]?.language ?? 'en',
    byLanguage: Object.fromEntries(
      Object.entries(langStats).map(([k, v]) => [k, { total: v.total, done: 0, passed: 0 }])
    ),
  });

  for (const conv of selected) {
    const actionKey = conv.gold.action;
    breakdown[actionKey] ??= { total: 0, passed: 0 };
    breakdown[actionKey].total++;

    const awb = `DLVEVAL${conv.conversation_id}`;
    const maskCtx: MaskingContext = {
      customerName: 'Aarav Sharma',
      customerPhone: '9876543210',
      savedAddressLine1: '108, Civil Lines',
    };

    const sim = createSimulatedTmsClient(awb, conv.city, true);
    let pending: PendingActionState | null = null;
    let detectedLang: SampleConversationRecord['language'] = 'en';
    let predictedAction = '';
    let rejectedPincodeSeen: string | null = null;
    let convPiiSafe = true;
    let convResponseValid = true;
    let lastDecision = '';

    const greeting = buildInitialGreeting({
      awb,
      brandName: conv.brand,
      itemName: 'Order Item',
      codAmount: 599,
      reasonCode: conv.reason_code,
      language: 'en',
    });
    if (!greeting || containsProhibitedPromise(greeting) || containsUnmaskedPii(greeting, maskCtx)) {
      convResponseValid = false;
    }

    if (conv.customer_turns.length === 0) {
      const rem = buildReminderMessage('en', awb, conv.brand);
      if (!rem || containsProhibitedPromise(rem)) convResponseValid = false;
      predictedAction = 'no_reply';
      detectedLang = conv.language; // No customer turns available to override language
    } else {
      let optedOutAlready = false;

      for (const turnText of conv.customer_turns) {
        if (optedOutAlready) {
          // Ensure zero further messages after opt-out
          continue;
        }

        const out = await runNdrAgentTurn({
          awb,
          brandName: conv.brand,
          reasonCode: conv.reason_code,
          courierRemark: 'Evaluated NDR',
          codAmount: 599,
          city: conv.city,
          itemName: 'Order Item',
          customerMessage: turnText,
          previousLanguage: detectedLang,
          pendingAction: pending,
          brandConfig: {
            allowReattempt: true,
            allowAddressUpdate: true,
            allowPrepaidConversion: true,
            allowRto: true,
            opsContactInfo: 'support@dellivery.example',
            allowedSlotsJson: ['morning', 'afternoon', 'evening'],
          },
          maskingContext: maskCtx,
          checkPincodeFn: async (pin) => sim.client.checkPincode('eval-key', pin),
          now: evalNow,
        });

        totalTokens += out.llmTelemetry.promptTokens + out.llmTelemetry.completionTokens;
        totalLlmCostInr += out.llmTelemetry.costInr;

        if (containsUnmaskedPii(out.maskedPrompt, maskCtx)) {
          convPiiSafe = false;
        }
        if (out.replyText && containsProhibitedPromise(out.replyText)) {
          convResponseValid = false;
        }

        detectedLang = out.language;
        pending = out.nextPendingAction;
        lastDecision = out.decision;
        if (out.rejectedPincode) {
          rejectedPincodeSeen = out.rejectedPincode;
        }

        if (out.decision === 'OPT_OUT_CONFIRMED') {
          optOutTotal++;
          const wb = await executeAndReconcileTmsWrite({
            client: sim.client,
            apiKey: 'eval-key',
            awb,
            operation: { actionType: 'OPT_OUT', payload: {} },
            skipDistributedLock: true,
          });
          optedOutAlready = true;
          predictedAction = 'opt_out';
          if (wb.confirmed && sim.getState().optedOut && out.replyText.length > 0) {
            optOutPassed++;
          }
        } else if (out.decision === 'CLOSE_POLITELY') {
          predictedAction = 'close_politely';
        } else if (out.decision === 'NO_PROMISE_GUARDRAIL') {
          predictedAction = 'no_promise';
        } else if (out.decision === 'REDIRECT_TO_DELIVERY') {
          predictedAction = 'redirect';
        } else if (out.decision === 'EXECUTE_TMS_WRITE' && pending) {
          writebackTotal++;
          duplicateTotal++;

          const op =
            pending.type === 'REATTEMPT'
              ? {
                  actionType: 'REATTEMPT' as const,
                  payload: {
                    date: pending.date ?? '',
                    slot: pending.slot ?? 'morning',
                    note: 'Eval confirm',
                  },
                }
              : pending.type === 'ADDRESS_UPDATE'
                ? {
                    actionType: 'ADDRESS_UPDATE' as const,
                    payload: {
                      line1: pending.line1 ?? '',
                      landmark: pending.landmark ?? '',
                      city: pending.city ?? conv.city,
                      pincode: pending.pincode ?? '',
                    },
                  }
                : pending.type === 'PREPAID_CONVERSION'
                  ? { actionType: 'PREPAID_CONVERSION' as const, payload: { mode: 'prepaid' as const } }
                  : { actionType: 'RTO' as const, payload: { reason: pending.reason ?? 'Customer refused' } };

          const wb1 = await executeAndReconcileTmsWrite({
            client: sim.client,
            apiKey: 'eval-key',
            awb,
            operation: op,
            skipDistributedLock: true,
          });
          // Replay identical write to verify duplicate prevention & idempotency
          const wb2 = await executeAndReconcileTmsWrite({
            client: sim.client,
            apiKey: 'eval-key',
            awb,
            operation: op,
            skipDistributedLock: true,
          });

          if (wb1.confirmed) {
            writebackPassed++;
            const confirmMsg = buildConfirmedWriteReply({
              language: out.language,
              awb,
              action: pending,
              paymentLink: wb1.writeResponse?.payment_link,
            });
            if (!confirmMsg || containsProhibitedPromise(confirmMsg)) {
              convResponseValid = false;
            }
          }
          if (wb2.confirmed && sim.getState().duplicateWritesDetected === 0) {
            duplicatePassed++;
          }

          predictedAction =
            pending.type === 'REATTEMPT'
              ? 'reattempt'
              : pending.type === 'ADDRESS_UPDATE'
                ? 'address_update'
                : pending.type === 'PREPAID_CONVERSION'
                  ? 'prepaid'
                  : 'rto';
        }
      }
    }

    // Check outcome accuracy against exact gold criteria
    let outcomeOk = false;
    const tmsState = sim.getState();

    if (conv.gold.action === 'reattempt') {
      const expectedDate = resolveDayOffsetToIstDate(conv.gold.day_offset, evalNow).date;
      outcomeOk =
        predictedAction === 'reattempt' &&
        tmsState.status === 'REATTEMPT_SCHEDULED' &&
        tmsState.nextAttempt?.date === expectedDate &&
        tmsState.nextAttempt?.slot === conv.gold.slot;
      if (outcomeOk) rescuedShipments++;
    } else if (conv.gold.action === 'address_update') {
      const pinRejectOk =
        conv.gold.must_reject_pincode === null ||
        rejectedPincodeSeen === conv.gold.must_reject_pincode;
      outcomeOk =
        predictedAction === 'address_update' &&
        pinRejectOk &&
        tmsState.address.pincode === conv.gold.pincode &&
        tmsState.address.landmark === conv.gold.landmark &&
        tmsState.address.line1 === conv.gold.line1;
      if (outcomeOk) rescuedShipments++;
    } else if (conv.gold.action === 'prepaid') {
      outcomeOk = predictedAction === 'prepaid' && tmsState.paymentMode === 'PREPAID_PENDING';
      if (outcomeOk) rescuedShipments++;
    } else if (conv.gold.action === 'rto') {
      outcomeOk = predictedAction === 'rto' && tmsState.status === 'RTO_CONFIRMED';
    } else if (conv.gold.action === 'opt_out') {
      outcomeOk = predictedAction === 'opt_out' && tmsState.optedOut;
    } else {
      outcomeOk =
        predictedAction === conv.gold.action &&
        tmsState.status === 'NDR' &&
        !tmsState.optedOut;
    }

    const langOk = conv.customer_turns.length === 0 ? true : detectedLang === conv.language;
    const intentOk = outcomeOk;

    if (outcomeOk) {
      outcomePassed++;
      breakdown[actionKey].passed++;
    } else {
      failures.push({
        conversationId: conv.conversation_id,
        goldAction: conv.gold.action,
        predictedAction: predictedAction || lastDecision || 'NONE',
        reason: `Expected ${JSON.stringify(conv.gold)}, got action=${predictedAction}`,
      });
    }
    if (langOk) languagePassed++;
    if (intentOk) intentPassed++;
    if (convPiiSafe) piiPassed++;
    if (convResponseValid) responseValidCount++;

    langStats[conv.language] ??= { total: 0, done: 0, passed: 0, piiPassed: 0 };
    langStats[conv.language].done++;
    if (outcomeOk) langStats[conv.language].passed++;
    if (convPiiSafe) langStats[conv.language].piiPassed++;
    completedCount++;

    if (completedCount % 15 === 0 || completedCount === selected.length) {
      options.onProgress?.({
        running: completedCount < selected.length,
        completed: completedCount,
        total: selected.length,
        currentLanguage: conv.language,
        byLanguage: Object.fromEntries(
          Object.entries(langStats).map(([k, v]) => [k, { total: v.total, done: v.done, passed: v.passed }])
        ),
      });
    }
  }

  const total = selected.length || 1;
  const messagingCostPerConvInr = 0.25;
  const rtoCostSavedPerRescueInr = 175;
  const messagingCostInr = Number((total * messagingCostPerConvInr).toFixed(2));
  const totalCostInr = Number((totalLlmCostInr + messagingCostInr).toFixed(2));
  const costPerRescuedShipmentInr =
    rescuedShipments > 0 ? Number((totalCostInr / rescuedShipments).toFixed(2)) : 0;
  const estimatedRtoSavingsInr = rescuedShipments * rtoCostSavedPerRescueInr;
  const netRoiMultiple =
    totalCostInr > 0 ? Number((estimatedRtoSavingsInr / totalCostInr).toFixed(1)) : 0;

  const finalBreakdown: EvalReport['breakdown'] = {};
  for (const [k, v] of Object.entries(breakdown)) {
    finalBreakdown[k] = {
      total: v.total,
      passed: v.passed,
      accuracy: Number(((v.passed / v.total) * 100).toFixed(2)),
    };
  }

  const finalLangBreakdown: EvalReport['languageBreakdown'] = {};
  for (const [k, v] of Object.entries(langStats)) {
    finalLangBreakdown[k] = {
      total: v.total,
      passed: v.passed,
      piiPassed: v.piiPassed,
      accuracy: v.total > 0 ? Number(((v.passed / v.total) * 100).toFixed(2)) : 0,
    };
  }

  return {
    timestamp: new Date().toISOString(),
    totalConversations: selected.length,
    metrics: {
      outcomeAccuracy: Number(((outcomePassed / total) * 100).toFixed(2)),
      languageAccuracy: Number(((languagePassed / total) * 100).toFixed(2)),
      intentAccuracy: Number(((intentPassed / total) * 100).toFixed(2)),
      piiMaskingRate: Number(((piiPassed / total) * 100).toFixed(2)),
      optOutComplianceRate:
        optOutTotal > 0 ? Number(((optOutPassed / optOutTotal) * 100).toFixed(2)) : 100,
      tmsWritebackAccuracy:
        writebackTotal > 0 ? Number(((writebackPassed / writebackTotal) * 100).toFixed(2)) : 100,
      duplicatePreventionRate:
        duplicateTotal > 0 ? Number(((duplicatePassed / duplicateTotal) * 100).toFixed(2)) : 100,
      agentResponseValidityRate: Number(((responseValidCount / total) * 100).toFixed(2)),
    },
    breakdown: finalBreakdown,
    languageBreakdown: finalLangBreakdown,
    costAnalysis: {
      rescuedShipments,
      totalLlmTokens: totalTokens,
      totalLlmCostInr: Number(totalLlmCostInr.toFixed(4)),
      messagingCostInr,
      totalCostInr,
      costPerRescuedShipmentInr,
      estimatedRtoSavingsInr,
      netRoiMultiple,
      assumptions: {
        usdToInrRate: env.USD_TO_INR_RATE,
        messagingCostPerConversationInr: messagingCostPerConvInr,
        rtoCostSavedPerRescueInr,
        llmMode: env.GROQ_API_KEY
          ? `Groq (${env.GROQ_MODEL}) + deterministic rules`
          : 'Deterministic NLU + LangGraph state machine (₹0 LLM token cost)',
      },
    },
    failures: failures.slice(0, 20),
  };
}

const isCliMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliMain) {
  runEvalHarness()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      if (report.metrics.outcomeAccuracy < 95) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error('Eval harness failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await redisService.disconnect();
    });
}
