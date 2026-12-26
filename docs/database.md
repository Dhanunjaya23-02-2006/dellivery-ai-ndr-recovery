# Database Design — Neon PostgreSQL & Prisma ORM

## 1. Connection & Storage Architecture

- **Primary Database**: Neon Serverless PostgreSQL (`DATABASE_URL` pooled connection string + `DIRECT_URL` direct connection string for Prisma migrations).
- **Cache & Coordination**: Upstash Redis (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` or `REDIS_URL`, with automatic in-memory fallback for isolated test runs).
- **ORM**: Prisma ORM with strict enums, foreign keys, composite unique constraints, and operational query indexes.

---

## 2. Normalized Entity-Relationship Overview

```mermaid
erDiagram
    Brand ||--|| BrandConfig : configures
    Brand ||--o{ Shipment : owns
    Brand ||--o{ Conversation : associates
    Shipment ||--o{ NDR : triggers
    Shipment ||--o{ ShipmentTimeline : records
    Shipment ||--o{ TMSWriteback : mutates
    Shipment ||--o| OptOut : blocks
    NDR ||--o{ Conversation : opens
    NDR ||--o| RecoveryOutcome : resolves_to
    Conversation ||--o{ Message : contains
    Conversation ||--o{ Reminder : schedules
    Conversation ||--o{ HumanTakeover : escalates_to
    Conversation ||--o{ AgentExecution : audits
```

---

## 3. Models & Key Constraints

| Model | Purpose | Key Unique / Index Constraints |
|---|---|---|
| `Brand` | D2C brand master | `@unique name`, `@unique slug` |
| `BrandConfig` | Per-brand recovery policies & guardrails | `@unique brandId` |
| `Shipment` | Canonical shipment state synced with TMS | `@unique awb`, indexes on `(brandId, status)`, `(addressPincode)`, `(optedOut)` |
| `NDR` | Non-delivery report events | `@unique ndrId`, indexes on `(awb)`, `(reasonCode)`, `(resolutionStatus)`, `(attemptedAt)` |
| `Conversation` | Customer chat / eval session | Indexes on `(shipmentId, status)`, `(ndrId)`, `(detectedLanguage)`, `(startedAt)` |
| `Message` | Individual messages with raw & masked text | Indexes on `(conversationId, createdAt)` |
| `RecoveryOutcome` | Final normalized outcome & INR savings | `@unique ndrId`, `@unique conversationId`, index on `(outcome, confirmedAt)` |
| `ShipmentTimeline` | Unified TMS + AI + Ops timeline | `@unique([shipmentId, externalEventHash])`, index on `(shipmentId, occurredAt)` |
| `TMSWriteback` | Idempotent write log & reconciliation state | `@unique operationId`, `@unique idempotencyKey`, index on `(shipmentId, status)` |
| `Reminder` | Single reminder tracking (max 1 enforced) | `@unique([conversationId, attemptNumber])`, index on `(status, scheduledFor)` |
| `OptOut` | Global shipment/phone opt-out registry | `@unique phoneHash`, `@unique shipmentId`, index on `(awb)` |
| `HumanTakeover` | Ops escalation & agent takeover records | Indexes on `(conversationId, status)`, `(status, takenOverAt)` |
| `AgentExecution` | LLM trace, masked prompt, token & INR cost | Indexes on `(conversationId, createdAt)`, `(provider, success)` |

---

## 4. PII & Idempotency Enforcement at the DB Layer

- **Phone Hashing**: Customer phones are SHA-256 hashed (`customerPhoneHash` / `OptOut.phoneHash`) with an application salt so opt-out checks work deterministically without exposing raw phone numbers in analytics or logs.
- **Masked Storage Separation**: `Shipment.customerNameMasked` and `Shipment.customerPhoneMasked` store masked displays (e.g., `R*** S***`, `91XXXXXX21`) for Ops API responses; `Message.maskedText` and `AgentExecution.promptMasked` store sanitized text passed to external LLMs.
- **No Duplicate Reschedules**: `TMSWriteback.idempotencyKey` and `TMSWriteback.operationId` are unique, and `RecoveryOutcome.ndrId` is unique so one NDR cannot commit conflicting confirmed resolutions.
