import { z } from 'zod';
import {
  deliverySlotSchema,
  ndrAddressSchema,
  ndrEventSchema,
  reasonCodeSchema,
} from './dataset.js';

export const tmsPaginatedNdrSchema = z.object({
  data: z.array(ndrEventSchema),
  page: z.number().int().positive(),
  per_page: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  next_page: z.number().int().positive().nullable(),
});
export type TmsPaginatedNdrResponse = z.infer<typeof tmsPaginatedNdrSchema>;

export const tmsTimelineEntrySchema = z.object({
  at: z.string(),
  event: z.string(),
  detail: z.string(),
});
export type TmsTimelineEntry = z.infer<typeof tmsTimelineEntrySchema>;

export const tmsShipmentSchema = z.object({
  awb: z.string(),
  brand: z.string(),
  status: z.string(),
  payment_mode: z.string(),
  cod_amount: z.number().int().nonnegative(),
  address: ndrAddressSchema,
  next_attempt: z
    .object({
      date: z.string(),
      slot: deliverySlotSchema,
    })
    .nullable(),
  opted_out: z.boolean(),
  payment_link: z.string().nullable().optional(),
  timeline: z.array(tmsTimelineEntrySchema),
});
export type TmsShipmentRecord = z.infer<typeof tmsShipmentSchema>;

export const tmsWriteResponseSchema = z.object({
  awb: z.string(),
  status: z.string(),
  next_attempt: z
    .object({
      date: z.string(),
      slot: deliverySlotSchema,
    })
    .nullable(),
  address: ndrAddressSchema,
  payment_mode: z.string(),
  payment_link: z.string().nullable().optional(),
  opted_out: z.boolean(),
});
export type TmsWriteResponse = z.infer<typeof tmsWriteResponseSchema>;

export const tmsPincodeSchema = z.object({
  pincode: z.string(),
  valid: z.boolean(),
  serviceable: z.boolean(),
});
export type TmsPincodeServiceability = z.infer<typeof tmsPincodeSchema>;

export const tmsTenantResponseSchema = z.object({
  tenant_id: z.string(),
  api_key: z.string(),
  ndr_events: z.number().int(),
});
export type TmsTenantResponse = z.infer<typeof tmsTenantResponseSchema>;

export const tmsWebhookNdrSchema = z.object({
  event: z.string().optional(),
  data: ndrEventSchema.optional(),
  ndr: ndrEventSchema.optional(),
  reason_code: reasonCodeSchema.optional(),
});

export interface TmsReattemptInput {
  date: string;
  slot: 'morning' | 'afternoon' | 'evening';
  note: string;
}

export interface TmsAddressUpdateInput {
  line1: string;
  landmark: string;
  city: string;
  pincode: string;
}

export interface TmsRtoInput {
  reason: string;
}
