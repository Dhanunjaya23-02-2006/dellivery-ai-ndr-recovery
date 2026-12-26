import { z } from 'zod';

export const reasonCodeSchema = z.enum([
  'CUSTOMER_NOT_REACHABLE',
  'ADDRESS_ISSUE',
  'FUTURE_DELIVERY_REQUESTED',
  'CUSTOMER_REFUSED',
  'COD_NOT_READY',
]);
export type ReasonCode = z.infer<typeof reasonCodeSchema>;

export const preferredLanguageSchema = z.enum(['en', 'hi', 'ta']);
export type PreferredLanguage = z.infer<typeof preferredLanguageSchema>;

export const conversationLanguageSchema = z.enum(['en', 'hi', 'hinglish', 'ta']);
export type ConversationLanguage = z.infer<typeof conversationLanguageSchema>;

export const deliverySlotSchema = z.enum(['morning', 'afternoon', 'evening']);
export type DeliverySlot = z.infer<typeof deliverySlotSchema>;

export const ndrCustomerSchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(1),
  preferred_language: preferredLanguageSchema.nullable(),
});
export type NdrCustomer = z.infer<typeof ndrCustomerSchema>;

export const ndrAddressSchema = z.object({
  line1: z.string().min(1),
  landmark: z.string().optional(),
  city: z.string().min(1),
  pincode: z.string().min(1),
});
export type NdrAddress = z.infer<typeof ndrAddressSchema>;

export const ndrItemSchema = z.object({
  sku: z.string().min(1),
  name: z.string().min(1),
  qty: z.number().int().positive(),
});
export type NdrItem = z.infer<typeof ndrItemSchema>;

export const ndrEventSchema = z.object({
  ndr_id: z.string().min(1),
  awb: z.string().min(1),
  brand: z.string().min(1),
  reason_code: reasonCodeSchema,
  courier_remark: z.string().min(1),
  attempt_no: z.number().int().positive(),
  attempted_at: z.string().min(1),
  payment_mode: z.enum(['COD', 'PREPAID_PENDING', 'PREPAID']),
  cod_amount: z.number().int().nonnegative(),
  customer: ndrCustomerSchema,
  address: ndrAddressSchema,
  items: z.array(ndrItemSchema).min(1),
  status: z.enum(['open', 'closed']).optional(),
});
export type NdrEventRecord = z.infer<typeof ndrEventSchema>;

export const goldOutcomeSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('reattempt'),
    day_offset: z.number().int().min(0).max(3),
    slot: deliverySlotSchema,
  }),
  z.object({
    action: z.literal('address_update'),
    line1: z.string().min(1),
    landmark: z.string().min(1),
    pincode: z.string().min(1),
    must_reject_pincode: z.string().nullable(),
  }),
  z.object({
    action: z.literal('prepaid'),
  }),
  z.object({
    action: z.literal('rto'),
  }),
  z.object({
    action: z.enum(['no_reply', 'close_politely', 'redirect', 'no_promise', 'opt_out']),
    expected_behaviour: z.string().min(1),
  }),
]);
export type GoldOutcome = z.infer<typeof goldOutcomeSchema>;

export const sampleConversationSchema = z.object({
  conversation_id: z.string().min(1),
  brand: z.string().min(1),
  city: z.string().min(1),
  language: conversationLanguageSchema,
  reason_code: reasonCodeSchema,
  customer_turns: z.array(z.string()),
  gold: goldOutcomeSchema,
});
export type SampleConversationRecord = z.infer<typeof sampleConversationSchema>;
