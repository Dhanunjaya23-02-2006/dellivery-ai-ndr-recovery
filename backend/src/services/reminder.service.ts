import type { LanguageCode } from '@prisma/client';
import { buildReminderMessage } from '../ai/graph.js';
import { prisma } from '../integrations/db/prisma.js';
import { emitRealtimeEvent } from '../realtime/socket.js';
import type { ConversationLanguage } from '../types/dataset.js';
import { sha256 } from '../utils/crypto.js';
import { optOutService } from './optOut.service.js';

function toConvLang(lang: LanguageCode | null): ConversationLanguage {
  if (lang === 'HI') return 'hi';
  if (lang === 'HINGLISH') return 'hinglish';
  if (lang === 'TA') return 'ta';
  return 'en';
}

export class ReminderService {
  async scheduleSingleReminder(params: {
    conversationId: string;
    shipmentId: string;
    delayMinutes?: number;
  }): Promise<void> {
    const delayMs = (params.delayMinutes ?? 30) * 60 * 1000;
    await prisma.reminder.upsert({
      where: {
        conversationId_attemptNumber: {
          conversationId: params.conversationId,
          attemptNumber: 1,
        },
      },
      update: {},
      create: {
        conversationId: params.conversationId,
        shipmentId: params.shipmentId,
        attemptNumber: 1,
        scheduledFor: new Date(Date.now() + delayMs),
        status: 'PENDING',
      },
    });
  }

  async cancelPendingReminders(conversationId: string): Promise<void> {
    await prisma.reminder.updateMany({
      where: { conversationId, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
  }

  async sendSingleReminderOrEscalate(conversationId: string): Promise<{
    sent: boolean;
    handedOffToOps: boolean;
    reason: string;
    messageText?: string;
  }> {
    const conv = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        shipment: true,
        brand: true,
        ndr: true,
        reminders: true,
      },
    });

    if (!conv) {
      throw new Error(`Conversation ${conversationId} not found`);
    }

    if (await optOutService.isOptedOut(conv.shipmentId, conv.shipment.customerPhoneHash)) {
      await prisma.reminder.updateMany({
        where: { conversationId, status: 'PENDING' },
        data: { status: 'SKIPPED_OPT_OUT' },
      });
      return { sent: false, handedOffToOps: false, reason: 'CUSTOMER_OPTED_OUT' };
    }

    const alreadySent = conv.reminders.some((r) => r.status === 'SENT');
    if (alreadySent) {
      // Strictly max 1 reminder; escalate unanswered conversation to ops desk
      await prisma.$transaction([
        prisma.conversation.update({
          where: { id: conversationId },
          data: { status: 'HUMAN_HANDOFF', humanTakeoverActive: true },
        }),
        prisma.nDR.update({
          where: { id: conv.ndrId },
          data: { resolutionStatus: 'ESCALATED' },
        }),
        prisma.humanTakeover.create({
          data: {
            conversationId,
            shipmentId: conv.shipmentId,
            reason: 'NO_RESPONSE after single reminder',
            status: 'PENDING',
          },
        }),
        prisma.recoveryOutcome.upsert({
          where: { ndrId: conv.ndrId },
          update: { outcome: 'NO_RESPONSE' },
          create: {
            ndrId: conv.ndrId,
            conversationId,
            shipmentId: conv.shipmentId,
            outcome: 'NO_RESPONSE',
            detailsJson: { reminderSent: true, escalatedToOps: true },
            resolvedBy: 'AI',
            estimatedSavingsInr: 0,
          },
        }),
      ]);

      return {
        sent: false,
        handedOffToOps: true,
        reason: 'MAX_REMINDER_REACHED_HANDED_TO_OPS',
      };
    }

    const text = buildReminderMessage(
      toConvLang(conv.detectedLanguage),
      conv.shipment.awb,
      conv.brand.name
    );

    const msg = await prisma.message.create({
      data: {
        conversationId,
        senderType: 'AI',
        rawText: text,
        maskedText: text,
        language: conv.detectedLanguage ?? 'EN',
        intent: 'SINGLE_REMINDER',
      },
    });

    await prisma.reminder.upsert({
      where: {
        conversationId_attemptNumber: { conversationId, attemptNumber: 1 },
      },
      update: { status: 'SENT', sentAt: new Date() },
      create: {
        conversationId,
        shipmentId: conv.shipmentId,
        attemptNumber: 1,
        scheduledFor: new Date(),
        sentAt: new Date(),
        status: 'SENT',
      },
    });

    await prisma.conversation.update({
      where: { id: conversationId },
      data: { status: 'AWAITING_CUSTOMER' },
    });

    const hash = sha256(`REMINDER_SENT:${conv.shipment.awb}:${msg.id}`);
    await prisma.shipmentTimeline.create({
      data: {
        shipmentId: conv.shipmentId,
        source: 'AI_AGENT',
        eventType: 'REMINDER_SENT',
        detail: 'Single allowed follow-up reminder sent',
        occurredAt: new Date(),
        externalEventHash: hash,
      },
    });

    emitRealtimeEvent('conversation:message', { conversationId, message: msg }, conversationId);

    return {
      sent: true,
      handedOffToOps: false,
      reason: 'REMINDER_SENT',
      messageText: text,
    };
  }
}

export const reminderService = new ReminderService();
