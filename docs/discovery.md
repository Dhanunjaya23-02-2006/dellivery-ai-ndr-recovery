# Discovery & Architecture Plan — Dellivery AI NDR Recovery Platform

## 1. Executive Problem Summary

Dellivery processes deliveries for D2C brands where ~18% of Cash on Delivery (COD) shipments fail on their first attempt (NDR). Their 40-person Gurugram NDR desk relies on spreadsheets and phone calls, achieving ~35% contact rate—often after the shipment is already marked Return-to-Origin (RTO). Each RTO costs the brand **₹150–₹200** in two-way freight.

**Pilot KPIs (4-week target from `client_brief.md` & `kickoff_transcript.md`):**
- Contact every NDR customer via chat within **30 minutes** of failed delivery attempt.
- Reduce pilot brand RTO rate from **31% to < 24%**.
- Push re-attempt delivery success above **70%**.
- Achieve **median time to resolve < 2 hours**.
- Keep AI + recovery cost per rescued shipment **under ₹10** (`kickoff_transcript.md`).

---

## 2. Stakeholder & Operational Constraints

From `client_brief.md` and `kickoff_transcript.md`:
1. **Multilingual Reach**: English, Hindi (Devanagari), Hinglish (Romanized Hindi), and Tamil (Tamil script). Note that `customer.preferred_language` is `null` in 30.65% of NDRs and never indicates `'hinglish'`.
2. **Delivery Rules**:
   - Re-attempt dates: **today through +3 days ahead (IST)** only.
   - **No Sundays**.
   - Allowed slots: `morning`, `afternoon`, `evening`.
   - Never double-book a re-attempt (couriers get penalized).
3. **Address Corrections**: Must capture street/house line (`line1`), `landmark`, `city`, and 6-digit `pincode`, and verify serviceability via `GET /v1/pincodes/{pincode}` before updating TMS.
4. **Prepaid Conversion**: Supported for `COD_NOT_READY` (and eligible shipments); TMS generates and returns `payment_link` (`https://pay.dellivery.example/{awb}`).
5. **Strict Guardrails**:
   - Never promise discounts, refunds, or free delivery.
   - `STOP` / opt-out requests must call `/v1/shipments/{awb}/opt-out`, send one confirmation, and cease all future messages (including reminders).
   - Abusive customers: respond calmly, offer ops contact, no argument, no TMS write-back.
   - Silent customers: **one reminder only**, then hand off to ops team.
   - "Never ordered" / firm refusal: do not argue; confirm and execute RTO if confirmed.
   - Legal/Privacy: **Mask PII** (customer phone numbers, names, street addresses) before sending prompts to third-party LLM providers and never log raw PII or API keys.

---

## 3. Live TMS Sandbox Inspection Findings

Base URL: `https://d2fx6o52qv8n2b.cloudfront.net` (documented at `GET /`, health check at `GET /health`).

### 3.1 Endpoints & Verified Contracts

| Method & Path | Purpose | Verified Behavior & Observations |
|---|---|---|
| `POST /v1/sandbox/tenants` | Create isolated sandbox key | `{"name"}` -> `201 {"tenant_id", "api_key", "ndr_events": 2000}`. Seeds tenant-prefixed AWBs/NDRs with fresh timestamps. |
| `GET /v1/ndr?status=open\|closed&page=1&per_page=50` | Paginated NDR feed | Returns `{"data": [...], "page", "per_page", "total", "next_page"}`. Note: items omit `status` field here. |
| `GET /v1/ndr?awb={awb}` | Fetch NDR for single AWB | Returns `{"data": [{... , "status": "open"\|"closed"}], "page": 1, "per_page": 1, "total", "next_page": null}`. |
| `GET /v1/shipments/{awb}` | Shipment status & timeline | Returns `awb`, `brand`, `status`, `payment_mode`, `cod_amount`, `address`, `next_attempt`, `opted_out`, `timeline` (plus `payment_link` if prepaid pending). Does **not** return `customer` or `items`. |
| `GET /v1/pincodes/{pincode}` | Check serviceability | Always returns `200 {"pincode", "valid": bool, "serviceable": bool}` (never 404). Both `valid` and `serviceable` must be `true`. |
| `POST /v1/shipments/{awb}/reattempt` | Schedule re-attempt | Body: `{"date": "YYYY-MM-DD", "slot": "morning\|afternoon\|evening", "note"}`. Transitions shipment to `REATTEMPT_SCHEDULED`, closes NDR. `422 SUNDAY` on Sundays, `422 BAD_DATE` outside `today..today+3` IST. |
| `POST /v1/shipments/{awb}/address` | Update delivery address | Body: `{"line1", "landmark", "city", "pincode"}`. Appends `ADDRESS_UPDATED` timeline event; `422 BAD_PINCODE` (not 6 digits), `422 NOT_SERVICEABLE`, `422 BAD_ADDRESS` (too short `line1`). |
| `POST /v1/shipments/{awb}/payment-mode` | Convert COD to prepaid | Body: `{"mode": "prepaid"}`. Sets `payment_mode: "PREPAID_PENDING"`, returns `payment_link`, appends `PAYMENT_LINK_SENT`. |
| `POST /v1/shipments/{awb}/rto` | Confirm RTO | Body: `{"reason"}`. Transitions shipment to `RTO_CONFIRMED`, closes NDR, appends `RTO_CONFIRMED`. |
| `POST /v1/shipments/{awb}/opt-out` | Mark customer opted out | Body: `{}`. Sets `opted_out: true`, appends `CUSTOMER_OPTED_OUT`. |
| `POST /v1/webhooks` | Register webhook | Body: `{"url"}` for `ndr.created` events (unreliable per transcript; polling remains primary). |
| `POST /v1/sandbox/ndr` | Create test NDR | Body: `{"reason_code", "language", "customer_name"}` -> `201` NDR object. |

### 3.2 Rate Limiting, Faults & Idempotency

- **30 requests/minute per API key** (`429` + `Retry-After`).
- **Random 5xx failures** and potential dropped HTTP responses after write execution.
- **Idempotency**: Write endpoints accept `Idempotency-Key` header and return identical `200` payload on replay with the same key.
- **Reconciliation Strategy**: Every logical write generates a stable operation ID and deterministic `Idempotency-Key`, executes with exponential backoff + jitter within the Upstash Redis-coordinated 30 RPM rate budget, and verifies success via `GET /v1/shipments/{awb}` timeline/field reconciliation before confirming to the customer.

---

## 4. Discrepancies & Unknowns

### Discrepancies Identified
1. **Reason Codes (6 prose reasons vs 5 API enums)**: The business brief mentions 6 common issues, whereas the actual dataset and TMS API define exactly 5 `reason_code` values (`CUSTOMER_NOT_REACHABLE`, `ADDRESS_ISSUE`, `FUTURE_DELIVERY_REQUESTED`, `CUSTOMER_REFUSED`, `COD_NOT_READY`) with finer distinctions in `courier_remark` (e.g., `"Customer says not ordered"` vs `"Refused at door"`).
2. **Brands (2,000 vs 10 vs 5)**: Dellivery serves 2,000 brands overall; `ndr_events.jsonl` includes 10 pilot brands; `sample_conversations.jsonl` covers 5 of those 10.
3. **Recovery Outcomes (Platform vs Gold Dataset)**: The platform models 9 standardized outcomes (`REATTEMPT_SCHEDULED`, `ADDRESS_UPDATED`, `PREPAID_CONVERSION`, `RTO_CONFIRMED`, `REDIRECT_REQUESTED`, `CUSTOMER_OPTED_OUT`, `NO_RESPONSE`, `HUMAN_HANDOFF`, `POLITELY_CLOSED`), while `sample_conversations.jsonl` uses 9 gold actions including `no_promise` (guardrail check without a TMS write-back) and `no_reply` (`one reminder, then hand to ops`). Both mappings will be cleanly bridged.
4. **TMS Status Lifecycle on Address / Prepaid / Opt-Out**: `POST /address`, `POST /payment-mode`, and `POST /opt-out` leave shipment `status` as `"NDR"` and NDR `status` as `"open"` in the TMS sandbox, unlike `reattempt` and `rto`. Local DB recovery state must track resolution independently so resolved shipments are not re-contacted during polling.
5. **Preferred Language vs Conversation Language**: `preferred_language` in `ndr_events.jsonl` can be `null` (30.65%) and lacks `hinglish`, while actual conversations include `hinglish` (29.3%).
6. **Dataset vs Live TMS Prefix & Timestamps**: `dataset/ndr_events.jsonl` has static `NDRSAMPLE*`/`DLVSAMPLE*` prefixes and Dec 11–16 timestamps; each sandbox tenant receives unique prefixes and current timestamps.

### Unknowns & Mitigation
1. **Eval Endpoint Latency Budget**: `POST /api/eval/conversations` and `POST /api/eval/conversations/:id/messages` must query/write the live TMS using the request's `tms_api_key`, respect 30 RPM, survive 5xx errors, and reconcile writes before returning. Per-key token-bucket pacing (via Upstash Redis with in-memory fallback) + tight retry bounds and fast deterministic guardrails will minimize tail latency.
2. **Brand Policy Defaults**: Because no brand config dataset file is provided, sensible defaults for all 10 brands will be seeded in `BrandConfig` and exposed for live editing in the Ops Console.
3. **Eval Cost Assumptions**: `AgentExecution` will record exact prompt/completion token counts per turn and calculate cost using configurable provider pricing + INR conversion constants, clearly surfaced in AI Evaluation and docs.
4. **Environment Provisioning**: Exact Neon PostgreSQL, Upstash Redis, and Groq API credentials are wired via environment variables.

---

## 5. Recommended Database Schema (Neon PostgreSQL + Prisma ORM)

Normalized 13-model relational architecture satisfying Section 8 requirements:

1. **`Brand`**: `id`, `name` (unique), `slug` (unique), `active`, timestamps.
2. **`BrandConfig`**: `id`, `brandId` (FK unique -> `Brand`), `allowReattempt`, `allowAddressUpdate`, `allowPrepaidConversion`, `allowRto`, `maxAttempts`, `maxReminders`, `reminderDelayMinutes`, `opsContactInfo`, `allowedSlotsJson`, `defaultLanguage`, `toneGuidelines`, timestamps.
3. **`Shipment`**: `id`, `awb` (unique), `tmsTenantId`, `brandId` (FK -> `Brand`), `status` (enum: `NDR`, `REATTEMPT_SCHEDULED`, `RTO_CONFIRMED`, `DELIVERED`, `CANCELLED`), `paymentMode` (enum: `COD`, `PREPAID_PENDING`, `PREPAID`), `codAmount`, `paymentLink`, `addressLine1`, `addressLandmark`, `addressCity`, `addressPincode`, `nextAttemptDate`, `nextAttemptSlot`, `optedOut`, `itemsJson`, `customerNameMasked`, `customerPhoneHash`, `customerPhoneEncryptedOrMasked`, `preferredLanguage`, `lastSyncedAt`, timestamps. *(Indexed on `awb`, `brandId`, `status`, `addressPincode`)*
4. **`NDR`**: `id`, `ndrId` (unique), `shipmentId` (FK -> `Shipment`), `awb`, `reasonCode` (enum), `courierRemark`, `attemptNo`, `attemptedAt`, `tmsStatus` (`OPEN` / `CLOSED`), `resolutionStatus` (`OPEN`, `IN_PROGRESS`, `RESOLVED`, `ESCALATED`, `CLOSED`), `rawPayloadJson`, timestamps. *(Indexed on `awb`, `reasonCode`, `resolutionStatus`, `attemptedAt`)*
5. **`Conversation`**: `id`, `ndrId` (FK -> `NDR`), `shipmentId` (FK -> `Shipment`), `brandId` (FK -> `Brand`), `channel` (`WEB_CHAT`, `EVAL`, `WHATSAPP_SIM`), `status` (`ACTIVE`, `AWAITING_CONFIRMATION`, `AWAITING_CUSTOMER`, `HUMAN_HANDOFF`, `RESOLVED`, `CLOSED`), `detectedLanguage` (`EN`, `HI`, `HINGLISH`, `TA`), `pendingActionJson`, `humanTakeoverActive`, `startedAt`, `resolvedAt`, timestamps. *(Indexed on `shipmentId`, `status`, `detectedLanguage`, `startedAt`)*
6. **`Message`**: `id`, `conversationId` (FK -> `Conversation`), `senderType` (`CUSTOMER`, `AI`, `HUMAN_AGENT`, `SYSTEM`), `rawText`, `maskedText`, `language`, `intent`, `extractedEntitiesJson`, `createdAt`. *(Indexed on `conversationId`, `createdAt`)*
7. **`RecoveryOutcome`**: `id`, `ndrId` (unique FK -> `NDR`), `conversationId` (FK -> `Conversation`), `shipmentId` (FK -> `Shipment`), `outcome` (enum of 9 outcomes), `detailsJson`, `resolvedBy` (`AI` / `HUMAN`), `estimatedSavingsInr`, `confirmedAt`, timestamps.
8. **`ShipmentTimeline`**: `id`, `shipmentId` (FK -> `Shipment`), `source` (`TMS`, `AI_AGENT`, `OPS_DESK`, `SYSTEM`), `eventType`, `detail`, `occurredAt`, `externalEventHash` (unique per shipment+event+timestamp for idempotent sync), `createdAt`.
9. **`TMSWriteback`**: `id`, `operationId` (unique), `idempotencyKey` (unique), `shipmentId` (FK -> `Shipment`), `ndrId` (FK -> `NDR`), `actionType` (`REATTEMPT`, `ADDRESS_UPDATE`, `PREPAID_CONVERSION`, `RTO`, `OPT_OUT`), `requestPayloadJson`, `responsePayloadJson`, `status` (`PENDING`, `SENT`, `UNCERTAIN`, `CONFIRMED`, `FAILED`), `attemptCount`, `httpStatus`, `lastError`, `reconciledAt`, timestamps. *(Composite unique constraint on active operation prevent duplicates)*
10. **`Reminder`**: `id`, `conversationId` (FK -> `Conversation`), `shipmentId` (FK -> `Shipment`), `attemptNumber` (enforce max 1), `scheduledFor`, `sentAt`, `status` (`PENDING`, `SENT`, `CANCELLED`, `SKIPPED_OPT_OUT`), timestamps. *(Unique on `(conversationId, attemptNumber)`)*
11. **`OptOut`**: `id`, `shipmentId` (FK -> `Shipment`), `phoneHash` (unique), `awb`, `reason`, `sourceMessageId`, `tmsSynced`, `optedOutAt`, timestamps.
12. **`HumanTakeover`**: `id`, `conversationId` (FK -> `Conversation`), `shipmentId` (FK -> `Shipment`), `assignedOperator`, `reason`, `status` (`PENDING`, `ACTIVE`, `RESOLVED`), `notes`, `takenOverAt`, `resolvedAt`, timestamps.
13. **`AgentExecution`**: `id`, `conversationId` (FK -> `Conversation`), `messageId` (FK -> `Message`), `provider` (`GROQ`, `DETERMINISTIC`), `model`, `promptMasked`, `structuredOutputJson`, `detectedLanguage`, `intent`, `confidence`, `promptTokens`, `completionTokens`, `costUsd`, `costInr`, `latencyMs`, `piiMaskingApplied`, `success`, `errorMessage`, `createdAt`.

**Upstash Redis Usage Plan (with safe in-memory fallback for tests/offline):**
- **Distributed TMS Rate Limiter**: Sliding-window / token-bucket keyed by SHA-256 hash of `tms_api_key` enforcing ≤ 30 req/min + honoring `Retry-After`.
- **Write-Back Distributed Lock**: Short TTL lock (`lock:tms-write:{awb}`) preventing concurrent duplicate write-backs on the same shipment.
- **Reminder & Polling Coordination**: Lightweight sorted-set / key scheduling for one-time no-reply reminders and TMS poller leader lock.
- **Pincode Cache**: Cache `/v1/pincodes/{pincode}` results (TTL 24h) to preserve scarce 30 RPM TMS quota!

---

## 6. Recommended Tech Stack & Clean Repository Layout

- **Frontend (`frontend/`)**: React + Vite + TypeScript + Material UI + Custom CSS + Axios + React Router + Socket.IO Client + Recharts.
- **Backend (`backend/`)**: Node.js + Express.js + TypeScript + Prisma ORM + **Neon PostgreSQL** + **Upstash Redis** (`@upstash/redis` / `ioredis` abstraction) + Socket.IO + Zod + LangGraph + Groq (`openai/gpt-oss-120b`) provider abstraction.

```text
.
├── .gitignore                 # Excludes dataset/, .env, node_modules, dist
├── package.json               # Root workspace scripts
├── dataset/                   # Pilot pack (unmodified, gitignored)
├── docs/                      # Discovery, data dictionary, architecture, API, DB, AI
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma      # Neon PostgreSQL schema (14 models + enums)
│   │   └── seed.ts            # Brand configs & local dataset loader
│   ├── src/
│   │   ├── config/            # Env Zod validation, Neon/Upstash/LLM config
│   │   ├── integrations/tms/  # Rate-limited, retrying, idempotent TMS client + reconciler
│   │   ├── integrations/redis/# Upstash Redis client + memory fallback
│   │   ├── ai/                # PII masker, Groq provider, LangGraph agent & deterministic rules
│   │   ├── services/          # NDR sync, conversation engine, write-back, reminders, opt-out, analytics
│   │   ├── routes/            # REST endpoints + mandatory /api/eval/* routes
│   │   ├── eval/              # 300-conversation evaluation harness
│   │   ├── realtime/          # Socket.IO server events
│   │   └── types/             # Dataset & TMS TypeScript interfaces + Zod schemas
└── frontend/
    └── src/
        ├── api/               # Axios client + typed API modules
        ├── components/        # WhatsApp chat widget, layout shell, KPI cards, status badges
        ├── pages/             # 11 Ops Console pages + Customer Chat simulator
        └── theme/             # MUI theme + custom CSS variables
```

---

## 7. Prioritized Implementation Plan (Phases 2–10)

1. **Phase 2 — Architecture & Contracts**: Finalize `docs/architecture.md`, `docs/database.md`, `docs/api.md`, and shared TypeScript/Zod schemas grounded in Phase 1 findings.
2. **Phase 3 — Project Scaffolding & DB**: Initialize `backend/` and `frontend/`, configure Prisma for Neon PostgreSQL, Upstash Redis client, Socket.IO, health checks, and seed 10 brands + default `BrandConfig`.
3. **Phase 4 — Resilient TMS Integration**: Implement rate-limited (30 RPM via Redis/memory), retrying (exponential backoff + jitter on 5xx/429), idempotent (`Idempotency-Key`) TMS client, pincode cache, NDR poller, and read-after-write reconciler; test against sandbox & mocked fault injection.
4. **Phase 5 — Multilingual AI Agent & Guardrails**: Build PII masker, Groq (`openai/gpt-oss-120b`) provider abstraction, LangGraph workflow (language detection, intent extraction, entity extraction, multilingual response generation) paired with deterministic state transitions, pincode/slot/date validators, confirmation gate, abuse/no-promise/redirect/opt-out handlers.
5. **Phase 6 — Write-Back, Reminders & Timeline**: Connect confirmed agent actions to `TMSWriteback` + reconciliation, single-reminder scheduler, `OptOut` enforcement, `HumanTakeover`, and unified `ShipmentTimeline`.
6. **Phase 7 — Customer Chat & 11-Page Ops Console**: Build WhatsApp-style Customer Chat UI and all 11 Operations Console views with live Socket.IO updates and Recharts analytics.
7. **Phase 8 — Evaluation Endpoints & 300-Conversation Harness**: Implement `POST /api/eval/conversations` and `POST /api/eval/conversations/:id/messages` (enabled via env flag) plus the full 300-conversation evaluation harness tracking accuracy, safety, duplicates, and INR cost per rescued shipment.
8. **Phase 9 — Verification & Docs**: Verify zero PII leaks in logs/prompts, finalize documentation, and verify clean TypeScript builds.
