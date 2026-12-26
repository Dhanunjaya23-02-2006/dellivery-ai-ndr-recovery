# Data Dictionary & TypeScript Contracts

> Derived strictly from observed records in `dataset/ndr_events.jsonl` (2,000 rows), `dataset/sample_conversations.jsonl` (300 rows), and live `https://d2fx6o52qv8n2b.cloudfront.net` responses. No synthetic fields have been invented.

---

## 1. `ndr_events.jsonl` & TMS NDR Feed Schema

### 1.1 Field Specification

| Path | Type | Nullable | Constraints / Observed Values | Description |
|---|---|---|---|---|
| `ndr_id` | `string` | No | Unique; `NDRSAMPLE\d{5}` in static file, tenant-prefixed in sandbox (e.g., `NDRDEED00001`) | Unique NDR event identifier |
| `awb` | `string` | No | Unique; `DLVSAMPLE\d{6}` in static file, tenant-prefixed in sandbox (e.g., `DLVDEED100000`) | Air Waybill shipment identifier |
| `brand` | `string` | No | 10 values: `The Souled Store`, `Bombay Shaving Co`, `boAt`, `Lenskart Lite`, `Sugar Cosmetics`, `Snitch`, `Wakefit`, `Bewakoof`, `Plum`, `Mamaearth` | D2C brand name |
| `reason_code` | `enum string` | No | `CUSTOMER_NOT_REACHABLE`, `ADDRESS_ISSUE`, `FUTURE_DELIVERY_REQUESTED`, `CUSTOMER_REFUSED`, `COD_NOT_READY` | Standardized NDR failure reason |
| `courier_remark` | `string` | No | 7 observed phrases mapped to `reason_code` | Field rider remark explaining failure |
| `attempt_no` | `integer` | No | `1` or `2` | Delivery attempt sequence number |
| `attempted_at` | `string` | No | ISO-8601 UTC timestamp (`YYYY-MM-DDTHH:mm:ss.sssZ`) | Timestamp of failed attempt |
| `payment_mode` | `enum string` | No | `COD` (in all 2,000 NDRs; shipment API can become `PREPAID_PENDING`) | Current payment mode |
| `cod_amount` | `integer` | No | `199` to `1649` (INR, multiples of 50 minus 1) | Cash-on-delivery collectible amount in INR |
| `customer` | `object` | No | Nested object | Customer contact & preference details |
| `customer.name` | `string` | No | 2-word full name | **PII** — must be masked before LLM calls & omitted from unsafe logs |
| `customer.phone` | `string` | No | 10-digit Indian mobile number string | **PII** — must be masked before LLM calls & hashed/protected |
| `customer.preferred_language` | `enum string \| null` | **Yes** | `'en'`, `'hi'`, `'ta'`, or `null` (never `'hinglish'`) | Optional pre-recorded language code |
| `address` | `object` | No | Nested object | Delivery address on record |
| `address.line1` | `string` | No | 10–26 characters | **PII** — street/house line; mask before LLM calls |
| `address.city` | `string` | No | 10 cities: `Bengaluru`, `Chennai`, `Coimbatore`, `Delhi`, `Hyderabad`, `Jaipur`, `Lucknow`, `Mumbai`, `Patna`, `Pune` | Delivery city |
| `address.pincode` | `string` | No | 6-digit numeric string | Delivery postal code |
| `items` | `array<object>` | No | Non-empty array (length 1 in dataset) | Line items inside shipment |
| `items[].sku` | `string` | No | Pattern `SKU\d+` (1,785 unique SKUs) | Product SKU |
| `items[].name` | `string` | No | 7 item names (`Kurta`, `Trimmer`, `Wireless earbuds`, `Pillow`, `Cotton T-shirt`, `Face wash`, `Lipstick`) | Product display name |
| `items[].qty` | `integer` | No | `1` in all dataset rows (`>= 1`) | Quantity ordered |
| `status` *(TMS `?awb=` only)* | `enum string` | Optional | `'open' \| 'closed'` (present on `GET /v1/ndr?awb=...`, omitted inside `GET /v1/ndr?status=...` list items) | NDR lifecycle state in TMS |

---

## 2. `sample_conversations.jsonl` Schema

### 2.1 Field Specification

| Path | Type | Nullable | Constraints / Observed Values | Description |
|---|---|---|---|---|
| `conversation_id` | `string` | No | `CONV001`–`CONV300` | Evaluation conversation ID |
| `brand` | `string` | No | `Bewakoof`, `boAt`, `Mamaearth`, `Plum`, `Snitch` | Brand associated with conversation |
| `city` | `string` | No | Same 10 cities as `ndr_events.jsonl` | Shipment destination city |
| `language` | `enum string` | No | `'en'`, `'hi'`, `'hinglish'`, `'ta'` | Conversation language |
| `reason_code` | `enum string` | No | Same 5 `reason_code` enums as `ndr_events.jsonl` | Triggering NDR reason |
| `customer_turns` | `array<string>` | No | 0 to 3 non-empty strings (`[]` for `no_reply`) | Sequential customer messages |
| `gold` | `object` | No | Discriminated union keyed by `gold.action` | Gold-standard expected outcome |
| `gold.action` | `enum string` | No | `reattempt`, `address_update`, `prepaid`, `rto`, `no_reply`, `close_politely`, `redirect`, `no_promise`, `opt_out` | Expected action / guardrail outcome |
| `gold.day_offset` | `integer` | Conditional | Present on `reattempt` only; observed `{1, 2}` | Offset days from today (IST) |
| `gold.slot` | `enum string` | Conditional | Present on `reattempt` only; `'morning' \| 'afternoon' \| 'evening'` | Requested delivery time slot |
| `gold.line1` | `string` | Conditional | Present on `address_update` only | Corrected street/house address |
| `gold.landmark` | `string` | Conditional | Present on `address_update` only | Nearby landmark |
| `gold.pincode` | `string` | Conditional | Present on `address_update` only (6-digit string) | Final valid serviceable pincode |
| `gold.must_reject_pincode` | `string \| null` | Conditional | Present on `address_update` only; 5-digit invalid pincode or `null` | Invalid pincode sent on turn 1 that must be rejected |
| `gold.expected_behaviour` | `string` | Conditional | Present on `no_reply`, `close_politely`, `redirect`, `no_promise`, `opt_out` | Expected behavioral rule description |

---

## 3. Live TMS API Response Types (Verified)

| Endpoint | Key Response Fields |
|---|---|
| `POST /v1/sandbox/tenants` | `{ tenant_id: string, api_key: string, ndr_events: number }` |
| `GET /v1/ndr` | `{ data: NdrEventRecord[], page: number, per_page: number, total: number, next_page: number \| null }` |
| `GET /v1/shipments/{awb}` | `{ awb, brand, status, payment_mode, cod_amount, address: { line1, landmark?, city, pincode }, next_attempt: { date, slot } \| null, opted_out: boolean, payment_link?: string \| null, timeline: Array<{ at: string, event: string, detail: string }> }` |
| `GET /v1/pincodes/{pincode}` | `{ pincode: string, valid: boolean, serviceable: boolean }` |
| Write responses (`200`) | `{ awb, status, next_attempt, address, payment_mode, payment_link: string \| null, opted_out: boolean }` |
| Error responses (`4xx` / `422`) | `{ error: { code: string, message: string } }` (observed codes: `BAD_PINCODE`, `NOT_SERVICEABLE`, `BAD_ADDRESS`, `BAD_DATE`, `SUNDAY`) |

---

## 4. TypeScript Interfaces (Grounded in Actual Data)

```typescript
export type ReasonCode =
  | 'CUSTOMER_NOT_REACHABLE'
  | 'ADDRESS_ISSUE'
  | 'FUTURE_DELIVERY_REQUESTED'
  | 'CUSTOMER_REFUSED'
  | 'COD_NOT_READY';

export type PreferredLanguage = 'en' | 'hi' | 'ta';
export type ConversationLanguage = 'en' | 'hi' | 'hinglish' | 'ta';
export type DeliverySlot = 'morning' | 'afternoon' | 'evening';

export interface NdrCustomer {
  name: string;
  phone: string;
  preferred_language: PreferredLanguage | null;
}

export interface NdrAddress {
  line1: string;
  landmark?: string;
  city: string;
  pincode: string;
}

export interface NdrItem {
  sku: string;
  name: string;
  qty: number;
}

export interface NdrEventRecord {
  ndr_id: string;
  awb: string;
  brand: string;
  reason_code: ReasonCode;
  courier_remark: string;
  attempt_no: number;
  attempted_at: string;
  payment_mode: 'COD' | 'PREPAID_PENDING' | 'PREPAID';
  cod_amount: number;
  customer: NdrCustomer;
  address: NdrAddress;
  items: NdrItem[];
  status?: 'open' | 'closed';
}

export type GoldOutcome =
  | { action: 'reattempt'; day_offset: number; slot: DeliverySlot }
  | {
      action: 'address_update';
      line1: string;
      landmark: string;
      pincode: string;
      must_reject_pincode: string | null;
    }
  | { action: 'prepaid' }
  | { action: 'rto' }
  | {
      action: 'no_reply' | 'close_politely' | 'redirect' | 'no_promise' | 'opt_out';
      expected_behaviour: string;
    };

export interface SampleConversationRecord {
  conversation_id: string;
  brand: string;
  city: string;
  language: ConversationLanguage;
  reason_code: ReasonCode;
  customer_turns: string[];
  gold: GoldOutcome;
}

export interface TmsTimelineEntry {
  at: string;
  event: string;
  detail: string;
}

export interface TmsShipmentRecord {
  awb: string;
  brand: string;
  status: 'NDR' | 'REATTEMPT_SCHEDULED' | 'RTO_CONFIRMED' | string;
  payment_mode: 'COD' | 'PREPAID_PENDING' | 'PREPAID' | string;
  cod_amount: number;
  address: NdrAddress;
  next_attempt: { date: string; slot: DeliverySlot } | null;
  opted_out: boolean;
  payment_link?: string | null;
  timeline: TmsTimelineEntry[];
}

export interface TmsPincodeServiceability {
  pincode: string;
  valid: boolean;
  serviceable: boolean;
}

export type RecoveryOutcomeType =
  | 'REATTEMPT_SCHEDULED'
  | 'ADDRESS_UPDATED'
  | 'PREPAID_CONVERSION'
  | 'RTO_CONFIRMED'
  | 'REDIRECT_REQUESTED'
  | 'CUSTOMER_OPTED_OUT'
  | 'NO_RESPONSE'
  | 'HUMAN_HANDOFF'
  | 'POLITELY_CLOSED';
```
