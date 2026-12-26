import type { RecoveryOutcomeType } from '@prisma/client';
import { prisma } from '../integrations/db/prisma.js';
import { emitRealtimeEvent } from '../realtime/socket.js';
import { sha256 } from '../utils/crypto.js';

export class TakeoverService {
  async initiateTakeover(params: {
    conversationId: string;
    operatorName: string;
    reason: string;
  }) {
    const conv = await prisma.conversation.findUnique({
      where: { id: params.conversationId },
      include: { shipment: true },
    });
    if (!conv) throw new Error('Conversation not found');

    const takeover = await prisma.humanTakeover.create({
      data: {
        conversationId: conv.id,
        shipmentId: conv.shipmentId,
        assignedOperator: params.operatorName,
        reason: params.reason,
        status: 'ACTIVE',
      },
    });

    await prisma.conversation.update({
      where: { id: conv.id },
      data: { status: 'HUMAN_HANDOFF', humanTakeoverActive: true },
    });

    await prisma.nDR.update({
      where: { id: conv.ndrId },
      data: { resolutionStatus: 'ESCALATED' },
    });

    const systemMsg = await prisma.message.create({
      data: {
        conversationId: conv.id,
        senderType: 'SYSTEM',
        rawText: `Ops operator ${params.operatorName} took over this conversation (${params.reason}).`,
        maskedText: `Ops operator ${params.operatorName} took over this conversation (${params.reason}).`,
        intent: 'HUMAN_TAKEOVER',
      },
    });

    const hash = sha256(`HUMAN_TAKEOVER:${conv.id}:${takeover.id}`);
    await prisma.shipmentTimeline.create({
      data: {
        shipmentId: conv.shipmentId,
        source: 'OPS_DESK',
        eventType: 'HUMAN_TAKEOVER',
        detail: `Operator ${params.operatorName}: ${params.reason}`,
        occurredAt: new Date(),
        externalEventHash: hash,
      },
    });

    emitRealtimeEvent('takeover:updated', { takeover, message: systemMsg }, conv.id);
    return takeover;
  }

  async resolveTakeover(params: {
    conversationId: string;
    notes: string;
    outcome?: RecoveryOutcomeType;
  }) {
    const conv = await prisma.conversation.findUnique({
      where: { id: params.conversationId },
      include: { shipment: true },
    });
    if (!conv) throw new Error('Conversation not found');

    await prisma.humanTakeover.updateMany({
      where: { conversationId: conv.id, status: { in: ['PENDING', 'ACTIVE'] } },
      data: { status: 'RESOLVED', notes: params.notes, resolvedAt: new Date() },
    });

    const finalOutcome = params.outcome ?? 'HUMAN_HANDOFF';
    const rescued = ['REATTEMPT_SCHEDULED', 'ADDRESS_UPDATED', 'PREPAID_CONVERSION'].includes(
      finalOutcome
    );

    await prisma.recoveryOutcome.upsert({
      where: { ndrId: conv.ndrId },
      update: {
        outcome: finalOutcome,
        resolvedBy: 'HUMAN',
        detailsJson: { notes: params.notes },
        estimatedSavingsInr: rescued ? 175 : 0,
        confirmedAt: new Date(),
      },
      create: {
        ndrId: conv.ndrId,
        conversationId: conv.id,
        shipmentId: conv.shipmentId,
        outcome: finalOutcome,
        resolvedBy: 'HUMAN',
        detailsJson: { notes: params.notes },
        estimatedSavingsInr: rescued ? 175 : 0,
      },
    });

    await prisma.conversation.update({
      where: { id: conv.id },
      data: { status: 'RESOLVED', humanTakeoverActive: false, resolvedAt: new Date() },
    });

    await prisma.nDR.update({
      where: { id: conv.ndrId },
      data: { resolutionStatus: 'RESOLVED' },
    });

    const hash = sha256(`TAKEOVER_RESOLVED:${conv.id}:${Date.now()}`);
    await prisma.shipmentTimeline.create({
      data: {
        shipmentId: conv.shipmentId,
        source: 'OPS_DESK',
        eventType: 'TAKEOVER_RESOLVED',
        detail: `${finalOutcome}: ${params.notes}`,
        occurredAt: new Date(),
        externalEventHash: hash,
      },
    });

    emitRealtimeEvent('takeover:resolved', { conversationId: conv.id, finalOutcome }, conv.id);
    return { conversationId: conv.id, outcome: finalOutcome };
  }
}

export const takeoverService = new TakeoverService();
