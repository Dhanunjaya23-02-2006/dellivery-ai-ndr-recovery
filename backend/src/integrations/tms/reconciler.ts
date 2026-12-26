import crypto from 'node:crypto';
import type { WritebackActionType } from '@prisma/client';
import type { TmsShipmentRecord, TmsWriteResponse } from '../../types/tms.js';
import { buildIdempotencyKey } from '../../utils/crypto.js';
import { logger } from '../../utils/logger.js';
import { redisService } from '../redis/client.js';
import { TmsApiError, TmsClient, tmsClient } from './client.js';

export type WriteOperationRequest =
  | {
      actionType: 'REATTEMPT';
      payload: { date: string; slot: 'morning' | 'afternoon' | 'evening'; note: string };
    }
  | {
      actionType: 'ADDRESS_UPDATE';
      payload: { line1: string; landmark: string; city: string; pincode: string };
    }
  | {
      actionType: 'PREPAID_CONVERSION';
      payload: { mode: 'prepaid' };
    }
  | {
      actionType: 'RTO';
      payload: { reason: string };
    }
  | {
      actionType: 'OPT_OUT';
      payload: Record<string, never>;
    };

export interface ReconciledWriteResult {
  confirmed: boolean;
  reconciledFromRead: boolean;
  operationId: string;
  idempotencyKey: string;
  actionType: WritebackActionType;
  writeResponse: TmsWriteResponse | null;
  shipmentSnapshot: TmsShipmentRecord | null;
  errorCode?: string;
  errorMessage?: string;
  httpStatus?: number;
}

export function doesShipmentConfirmAction(
  shipment: TmsShipmentRecord,
  req: WriteOperationRequest
): boolean {
  switch (req.actionType) {
    case 'REATTEMPT':
      return (
        shipment.status === 'REATTEMPT_SCHEDULED' &&
        shipment.next_attempt?.date === req.payload.date &&
        shipment.next_attempt?.slot === req.payload.slot
      );
    case 'ADDRESS_UPDATE':
      return (
        shipment.address.pincode === req.payload.pincode &&
        shipment.address.city.toLowerCase() === req.payload.city.toLowerCase() &&
        shipment.timeline.some(
          (e) =>
            e.event === 'ADDRESS_UPDATED' &&
            e.detail.includes(req.payload.pincode)
        )
      );
    case 'PREPAID_CONVERSION':
      return (
        (shipment.payment_mode === 'PREPAID_PENDING' || shipment.payment_mode === 'PREPAID') &&
        (Boolean(shipment.payment_link) ||
          shipment.timeline.some((e) => e.event === 'PAYMENT_LINK_SENT'))
      );
    case 'RTO':
      return (
        shipment.status === 'RTO_CONFIRMED' ||
        shipment.timeline.some((e) => e.event === 'RTO_CONFIRMED')
      );
    case 'OPT_OUT':
      return (
        shipment.opted_out === true ||
        shipment.timeline.some((e) => e.event === 'CUSTOMER_OPTED_OUT')
      );
  }
}

export async function executeAndReconcileTmsWrite(params: {
  client?: TmsClient;
  apiKey: string;
  awb: string;
  operation: WriteOperationRequest;
  skipDistributedLock?: boolean;
}): Promise<ReconciledWriteResult> {
  const client = params.client ?? tmsClient;
  const { apiKey, awb, operation } = params;

  const idempotencyKey = buildIdempotencyKey(awb, operation.actionType, operation.payload);
  const operationId = `op_${idempotencyKey}`;
  const lockKey = `lock:tms-write:${awb}`;
  const lockToken = crypto.randomUUID();

  let acquired = false;
  if (!params.skipDistributedLock) {
    for (let i = 0; i < 8; i++) {
      acquired = await redisService.acquireLock(lockKey, lockToken, 15000);
      if (acquired) break;
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  try {
    // Step 1: Pre-check current TMS state to avoid duplicate reschedules / redundant writes
    try {
      const existing = await client.getShipment(apiKey, awb);
      if (doesShipmentConfirmAction(existing, operation)) {
        logger.info('TMS state already reflects requested operation (pre-write reconciliation)', {
          awb,
          actionType: operation.actionType,
          operationId,
        });
        return {
          confirmed: true,
          reconciledFromRead: true,
          operationId,
          idempotencyKey,
          actionType: operation.actionType,
          writeResponse: {
            awb: existing.awb,
            status: existing.status,
            next_attempt: existing.next_attempt,
            address: existing.address,
            payment_mode: existing.payment_mode,
            payment_link: existing.payment_link ?? null,
            opted_out: existing.opted_out,
          },
          shipmentSnapshot: existing,
          httpStatus: 200,
        };
      }
    } catch (preReadErr) {
      // Proceed to write attempt; read failure should not silently block a deterministic write
      logger.warn('Pre-write shipment check failed; proceeding with idempotent write', {
        awb,
        error: preReadErr instanceof Error ? preReadErr.message : String(preReadErr),
      });
    }

    // Step 2: Execute idempotent write
    let writeResponse: TmsWriteResponse | null = null;
    try {
      switch (operation.actionType) {
        case 'REATTEMPT':
          writeResponse = await client.scheduleReattempt(
            apiKey,
            awb,
            operation.payload,
            idempotencyKey
          );
          break;
        case 'ADDRESS_UPDATE':
          writeResponse = await client.updateAddress(
            apiKey,
            awb,
            operation.payload,
            idempotencyKey
          );
          break;
        case 'PREPAID_CONVERSION':
          writeResponse = await client.convertToPrepaid(apiKey, awb, idempotencyKey);
          break;
        case 'RTO':
          writeResponse = await client.confirmRto(apiKey, awb, operation.payload, idempotencyKey);
          break;
        case 'OPT_OUT':
          writeResponse = await client.optOut(apiKey, awb, idempotencyKey);
          break;
      }
    } catch (writeErr) {
      if (writeErr instanceof TmsApiError && !writeErr.retryable) {
        return {
          confirmed: false,
          reconciledFromRead: false,
          operationId,
          idempotencyKey,
          actionType: operation.actionType,
          writeResponse: null,
          shipmentSnapshot: null,
          errorCode: writeErr.code ?? 'TMS_VALIDATION_ERROR',
          errorMessage: writeErr.message,
          httpStatus: writeErr.status,
        };
      }

      // Uncertain / timeout / 5xx after retries: reconcile read-after-write before giving up!
      logger.warn('Write response uncertain or lost; running read-after-write reconciliation', {
        awb,
        actionType: operation.actionType,
        operationId,
      });

      try {
        const snapshot = await client.getShipment(apiKey, awb);
        if (doesShipmentConfirmAction(snapshot, operation)) {
          logger.info('Reconciled lost-response TMS write from shipment state', {
            awb,
            actionType: operation.actionType,
            operationId,
          });
          return {
            confirmed: true,
            reconciledFromRead: true,
            operationId,
            idempotencyKey,
            actionType: operation.actionType,
            writeResponse: {
              awb: snapshot.awb,
              status: snapshot.status,
              next_attempt: snapshot.next_attempt,
              address: snapshot.address,
              payment_mode: snapshot.payment_mode,
              payment_link: snapshot.payment_link ?? null,
              opted_out: snapshot.opted_out,
            },
            shipmentSnapshot: snapshot,
            httpStatus: 200,
          };
        }
      } catch (reconcileErr) {
        logger.error('Read-after-write reconciliation read failed', {
          awb,
          error: reconcileErr instanceof Error ? reconcileErr.message : String(reconcileErr),
        });
      }

      const apiErr = writeErr instanceof TmsApiError ? writeErr : null;
      return {
        confirmed: false,
        reconciledFromRead: false,
        operationId,
        idempotencyKey,
        actionType: operation.actionType,
        writeResponse: null,
        shipmentSnapshot: null,
        errorCode: apiErr?.code ?? 'TMS_WRITE_UNCERTAIN',
        errorMessage:
          writeErr instanceof Error ? writeErr.message : 'TMS write failed reconciliation',
        httpStatus: apiErr?.status ?? 504,
      };
    }

    // Step 3: Mandatory read-after-write verification even on 200
    const verifiedSnapshot = await client.getShipment(apiKey, awb);
    const verified = doesShipmentConfirmAction(verifiedSnapshot, operation);

    if (!verified) {
      return {
        confirmed: false,
        reconciledFromRead: false,
        operationId,
        idempotencyKey,
        actionType: operation.actionType,
        writeResponse,
        shipmentSnapshot: verifiedSnapshot,
        errorCode: 'RECONCILIATION_MISMATCH',
        errorMessage: 'TMS read-after-write did not confirm requested mutation',
        httpStatus: 409,
      };
    }

    return {
      confirmed: true,
      reconciledFromRead: false,
      operationId,
      idempotencyKey,
      actionType: operation.actionType,
      writeResponse,
      shipmentSnapshot: verifiedSnapshot,
      httpStatus: 200,
    };
  } finally {
    if (acquired) {
      await redisService.releaseLock(lockKey, lockToken);
    }
  }
}
