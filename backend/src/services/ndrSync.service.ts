import fs from 'node:fs';
import path from 'node:path';
import type { LanguageCode, PaymentMode, Prisma, ShipmentStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../integrations/db/prisma.js';
import { tmsClient } from '../integrations/tms/client.js';
import { emitRealtimeEvent } from '../realtime/socket.js';
import { ndrEventSchema, type NdrEventRecord } from '../types/dataset.js';
import type { TmsShipmentRecord } from '../types/tms.js';
import { hashPhone, maskAddressLine1, maskName, maskPhone, sha256 } from '../utils/crypto.js';
import { logger } from '../utils/logger.js';

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function mapShipmentStatus(status: string): ShipmentStatus {
  if (status === 'REATTEMPT_SCHEDULED') return 'REATTEMPT_SCHEDULED';
  if (status === 'RTO_CONFIRMED') return 'RTO_CONFIRMED';
  if (status === 'DELIVERED') return 'DELIVERED';
  if (status === 'CANCELLED') return 'CANCELLED';
  return 'NDR';
}

function mapPaymentMode(mode: string): PaymentMode {
  if (mode === 'PREPAID_PENDING') return 'PREPAID_PENDING';
  if (mode === 'PREPAID') return 'PREPAID';
  return 'COD';
}

function mapPreferredLang(pref: 'en' | 'hi' | 'ta' | null): LanguageCode {
  if (pref === 'hi') return 'HI';
  if (pref === 'ta') return 'TA';
  return 'EN';
}

export class NdrSyncService {
  async ensureBrand(brandName: string) {
    const slug = slugify(brandName);
    const brand = await prisma.brand.upsert({
      where: { name: brandName },
      update: {},
      create: { name: brandName, slug, active: true },
    });

    await prisma.brandConfig.upsert({
      where: { brandId: brand.id },
      update: {},
      create: {
        brandId: brand.id,
        opsContactInfo: `ops-${slug}@dellivery.example | +91-124-400-0100`,
      },
    });
    return brand;
  }

  async upsertNdrAndShipment(
    event: NdrEventRecord,
    shipmentSnapshot?: TmsShipmentRecord | null,
    tmsTenantId?: string
  ) {
    const brand = await this.ensureBrand(event.brand);

    const status = shipmentSnapshot ? mapShipmentStatus(shipmentSnapshot.status) : 'NDR';
    const paymentMode = shipmentSnapshot
      ? mapPaymentMode(shipmentSnapshot.payment_mode)
      : mapPaymentMode(event.payment_mode);

    const address = shipmentSnapshot?.address ?? event.address;
    const phoneHash = hashPhone(event.customer.phone);

    const shipment = await prisma.shipment.upsert({
      where: { awb: event.awb },
      update: {
        status,
        paymentMode,
        codAmount: shipmentSnapshot?.cod_amount ?? event.cod_amount,
        paymentLink: shipmentSnapshot?.payment_link ?? undefined,
        addressLine1Masked: maskAddressLine1(address.line1),
        addressLandmark: address.landmark ?? undefined,
        addressCity: address.city,
        addressPincode: address.pincode,
        nextAttemptDate: shipmentSnapshot?.next_attempt?.date ?? null,
        nextAttemptSlot: shipmentSnapshot?.next_attempt?.slot ?? null,
        optedOut: shipmentSnapshot?.opted_out ?? false,
        lastSyncedAt: new Date(),
      },
      create: {
        awb: event.awb,
        tmsTenantId,
        brandId: brand.id,
        status,
        paymentMode,
        codAmount: shipmentSnapshot?.cod_amount ?? event.cod_amount,
        paymentLink: shipmentSnapshot?.payment_link ?? null,
        addressLine1Masked: maskAddressLine1(address.line1),
        addressLandmark: address.landmark ?? null,
        addressCity: address.city,
        addressPincode: address.pincode,
        nextAttemptDate: shipmentSnapshot?.next_attempt?.date ?? null,
        nextAttemptSlot: shipmentSnapshot?.next_attempt?.slot ?? null,
        optedOut: shipmentSnapshot?.opted_out ?? false,
        itemsJson: event.items as unknown as Prisma.InputJsonValue,
        customerNameMasked: maskName(event.customer.name),
        customerPhoneHash: phoneHash,
        customerPhoneMasked: maskPhone(event.customer.phone),
        preferredLanguage: event.customer.preferred_language ?? mapPreferredLang(null),
        lastSyncedAt: new Date(),
      },
    });

    const tmsStatus = event.status === 'closed' ? 'CLOSED' : 'OPEN';
    const ndr = await prisma.nDR.upsert({
      where: { ndrId: event.ndr_id },
      update: {
        tmsStatus,
        reasonCode: event.reason_code,
        courierRemark: event.courier_remark,
        attemptNo: event.attempt_no,
      },
      create: {
        ndrId: event.ndr_id,
        shipmentId: shipment.id,
        awb: event.awb,
        reasonCode: event.reason_code,
        courierRemark: event.courier_remark,
        attemptNo: event.attempt_no,
        attemptedAt: new Date(event.attempted_at),
        tmsStatus,
        resolutionStatus: tmsStatus === 'CLOSED' ? 'CLOSED' : 'OPEN',
        rawPayloadJson: {
          ndr_id: event.ndr_id,
          awb: event.awb,
          brand: event.brand,
          reason_code: event.reason_code,
          courier_remark: event.courier_remark,
          attempt_no: event.attempt_no,
          attempted_at: event.attempted_at,
          payment_mode: event.payment_mode,
          cod_amount: event.cod_amount,
          customer: {
            name: maskName(event.customer.name),
            phone: maskPhone(event.customer.phone),
            preferred_language: event.customer.preferred_language,
          },
          address: {
            line1: maskAddressLine1(event.address.line1),
            city: event.address.city,
            pincode: event.address.pincode,
          },
          items: event.items,
        } as Prisma.InputJsonValue,
      },
    });

    const timelineEntries =
      shipmentSnapshot?.timeline && shipmentSnapshot.timeline.length > 0
        ? shipmentSnapshot.timeline
        : [
            {
              at: event.attempted_at,
              event: 'DELIVERY_FAILED',
              detail: `${event.reason_code}: ${event.courier_remark}`,
            },
          ];

    for (const item of timelineEntries) {
      const extHash = sha256(`${item.event}:${item.at}:${item.detail}`);
      await prisma.shipmentTimeline.upsert({
        where: {
          shipmentId_externalEventHash: { shipmentId: shipment.id, externalEventHash: extHash },
        },
        update: {},
        create: {
          shipmentId: shipment.id,
          source: 'TMS',
          eventType: item.event,
          detail: item.detail,
          occurredAt: new Date(item.at),
          externalEventHash: extHash,
        },
      });
    }

    return { shipment, ndr, brand };
  }

  async syncSingleAwbFromTms(awb: string, tmsApiKey: string) {
    const [ndrEvent, shipmentSnapshot] = await Promise.all([
      tmsClient.getNdrByAwb(tmsApiKey, awb),
      tmsClient.getShipment(tmsApiKey, awb),
    ]);

    if (!ndrEvent) {
      throw new Error(`No NDR found in TMS for AWB ${awb}`);
    }

    const res = await this.upsertNdrAndShipment(ndrEvent, shipmentSnapshot);
    return {
      ...res,
      rawCustomerContext: {
        customerName: ndrEvent.customer.name,
        customerPhone: ndrEvent.customer.phone,
        savedAddressLine1: ndrEvent.address.line1,
        preferredLanguage: ndrEvent.customer.preferred_language,
        itemName: ndrEvent.items[0]?.name ?? 'Order Item',
      },
    };
  }

  async reconcileShipmentFromTms(awb: string, tmsApiKey: string) {
    const snapshot = await tmsClient.getShipment(tmsApiKey, awb);
    const shipment = await prisma.shipment.findUnique({ where: { awb } });
    if (!shipment) {
      return this.syncSingleAwbFromTms(awb, tmsApiKey);
    }

    const updated = await prisma.shipment.update({
      where: { awb },
      data: {
        status: mapShipmentStatus(snapshot.status),
        paymentMode: mapPaymentMode(snapshot.payment_mode),
        paymentLink: snapshot.payment_link ?? undefined,
        addressLine1Masked: maskAddressLine1(snapshot.address.line1),
        addressLandmark: snapshot.address.landmark ?? undefined,
        addressCity: snapshot.address.city,
        addressPincode: snapshot.address.pincode,
        nextAttemptDate: snapshot.next_attempt?.date ?? null,
        nextAttemptSlot: snapshot.next_attempt?.slot ?? null,
        optedOut: snapshot.opted_out,
        lastSyncedAt: new Date(),
      },
    });

    for (const ev of snapshot.timeline) {
      const extHash = sha256(`${ev.event}:${ev.at}:${ev.detail}`);
      await prisma.shipmentTimeline.upsert({
        where: {
          shipmentId_externalEventHash: { shipmentId: shipment.id, externalEventHash: extHash },
        },
        update: {},
        create: {
          shipmentId: shipment.id,
          source: 'TMS',
          eventType: ev.event,
          detail: ev.detail,
          occurredAt: new Date(ev.at),
          externalEventHash: extHash,
        },
      });
    }

    emitRealtimeEvent('shipment:reconciled', { awb, status: updated.status });
    return { shipment: updated, snapshot };
  }

  async syncFromTmsOrDataset(params: { tmsApiKey?: string; maxPages?: number; datasetLimit?: number }) {
    const apiKey = params.tmsApiKey || env.TMS_API_KEY;
    if (apiKey) {
      const events = await tmsClient.getAllOpenNdrs(apiKey, params.maxPages ?? 5);
      let synced = 0;
      for (const ev of events) {
        await this.upsertNdrAndShipment(ev, null);
        synced++;
      }
      logger.info('Synced open NDR events from TMS API', { synced });
      emitRealtimeEvent('tms:synced', { source: 'tms_api', synced });
      return { source: 'tms_api', synced };
    }

    const filePath = path.resolve(process.cwd(), env.DATASET_DIR, 'ndr_events.jsonl');
    if (!fs.existsSync(filePath)) {
      throw new Error('Neither TMS_API_KEY nor local dataset/ndr_events.jsonl available');
    }
    const limit = params.datasetLimit ?? 200;
    const lines = fs
      .readFileSync(filePath, 'utf-8')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .slice(0, limit);

    let synced = 0;
    for (const line of lines) {
      const ev = ndrEventSchema.parse(JSON.parse(line));
      await this.upsertNdrAndShipment(ev, null);
      synced++;
    }
    logger.info('Synced NDR events from local pilot dataset', { synced });
    emitRealtimeEvent('tms:synced', { source: 'local_dataset', synced });
    return { source: 'local_dataset', synced };
  }
}

export const ndrSyncService = new NdrSyncService();
