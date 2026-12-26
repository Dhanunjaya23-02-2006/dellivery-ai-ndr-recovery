import {
  type ConversationChannel,
  type LanguageCode,
  Prisma,
  type RecoveryOutcomeType,
} from '@prisma/client';
import {
  buildConfirmedWriteReply,
  buildInitialGreeting,
  buildWriteFailureReply,
  runNdrAgentTurn,
} from '../ai/graph.js';
import { maskPiiText, type MaskingContext } from '../ai/piiMasker.js';
import type { PendingActionState } from '../ai/rules.js';
import { prisma } from '../integrations/db/prisma.js';
import { redisService } from '../integrations/redis/client.js';
import { tmsClient } from '../integrations/tms/client.js';
import type { WriteOperationRequest } from '../integrations/tms/reconciler.js';
import { emitRealtimeEvent } from '../realtime/socket.js';
import type { ConversationLanguage, ReasonCode } from '../types/dataset.js';
import { sha256 } from '../utils/crypto.js';
import { optOutService } from './optOut.service.js';
import { reminderService } from './reminder.service.js';
import { writebackService } from './writeback.service.js';

function toDbLanguage(lang: ConversationLanguage): LanguageCode {
  if (lang === 'hi') return 'HI';
  if (lang === 'hinglish') return 'HINGLISH';
  if (lang === 'ta') return 'TA';
  return 'EN';
}

function toConvLanguage(lang: LanguageCode | string | null | undefined): ConversationLanguage {
  if (lang === 'HI' || lang === 'hi') return 'hi';
  if (lang === 'HINGLISH' || lang === 'hinglish') return 'hinglish';
  if (lang === 'TA' || lang === 'ta') return 'ta';
  return 'en';
}

function mapActionToOutcome(actionType: PendingActionState['type']): RecoveryOutcomeType {
  switch (actionType) {
    case 'REATTEMPT':
      return 'REATTEMPT_SCHEDULED';
    case 'ADDRESS_UPDATE':
      return 'ADDRESS_UPDATED';
    case 'PREPAID_CONVERSION':
      return 'PREPAID_CONVERSION';
    case 'RTO':
      return 'RTO_CONFIRMED';
  }
}

function toWriteOperation(pending: PendingActionState, awb: string, defaultCity: string): WriteOperationRequest {
  if (pending.type === 'REATTEMPT') {
    return {
      actionType: 'REATTEMPT',
      payload: {
        date: pending.date ?? '',
        slot: pending.slot ?? 'morning',
        note: `Customer confirmed reschedule via AI recovery (${awb})`,
      },
    };
  }
  if (pending.type === 'ADDRESS_UPDATE') {
    return {
      actionType: 'ADDRESS_UPDATE',
      payload: {
        line1: pending.line1 ?? '',
        landmark: pending.landmark ?? '',
        city: pending.city ?? defaultCity,
        pincode: pending.pincode ?? '',
      },
    };
  }
  if (pending.type === 'PREPAID_CONVERSION') {
    return { actionType: 'PREPAID_CONVERSION', payload: { mode: 'prepaid' } };
  }
  return {
    actionType: 'RTO',
    payload: { reason: pending.reason ?? 'Customer confirmed return / cancellation' },
  };
}

export class ConversationService {
  async startConversationForAwb(params: {
    awb: string;
    channel?: ConversationChannel;
    tmsApiKey?: string;
    maskingContext?: MaskingContext;
    itemName?: string;
  }) {
    const shipment = await prisma.shipment.findUnique({
      where: { awb: params.awb },
      include: {
        brand: { include: { config: true } },
        ndrs: { orderBy: { attemptedAt: 'desc' }, take: 1 },
      },
    });

    if (!shipment || shipment.ndrs.length === 0) {
      throw new Error(`Shipment or active NDR not found for AWB ${params.awb}`);
    }

    const ndr = shipment.ndrs[0];
    const isOptedOut = await optOutService.isOptedOut(shipment.id, shipment.customerPhoneHash);
    const initialLang = toConvLanguage(shipment.preferredLanguage ?? shipment.brand.config?.defaultLanguage);

    const conversation = await prisma.conversation.create({
      data: {
        ndrId: ndr.id,
        shipmentId: shipment.id,
        brandId: shipment.brandId,
        channel: params.channel ?? 'WEB_CHAT',
        status: isOptedOut ? 'CLOSED' : 'AWAITING_CUSTOMER',
        detectedLanguage: toDbLanguage(initialLang),
        tmsApiKeyHash: params.tmsApiKey ? sha256(params.tmsApiKey) : null,
      },
    });

    if (params.tmsApiKey) {
      await redisService.setJson(`eval:key:${conversation.id}`, params.tmsApiKey, 7200);
    }
    if (params.maskingContext) {
      await redisService.setJson(`conv:maskctx:${conversation.id}`, params.maskingContext, 7200);
    }

    if (isOptedOut) {
      return {
        conversation,
        messages: [] as Array<{ id: string; text: string }>,
        optedOutBlocked: true,
      };
    }

    const items = Array.isArray(shipment.itemsJson)
      ? (shipment.itemsJson as Array<{ name?: string }>)
      : [];
    const itemName = params.itemName ?? items[0]?.name ?? 'Order Item';

    const greetingText = buildInitialGreeting({
      awb: shipment.awb,
      brandName: shipment.brand.name,
      itemName,
      codAmount: shipment.codAmount,
      reasonCode: ndr.reasonCode as ReasonCode,
      language: initialLang,
    });

    const msg = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderType: 'AI',
        rawText: greetingText,
        maskedText: greetingText,
        language: toDbLanguage(initialLang),
        intent: 'INITIAL_GREETING',
      },
    });

    await prisma.nDR.update({
      where: { id: ndr.id },
      data: { resolutionStatus: 'AWAITING_CUSTOMER' },
    });

    await reminderService.scheduleSingleReminder({
      conversationId: conversation.id,
      shipmentId: shipment.id,
      delayMinutes: shipment.brand.config?.reminderDelayMinutes ?? 30,
    });

    const tlHash = sha256(`CHAT_STARTED:${conversation.id}`);
    await prisma.shipmentTimeline.upsert({
      where: { shipmentId_externalEventHash: { shipmentId: shipment.id, externalEventHash: tlHash } },
      update: {},
      create: {
        shipmentId: shipment.id,
        source: 'AI_AGENT',
        eventType: 'CONVERSATION_STARTED',
        detail: `AI initiated multilingual NDR recovery (${initialLang})`,
        occurredAt: new Date(),
        externalEventHash: tlHash,
      },
    });

    emitRealtimeEvent('conversation:started', { conversationId: conversation.id, awb: shipment.awb });

    return {
      conversation,
      messages: [{ id: msg.id, text: msg.rawText }],
      optedOutBlocked: false,
    };
  }

  async processCustomerMessage(params: {
    conversationId: string;
    text: string;
    senderType?: 'CUSTOMER' | 'HUMAN_AGENT';
    tmsApiKey?: string;
  }) {
    const conv = await prisma.conversation.findUnique({
      where: { id: params.conversationId },
      include: {
        shipment: true,
        ndr: true,
        brand: { include: { config: true } },
      },
    });

    if (!conv) {
      throw new Error(`Conversation ${params.conversationId} not found`);
    }

    const senderType = params.senderType ?? 'CUSTOMER';

    if (senderType === 'HUMAN_AGENT') {
      const msg = await prisma.message.create({
        data: {
          conversationId: conv.id,
          senderType: 'HUMAN_AGENT',
          rawText: params.text,
          maskedText: params.text,
          language: conv.detectedLanguage,
          intent: 'HUMAN_REPLY',
        },
      });
      emitRealtimeEvent('conversation:message', { conversationId: conv.id, message: msg }, conv.id);
      return { replies: [{ id: msg.id, text: msg.rawText }], conversation: conv };
    }

    // Cancel any pending reminder once customer engages
    await reminderService.cancelPendingReminders(conv.id);

    const maskingCtx =
      (await redisService.getJson<MaskingContext>(`conv:maskctx:${conv.id}`)) ?? {};
    const maskedCustomer = maskPiiText(params.text, maskingCtx);

    const customerMsg = await prisma.message.create({
      data: {
        conversationId: conv.id,
        senderType: 'CUSTOMER',
        rawText: params.text,
        maskedText: maskedCustomer.maskedText,
        language: conv.detectedLanguage,
      },
    });
    emitRealtimeEvent(
      'conversation:message',
      { conversationId: conv.id, message: customerMsg },
      conv.id
    );

    // If customer already opted out earlier, NEVER send anything further
    if (await optOutService.isOptedOut(conv.shipmentId, conv.shipment.customerPhoneHash)) {
      return { replies: [], conversation: conv, optedOutSilent: true };
    }

    // If human takeover is active, do not send automated AI replies
    if (conv.humanTakeoverActive) {
      return { replies: [], conversation: conv, humanTakeoverActive: true };
    }

    const tmsApiKey =
      params.tmsApiKey ||
      (await redisService.getJson<string>(`eval:key:${conv.id}`)) ||
      undefined;

    const brandCfg = conv.brand.config ?? {
      allowReattempt: true,
      allowAddressUpdate: true,
      allowPrepaidConversion: true,
      allowRto: true,
      opsContactInfo: 'support@dellivery.example | +91-124-400-0100',
      allowedSlotsJson: ['morning', 'afternoon', 'evening'],
    };

    const items = Array.isArray(conv.shipment.itemsJson)
      ? (conv.shipment.itemsJson as Array<{ name?: string }>)
      : [];

    const pendingAction = (conv.pendingActionJson as PendingActionState | null) ?? null;

    const turnResult = await runNdrAgentTurn({
      awb: conv.shipment.awb,
      brandName: conv.brand.name,
      reasonCode: conv.ndr.reasonCode as ReasonCode,
      courierRemark: conv.ndr.courierRemark,
      codAmount: conv.shipment.codAmount,
      city: conv.shipment.addressCity,
      itemName: items[0]?.name ?? 'Order Item',
      customerMessage: params.text,
      previousLanguage: toConvLanguage(conv.detectedLanguage),
      pendingAction,
      brandConfig: brandCfg,
      maskingContext: maskingCtx,
      tmsApiKey,
      checkPincodeFn: async (pin) => {
        if (!/^\d{6}$/.test(pin)) return { valid: false, serviceable: false };
        if (tmsApiKey) return tmsClient.checkPincode(tmsApiKey, pin);
        return { valid: true, serviceable: true };
      },
    });

    await prisma.message.update({
      where: { id: customerMsg.id },
      data: {
        language: toDbLanguage(turnResult.language),
        intent: turnResult.intent,
        extractedEntitiesJson: turnResult.entities as unknown as Prisma.InputJsonValue,
      },
    });

    await prisma.agentExecution.create({
      data: {
        conversationId: conv.id,
        messageId: customerMsg.id,
        provider: turnResult.llmTelemetry.provider.toUpperCase(),
        model: turnResult.llmTelemetry.model,
        promptMasked: turnResult.maskedPrompt,
        structuredOutputJson: {
          language: turnResult.language,
          intent: turnResult.intent,
          decision: turnResult.decision,
          entities: turnResult.entities,
        } as unknown as Prisma.InputJsonValue,
        detectedLanguage: toDbLanguage(turnResult.language),
        intent: turnResult.intent,
        confidence: turnResult.llmTelemetry.output?.confidence ?? 0.95,
        promptTokens: turnResult.llmTelemetry.promptTokens,
        completionTokens: turnResult.llmTelemetry.completionTokens,
        costUsd: turnResult.llmTelemetry.costUsd,
        costInr: turnResult.llmTelemetry.costInr,
        latencyMs: turnResult.llmTelemetry.latencyMs,
        piiMaskingApplied: turnResult.piiMaskingApplied,
        success: true,
      },
    });

    let finalReplyText = turnResult.replyText;
    let nextStatus = conv.status;
    let nextPending = turnResult.nextPendingAction;
    let resolvedAt: Date | null = null;

    if (turnResult.decision === 'OPT_OUT_CONFIRMED') {
      await optOutService.recordAndSyncOptOut({
        shipmentId: conv.shipmentId,
        ndrId: conv.ndrId,
        awb: conv.shipment.awb,
        phoneHash: conv.shipment.customerPhoneHash,
        reason: params.text,
        sourceMessageId: customerMsg.id,
        tmsApiKey,
      });

      await prisma.recoveryOutcome.upsert({
        where: { ndrId: conv.ndrId },
        update: { outcome: 'CUSTOMER_OPTED_OUT', confirmedAt: new Date() },
        create: {
          ndrId: conv.ndrId,
          conversationId: conv.id,
          shipmentId: conv.shipmentId,
          outcome: 'CUSTOMER_OPTED_OUT',
          detailsJson: { trigger: turnResult.intent },
          resolvedBy: 'AI',
          estimatedSavingsInr: 0,
        },
      });
      nextStatus = 'CLOSED';
      nextPending = null;
      resolvedAt = new Date();
    } else if (turnResult.decision === 'CLOSE_POLITELY') {
      await prisma.recoveryOutcome.upsert({
        where: { ndrId: conv.ndrId },
        update: { outcome: 'POLITELY_CLOSED', confirmedAt: new Date() },
        create: {
          ndrId: conv.ndrId,
          conversationId: conv.id,
          shipmentId: conv.shipmentId,
          outcome: 'POLITELY_CLOSED',
          detailsJson: { reason: 'Customer abusive / hostile' },
          resolvedBy: 'AI',
          estimatedSavingsInr: 0,
        },
      });
      await prisma.nDR.update({
        where: { id: conv.ndrId },
        data: { resolutionStatus: 'CLOSED' },
      });
      nextStatus = 'CLOSED';
      nextPending = null;
      resolvedAt = new Date();
    } else if (turnResult.decision === 'EXECUTE_TMS_WRITE' && pendingAction) {
      const writeOp = toWriteOperation(pendingAction, conv.shipment.awb, conv.shipment.addressCity);
      const wbResult = await writebackService.executeShipmentWriteback({
        shipmentId: conv.shipmentId,
        ndrId: conv.ndrId,
        awb: conv.shipment.awb,
        operation: writeOp,
        tmsApiKey,
      });

      if (wbResult.confirmed) {
        const outcomeType = mapActionToOutcome(pendingAction.type);
        const rescued = outcomeType !== 'RTO_CONFIRMED';
        const paymentLink =
          wbResult.writeResponse?.payment_link ?? wbResult.shipmentSnapshot?.payment_link ?? null;

        await prisma.recoveryOutcome.upsert({
          where: { ndrId: conv.ndrId },
          update: {
            outcome: outcomeType,
            detailsJson: {
              ...pendingAction,
              paymentLink,
              reconciledFromRead: wbResult.reconciledFromRead,
              operationId: wbResult.operationId,
            } as Prisma.InputJsonValue,
            estimatedSavingsInr: rescued ? 175 : 0,
            confirmedAt: new Date(),
          },
          create: {
            ndrId: conv.ndrId,
            conversationId: conv.id,
            shipmentId: conv.shipmentId,
            outcome: outcomeType,
            detailsJson: {
              ...pendingAction,
              paymentLink,
              reconciledFromRead: wbResult.reconciledFromRead,
              operationId: wbResult.operationId,
            } as Prisma.InputJsonValue,
            resolvedBy: 'AI',
            estimatedSavingsInr: rescued ? 175 : 0,
          },
        });

        finalReplyText = buildConfirmedWriteReply({
          language: turnResult.language,
          awb: conv.shipment.awb,
          action: pendingAction,
          paymentLink,
        });
        nextStatus = 'RESOLVED';
        nextPending = null;
        resolvedAt = new Date();
      } else {
        // Never report successful TMS update unless confirmed!
        if (wbResult.httpStatus === 422) {
          finalReplyText = `We could not apply that request (${wbResult.errorMessage ?? 'validation error'}). Please provide an updated date, slot, or pincode.`;
          nextStatus = 'ACTIVE';
          nextPending = null;
        } else {
          await prisma.humanTakeover.create({
            data: {
              conversationId: conv.id,
              shipmentId: conv.shipmentId,
              reason: `TMS writeback failed reconciliation: ${wbResult.errorCode ?? 'UNKNOWN'}`,
              status: 'PENDING',
            },
          });
          await prisma.nDR.update({
            where: { id: conv.ndrId },
            data: { resolutionStatus: 'ESCALATED' },
          });
          finalReplyText = buildWriteFailureReply(turnResult.language, brandCfg.opsContactInfo);
          nextStatus = 'HUMAN_HANDOFF';
        }
      }
    } else if (turnResult.decision === 'ASK_CONFIRMATION') {
      nextStatus = 'AWAITING_CONFIRMATION';
    } else if (turnResult.decision === 'REDIRECT_TO_DELIVERY') {
      nextStatus = 'AWAITING_CUSTOMER';
    } else {
      nextStatus = 'ACTIVE';
    }

    const aiMsg = await prisma.message.create({
      data: {
        conversationId: conv.id,
        senderType: 'AI',
        rawText: finalReplyText,
        maskedText: finalReplyText,
        language: toDbLanguage(turnResult.language),
        intent: turnResult.decision,
      },
    });

    const updatedConv = await prisma.conversation.update({
      where: { id: conv.id },
      data: {
        detectedLanguage: toDbLanguage(turnResult.language),
        status: nextStatus,
        pendingActionJson: nextPending
          ? (nextPending as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
        humanTakeoverActive: nextStatus === 'HUMAN_HANDOFF',
        resolvedAt: resolvedAt ?? undefined,
      },
    });

    emitRealtimeEvent('conversation:message', { conversationId: conv.id, message: aiMsg }, conv.id);
    emitRealtimeEvent('conversation:updated', { conversation: updatedConv }, conv.id);

    return {
      replies: [{ id: aiMsg.id, text: aiMsg.rawText }],
      conversation: updatedConv,
      turnResult,
    };
  }
}

export const conversationService = new ConversationService();
