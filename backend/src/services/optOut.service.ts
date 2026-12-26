import { prisma } from '../integrations/db/prisma.js';
import { sha256 } from '../utils/crypto.js';
import { writebackService } from './writeback.service.js';

export class OptOutService {
  async isOptedOut(shipmentId: string, phoneHash?: string): Promise<boolean> {
    const shipment = await prisma.shipment.findUnique({
      where: { id: shipmentId },
      select: { optedOut: true, customerPhoneHash: true },
    });
    if (!shipment) return false;
    if (shipment.optedOut) return true;

    const hashToCheck = phoneHash ?? shipment.customerPhoneHash;
    const existing = await prisma.optOut.findFirst({
      where: {
        OR: [{ shipmentId }, { phoneHash: hashToCheck }],
      },
    });
    return existing !== null;
  }

  async recordAndSyncOptOut(params: {
    shipmentId: string;
    ndrId: string;
    awb: string;
    phoneHash: string;
    reason: string;
    sourceMessageId?: string;
    tmsApiKey?: string;
  }): Promise<{ tmsConfirmed: boolean }> {
    const wb = await writebackService.executeShipmentWriteback({
      shipmentId: params.shipmentId,
      ndrId: params.ndrId,
      awb: params.awb,
      operation: { actionType: 'OPT_OUT', payload: {} },
      tmsApiKey: params.tmsApiKey,
    });

    await prisma.optOut.upsert({
      where: { phoneHash: params.phoneHash },
      update: {
        reason: params.reason,
        tmsSynced: wb.confirmed,
        sourceMessageId: params.sourceMessageId,
      },
      create: {
        shipmentId: params.shipmentId,
        phoneHash: params.phoneHash,
        awb: params.awb,
        reason: params.reason,
        sourceMessageId: params.sourceMessageId,
        tmsSynced: wb.confirmed,
      },
    });

    await prisma.reminder.updateMany({
      where: { shipmentId: params.shipmentId, status: 'PENDING' },
      data: { status: 'SKIPPED_OPT_OUT' },
    });

    const hash = sha256(`OPT_OUT_ENFORCED:${params.awb}:${Date.now()}`);
    await prisma.shipmentTimeline.upsert({
      where: {
        shipmentId_externalEventHash: {
          shipmentId: params.shipmentId,
          externalEventHash: hash,
        },
      },
      update: {},
      create: {
        shipmentId: params.shipmentId,
        source: 'AI_AGENT',
        eventType: 'OPT_OUT_ENFORCED',
        detail: 'Customer opted out; all automated outreach and reminders cancelled',
        occurredAt: new Date(),
        externalEventHash: hash,
      },
    });

    return { tmsConfirmed: wb.confirmed };
  }
}

export const optOutService = new OptOutService();
