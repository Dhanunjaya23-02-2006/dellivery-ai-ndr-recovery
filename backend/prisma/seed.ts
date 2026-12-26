import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient, type LanguageCode, type Prisma } from '@prisma/client';
import { ndrEventSchema } from '../src/types/dataset.js';
import { hashPhone, maskAddressLine1, maskName, maskPhone, sha256 } from '../src/utils/crypto.js';

const prisma = new PrismaClient();

const DEFAULT_BRANDS = [
  'The Souled Store',
  'Bombay Shaving Co',
  'boAt',
  'Lenskart Lite',
  'Sugar Cosmetics',
  'Snitch',
  'Wakefit',
  'Bewakoof',
  'Plum',
  'Mamaearth',
];

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function mapPreferredLang(pref: 'en' | 'hi' | 'ta' | null): LanguageCode {
  if (pref === 'hi') return 'HI';
  if (pref === 'ta') return 'TA';
  return 'EN';
}

async function main() {
  for (const name of DEFAULT_BRANDS) {
    const brand = await prisma.brand.upsert({
      where: { name },
      update: {},
      create: { name, slug: slugify(name), active: true },
    });

    await prisma.brandConfig.upsert({
      where: { brandId: brand.id },
      update: {},
      create: {
        brandId: brand.id,
        allowReattempt: true,
        allowAddressUpdate: true,
        allowPrepaidConversion: true,
        allowRto: true,
        maxAttempts: 3,
        maxReminders: 1,
        reminderDelayMinutes: 30,
        opsContactInfo: `ops-${brand.slug}@dellivery.example | +91-124-400-0100`,
        allowedSlotsJson: ['morning', 'afternoon', 'evening'],
        defaultLanguage: 'EN',
        toneGuidelines:
          'Friendly, concise, helpful. Never promise discounts, refunds, or delivery guarantees.',
      },
    });
  }

  await prisma.systemSetting.upsert({
    where: { key: 'cost_model' },
    update: {
      valueJson: {
        usdToInr: 85,
        rtoSavingsPerShipmentInr: 175,
        messagingCostPerConversationInr: 0.25,
        groqInputPer1MUsd: 0.33,
        groqOutputPer1MUsd: 0.71,
      },
    },
    create: {
      key: 'cost_model',
      valueJson: {
        usdToInr: 85,
        rtoSavingsPerShipmentInr: 175,
        messagingCostPerConversationInr: 0.25,
        groqInputPer1MUsd: 0.33,
        groqOutputPer1MUsd: 0.71,
      },
    },
  });

  const datasetPath = path.resolve(process.cwd(), '../dataset/ndr_events.jsonl');
  const seedLimit = Number(process.env.SEED_NDR_LIMIT ?? '2000');
  if (fs.existsSync(datasetPath) && seedLimit > 0) {
    const lines = fs
      .readFileSync(datasetPath, 'utf-8')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .slice(0, seedLimit);

    const parsedEvents = lines.map((line) => ndrEventSchema.parse(JSON.parse(line)));
    const brands = await prisma.brand.findMany();
    const brandMap = new Map(brands.map((b) => [b.name, b.id]));

    for (const ev of parsedEvents) {
      if (!brandMap.has(ev.brand)) {
        const created = await prisma.brand.create({
          data: { name: ev.brand, slug: slugify(ev.brand), active: true },
        });
        brandMap.set(ev.brand, created.id);
      }
    }

    const shipmentRows: Prisma.ShipmentCreateManyInput[] = parsedEvents.map((event) => ({
      awb: event.awb,
      brandId: brandMap.get(event.brand)!,
      status: 'NDR',
      paymentMode: event.payment_mode,
      codAmount: event.cod_amount,
      addressLine1Masked: maskAddressLine1(event.address.line1),
      addressCity: event.address.city,
      addressPincode: event.address.pincode,
      itemsJson: event.items as unknown as Prisma.InputJsonValue,
      customerNameMasked: maskName(event.customer.name),
      customerPhoneHash: hashPhone(event.customer.phone),
      customerPhoneMasked: maskPhone(event.customer.phone),
      preferredLanguage: mapPreferredLang(event.customer.preferred_language),
      lastSyncedAt: new Date(),
    }));

    await prisma.shipment.createMany({
      data: shipmentRows,
      skipDuplicates: true,
    });

    const shipments = await prisma.shipment.findMany({
      where: { awb: { in: parsedEvents.map((e) => e.awb) } },
      select: { id: true, awb: true },
    });
    const shipmentIdByAwb = new Map(shipments.map((s) => [s.awb, s.id]));

    const ndrRows: Prisma.NDRCreateManyInput[] = parsedEvents.map((event) => ({
      ndrId: event.ndr_id,
      shipmentId: shipmentIdByAwb.get(event.awb)!,
      awb: event.awb,
      reasonCode: event.reason_code,
      courierRemark: event.courier_remark,
      attemptNo: event.attempt_no,
      attemptedAt: new Date(event.attempted_at),
      tmsStatus: 'OPEN',
      resolutionStatus: 'OPEN',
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
    }));

    await prisma.nDR.createMany({
      data: ndrRows,
      skipDuplicates: true,
    });

    const timelineRows: Prisma.ShipmentTimelineCreateManyInput[] = parsedEvents.map((event) => ({
      shipmentId: shipmentIdByAwb.get(event.awb)!,
      source: 'TMS',
      eventType: 'DELIVERY_FAILED',
      detail: `${event.reason_code}: ${event.courier_remark}`,
      occurredAt: new Date(event.attempted_at),
      externalEventHash: sha256(`DELIVERY_FAILED:${event.attempted_at}:${event.reason_code}`),
    }));

    await prisma.shipmentTimeline.createMany({
      data: timelineRows,
      skipDuplicates: true,
    });

    console.log(`Seeded ${parsedEvents.length} NDR records and ${brands.length} brands.`);
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
