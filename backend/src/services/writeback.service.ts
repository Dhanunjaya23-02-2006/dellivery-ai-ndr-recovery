import type { Prisma, WritebackActionType } from '@prisma/client';
import { prisma } from '../integrations/db/prisma.js';
import {
  executeAndReconcileTmsWrite,
  type ReconciledWriteResult,
  type WriteOperationRequest,
} from '../integrations/tms/reconciler.js';
import { tmsClient, type TmsClient } from '../integrations/tms/client.js';
import { buildIdempotencyKey, maskAddressLine1, sha256 } from '../utils/crypto.js';
import { logger } from '../utils/logger.js';

function mapActionToTimelineFallback(
  operation: WriteOperationRequest
): { eventType: string; detail: string } {
  switch (operation.actionType) {
    case 'REATTEMPT':
      return {
        eventType: 'REATTEMPT_SCHEDULED',
        detail: `${operation.payload.date} ${operation.payload.slot}: ${operation.payload.note}`,
      };
    case 'ADDRESS_UPDATE':
      return {
        eventType: 'ADDRESS_UPDATED',
        detail: `${operation.payload.landmark}, ${operation.payload.city} ${operation.payload.pincode}`,
      };
    case 'PREPAID_CONVERSION':
      return { eventType: 'PAYMENT_LINK_SENT', detail: 'Switched from COD to prepaid pending' };
    case 'RTO':
      return { eventType: 'RTO_CONFIRMED', detail: operation.payload.reason };
    case 'OPT_OUT':
      return { eventType: 'CUSTOMER_OPTED_OUT', detail: 'Customer opted out via STOP' };
  }
}

export class WritebackService {
  async executeShipmentWriteback(params: {
    shipmentId: string;
    ndrId: string;
    awb: string;
    operation: WriteOperationRequest;
    tmsApiKey?: string;
    client?: TmsClient;
  }): Promise<ReconciledWriteResult & { writebackId: string }> {
    const { shipmentId, ndrId, awb, operation, tmsApiKey } = params;
    const idempotencyKey = buildIdempotencyKey(awb, operation.actionType, operation.payload);
    const operationId = `op_${idempotencyKey}`;

    // Check if an identical operation is already CONFIRMED in DB (prevents duplicate reschedules)
    const existingConfirmed = await prisma.tMSWriteback.findUnique({
      where: { idempotencyKey },
    });

    if (existingConfirmed && existingConfirmed.status === 'CONFIRMED') {
      logger.info('Skipping duplicate TMS writeback (already CONFIRMED in DB)', {
        awb,
        operationId,
      });
      const existingShipment = await prisma.shipment.findUnique({ where: { id: shipmentId } });
      return {
        confirmed: true,
        reconciledFromRead: true,
        operationId,
        idempotencyKey,
        actionType: operation.actionType as WritebackActionType,
        writeResponse: (existingConfirmed.responsePayloadJson as never) ?? null,
        shipmentSnapshot: existingShipment
          ? {
              awb: existingShipment.awb,
              brand: '',
              status: existingShipment.status,
              payment_mode: existingShipment.paymentMode,
              cod_amount: existingShipment.codAmount,
              address: {
                line1: existingShipment.addressLine1Masked,
                landmark: existingShipment.addressLandmark ?? undefined,
                city: existingShipment.addressCity,
                pincode: existingShipment.addressPincode,
              },
              next_attempt:
                existingShipment.nextAttemptDate && existingShipment.nextAttemptSlot
                  ? {
                      date: existingShipment.nextAttemptDate,
                      slot: existingShipment.nextAttemptSlot as 'morning' | 'afternoon' | 'evening',
                    }
                  : null,
              opted_out: existingShipment.optedOut,
              payment_link: existingShipment.paymentLink,
              timeline: [],
            }
          : null,
        httpStatus: 200,
        writebackId: existingConfirmed.id,
      };
    }

    const sanitizedReqPayload =
      operation.actionType === 'ADDRESS_UPDATE'
        ? {
            ...operation.payload,
            line1: maskAddressLine1(operation.payload.line1),
          }
        : operation.payload;

    const record = await prisma.tMSWriteback.upsert({
      where: { idempotencyKey },
      update: {
        attemptCount: { increment: 1 },
        status: 'PENDING',
      },
      create: {
        operationId,
        idempotencyKey,
        shipmentId,
        ndrId,
        actionType: operation.actionType,
        requestPayloadJson: sanitizedReqPayload as Prisma.InputJsonValue,
        status: 'PENDING',
        attemptCount: 1,
      },
    });

    // If no TMS API key is configured (pure local demo mode), persist local reconciled state transparently
    if (!tmsApiKey) {
      const localPaymentLink =
        operation.actionType === 'PREPAID_CONVERSION'
          ? `https://pay.dellivery.example/${awb}`
          : null;

      await this.applyShipmentMutation({
        shipmentId,
        ndrId,
        operation,
        paymentLink: localPaymentLink,
        timelineEvents: [],
      });

      await prisma.tMSWriteback.update({
        where: { id: record.id },
        data: {
          status: 'CONFIRMED',
          httpStatus: 200,
          reconciledAt: new Date(),
          responsePayloadJson: {
            mode: 'local_simulation',
            awb,
            payment_link: localPaymentLink,
          } as Prisma.InputJsonValue,
        },
      });

      return {
        confirmed: true,
        reconciledFromRead: false,
        operationId,
        idempotencyKey,
        actionType: operation.actionType,
        writeResponse: {
          awb,
          status:
            operation.actionType === 'REATTEMPT'
              ? 'REATTEMPT_SCHEDULED'
              : operation.actionType === 'RTO'
                ? 'RTO_CONFIRMED'
                : 'NDR',
          next_attempt:
            operation.actionType === 'REATTEMPT'
              ? { date: operation.payload.date, slot: operation.payload.slot }
              : null,
          address: {
            line1:
              operation.actionType === 'ADDRESS_UPDATE'
                ? maskAddressLine1(operation.payload.line1)
                : '***',
            landmark:
              operation.actionType === 'ADDRESS_UPDATE' ? operation.payload.landmark : undefined,
            city: operation.actionType === 'ADDRESS_UPDATE' ? operation.payload.city : '',
            pincode: operation.actionType === 'ADDRESS_UPDATE' ? operation.payload.pincode : '',
          },
          payment_mode:
            operation.actionType === 'PREPAID_CONVERSION' ? 'PREPAID_PENDING' : 'COD',
          payment_link: localPaymentLink,
          opted_out: operation.actionType === 'OPT_OUT',
        },
        shipmentSnapshot: null,
        httpStatus: 200,
        writebackId: record.id,
      };
    }

    const result = await executeAndReconcileTmsWrite({
      client: params.client ?? tmsClient,
      apiKey: tmsApiKey,
      awb,
      operation,
    });

    await prisma.tMSWriteback.update({
      where: { id: record.id },
      data: {
        status: result.confirmed ? 'CONFIRMED' : result.httpStatus === 504 ? 'UNCERTAIN' : 'FAILED',
        httpStatus: result.httpStatus ?? null,
        lastError: result.errorMessage ?? null,
        reconciledAt: result.confirmed ? new Date() : null,
        responsePayloadJson: (result.writeResponse ?? null) as Prisma.InputJsonValue,
      },
    });

    if (result.confirmed) {
      await this.applyShipmentMutation({
        shipmentId,
        ndrId,
        operation,
        paymentLink:
          result.writeResponse?.payment_link ?? result.shipmentSnapshot?.payment_link ?? null,
        timelineEvents: result.shipmentSnapshot?.timeline ?? [],
      });
    }

    return { ...result, writebackId: record.id };
  }

  private async applyShipmentMutation(params: {
    shipmentId: string;
    ndrId: string;
    operation: WriteOperationRequest;
    paymentLink: string | null;
    timelineEvents: Array<{ at: string; event: string; detail: string }>;
  }): Promise<void> {
    const { shipmentId, ndrId, operation, paymentLink, timelineEvents } = params;

    if (operation.actionType === 'REATTEMPT') {
      await prisma.shipment.update({
        where: { id: shipmentId },
        data: {
          status: 'REATTEMPT_SCHEDULED',
          nextAttemptDate: operation.payload.date,
          nextAttemptSlot: operation.payload.slot,
          lastSyncedAt: new Date(),
        },
      });
      await prisma.nDR.update({
        where: { id: ndrId },
        data: { tmsStatus: 'CLOSED', resolutionStatus: 'RESOLVED' },
      });
    } else if (operation.actionType === 'ADDRESS_UPDATE') {
      await prisma.shipment.update({
        where: { id: shipmentId },
        data: {
          addressLine1Masked: maskAddressLine1(operation.payload.line1),
          addressLandmark: operation.payload.landmark,
          addressCity: operation.payload.city,
          addressPincode: operation.payload.pincode,
          lastSyncedAt: new Date(),
        },
      });
      await prisma.nDR.update({
        where: { id: ndrId },
        data: { resolutionStatus: 'RESOLVED' },
      });
    } else if (operation.actionType === 'PREPAID_CONVERSION') {
      await prisma.shipment.update({
        where: { id: shipmentId },
        data: {
          paymentMode: 'PREPAID_PENDING',
          paymentLink,
          lastSyncedAt: new Date(),
        },
      });
      await prisma.nDR.update({
        where: { id: ndrId },
        data: { resolutionStatus: 'RESOLVED' },
      });
    } else if (operation.actionType === 'RTO') {
      await prisma.shipment.update({
        where: { id: shipmentId },
        data: { status: 'RTO_CONFIRMED', lastSyncedAt: new Date() },
      });
      await prisma.nDR.update({
        where: { id: ndrId },
        data: { tmsStatus: 'CLOSED', resolutionStatus: 'RESOLVED' },
      });
    } else if (operation.actionType === 'OPT_OUT') {
      await prisma.shipment.update({
        where: { id: shipmentId },
        data: { optedOut: true, lastSyncedAt: new Date() },
      });
      await prisma.nDR.update({
        where: { id: ndrId },
        data: { resolutionStatus: 'CLOSED' },
      });
    }

    const eventsToSync =
      timelineEvents.length > 0
        ? timelineEvents
        : [
            {
              at: new Date().toISOString(),
              ...(() => {
                const fb = mapActionToTimelineFallback(operation);
                return { event: fb.eventType, detail: fb.detail };
              })(),
            },
          ];

    for (const ev of eventsToSync) {
      const extHash = sha256(`${ev.event}:${ev.at}:${ev.detail}`);
      await prisma.shipmentTimeline.upsert({
        where: {
          shipmentId_externalEventHash: {
            shipmentId,
            externalEventHash: extHash,
          },
        },
        update: {},
        create: {
          shipmentId,
          source: timelineEvents.length > 0 ? 'TMS' : 'AI_AGENT',
          eventType: ev.event,
          detail: ev.detail,
          occurredAt: new Date(ev.at),
          externalEventHash: extHash,
        },
      });
    }
  }
}

export const writebackService = new WritebackService();
