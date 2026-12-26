# System Architecture — Dellivery AI NDR Recovery Platform

Enterprise multilingual Cash-on-Delivery (COD) Non-Delivery Report (NDR) recovery platform for D2C logistics operations, built with a **React 18 + Vite** control tower on Vercel, a **Node.js + Express + Socket.IO** backend on Render, **Neon PostgreSQL (Prisma ORM)**, **Upstash Redis**, and a **PII-masked LangGraph + Groq** agent gated by deterministic TypeScript rules.

---

## 1. High-Level System Diagram

```mermaid
flowchart LR
    subgraph Client["Frontend on Vercel (React 18 + Vite + MUI)"]
        Chat["WhatsApp Customer Chat Simulator (/chat)"]
        Ops["11-View Ops Control Tower & Client SWR Cache"]
    end

    subgraph Backend["Backend on Render (Node.js + Express + Socket.IO)"]
        Routes["REST API & /api/eval/*"]
        Socket["Socket.IO Realtime Gateway"]
        Sync["TMS Poller & Reconciler"]
        Agent["LangGraph Agent (EN / HI / HINGLISH / TA)"]
        PII["PII Masker & Redacting Logger"]
        Rules["Deterministic Validators & Brand Policy Gate"]
        Writeback["Idempotent Write-Back Engine"]
    end

    subgraph Data["Managed Storage & Cache"]
        Neon[("Neon PostgreSQL\nPrisma ORM (14 Models)")]
        Redis[("Upstash Redis (TLS / REST)\n30 RPM Limiter, Locks, L2 Cache")]
    end

    subgraph External["External APIs"]
        TMS["Dellivery TMS Sandbox\n(30 RPM, intermittent 5xx)"]
        LLM["Groq LLM\n(openai/gpt-oss-120b)"]
    end

    Chat <-->|HTTPS + WebSockets| Routes
    Ops <-->|HTTPS + WebSockets| Routes
    Routes <--> Socket
    Routes --> Agent
    Agent --> PII
    PII -->|Masked prompt only| LLM
    Agent --> Rules
    Rules --> Writeback
    Writeback -->|Idempotency-Key + Retry| TMS
    Sync -->|30 RPM paced GET| TMS
    Writeback --> Redis
    Sync --> Redis
    Routes --> Redis
    Routes --> Neon
    Writeback --> Neon
    Sync --> Neon
```

---

## 2. Agent & Write-Back Execution Flow

```mermaid
sequenceDiagram
    participant C as Customer / Eval Caller
    participant S as ConversationService
    participant P as PII Masker
    participant AI as LangGraph + Groq / Rules
    participant R as Upstash Redis
    participant T as Dellivery TMS Sandbox
    participant DB as Neon PostgreSQL

    C->>S: Send message (EN / HI / HINGLISH / TA)
    S->>P: Mask names, 10-digit phones, emails, street lines
    P->>AI: Masked prompt + conversation state
    AI-->>S: Structured intent, entities, draft reply
    S->>S: Deterministic checks (IST date today..+3, non-Sunday, slot, BrandConfig, STOP)
    alt Address change with new pincode
        S->>R: Check cached pincode serviceability
        R-->>S: Cache miss -> query TMS
        S->>T: GET /v1/pincodes/{pincode}
    end
    alt Two-step confirmation received
        S->>R: Acquire AWB lock (lock:tms-write:{awb})
        S->>T: POST /v1/shipments/{awb}/{action} + Idempotency-Key
        opt 5xx / timeout / uncertain response
            S->>T: GET /v1/shipments/{awb} (read-after-write reconciliation)
        end
        S->>DB: Persist TMSWriteback (CONFIRMED), RecoveryOutcome, ShipmentTimeline
    end
    S-->>C: Return localized reply only after DB/TMS state settles
```

---

## 3. Data Model (Neon PostgreSQL + Prisma — 14 Models)

Schema source: [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma).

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
    SystemSetting {
        string key PK
        json valueJson
    }
```

| Model | Purpose | Key Constraints & Indexes |
|---|---|---|
| `Brand` | D2C brand master | `@unique name`, `@unique slug` |
| `BrandConfig` | Per-brand recovery rules, allowed slots, tone, ops contact | `@unique brandId` |
| `Shipment` | Canonical shipment state, masked PII display, phone SHA-256 hash | `@unique awb`, `(brandId, status)`, `(addressPincode)`, `(optedOut)` |
| `NDR` | Non-delivery report events & resolution state | `@unique ndrId`, `(awb)`, `(reasonCode)`, `(resolutionStatus)`, `(attemptedAt)` |
| `Conversation` | Customer / eval / WhatsApp simulator chat sessions | `(shipmentId, status)`, `(ndrId)`, `(detectedLanguage)`, `(startedAt)` |
| `Message` | Raw & masked message history, detected language, intent, entities | `(conversationId, createdAt)` |
| `RecoveryOutcome` | Normalized recovery outcomes & estimated INR savings | `@unique ndrId`, `@unique conversationId`, `(outcome, confirmedAt)` |
| `ShipmentTimeline` | Merged TMS, AI, Ops, and System lifecycle events | `@unique([shipmentId, externalEventHash])`, `(shipmentId, occurredAt)` |
| `TMSWriteback` | Idempotent write log (`PENDING`/`SENT`/`UNCERTAIN`/`CONFIRMED`/`FAILED`) | `@unique operationId`, `@unique idempotencyKey`, `(shipmentId, status)` |
| `Reminder` | Single permitted reminder tracking (max 1 enforced at DB layer) | `@unique([conversationId, attemptNumber])`, `(status, scheduledFor)` |
| `OptOut` | Global `STOP` opt-out registry blocking future outreach | `@unique phoneHash`, `@unique shipmentId`, `(awb)` |
| `HumanTakeover` | Ops escalation queue, operator assignment, resolution notes | `(conversationId, status)`, `(status, takenOverAt)` |
| `AgentExecution` | Masked LLM prompt audit, token counts, USD/INR cost, latency | `(conversationId, createdAt)`, `(provider, success)` |
| `SystemSetting` | Runtime preferences, INR cost model, and persisted eval summaries | `@id key` |

### Privacy & Integrity Invariants in Storage
- **PII Masking Before LLM & Logs:** `backend/src/ai/piiMasker.ts` strips customer names, 10-digit Indian phone numbers, emails, and street lines (`[CUSTOMER_NAME]`, `[PHONE]`, `[EMAIL]`, `[ADDRESS_LINE]`) before third-party LLM calls or `AgentExecution` audit logs. `backend/src/utils/logger.ts` redacts `api_key`, `tms_api_key`, `Authorization`, `phone`, and `address.line1`.
- **Phone Hashing:** Customer phones are SHA-256 hashed with `PII_HASH_SALT` (`customerPhoneHash`, `OptOut.phoneHash`) for deterministic opt-out lookups without exposing raw numbers in ops responses.
- **No Duplicate Reschedules / Reminders:** `TMSWriteback.idempotencyKey`, `RecoveryOutcome.ndrId`, and `Reminder(conversationId, attemptNumber)` uniqueness prevent duplicate courier dispatches and spam.

---

## 4. Key Architectural Trade-offs

| Decision | Alternative Considered | Why Chosen & Trade-offs |
|---|---|---|
| **Deterministic TypeScript Rule Gate + LangGraph/Groq** | Unconstrained LLM tool-calling directly against TMS endpoints | LLMs can hallucinate dates (e.g., Sundays or `> +3` days), skip pincode checks, or promise discounts. Keeping Groq strictly for NLU/reply JSON while enforcing dates, slots, pincode serviceability, `STOP`, and 2-step confirmation in deterministic TypeScript guarantees policy safety and brings average cost down to **₹0.41 / rescued shipment** in deterministic-first mode. Trade-off: requires maintaining explicit intent/entity schemas alongside prompt logic. |
| **Idempotent Write-Back + Read-After-Write Reconciliation** | Simple HTTP retry on `5xx` / timeout | The TMS sandbox drops responses and throws transient `5xx` errors while penalizing duplicate re-attempts. Acquiring a per-AWB Redis lock (`lock:tms-write:{awb}`), sending a deterministic `Idempotency-Key`, and verifying state via `GET /v1/shipments/{awb}` prevents double-booking at the cost of 1 extra read call on uncertain writes. |
| **TMS Polling + Webhook Receiver + Local Simulation Fallback** | Relying solely on TMS webhooks or failing hard without a live key | Per ops discovery, TMS webhooks can drop events; polling (`GET /v1/ndr`) stays authoritative while `/api/webhooks/tms` remains supported. When `TMS_API_KEY` is omitted, `WritebackService` transparently simulates local reconciled writes so the control tower and seeded 2,000-NDR demo stay usable without credentials. |
| **Upstash Redis (TLS/REST) with Automatic In-Memory Fallback** | Mandatory Redis cluster or purely local state | Redis coordinates distributed 30 RPM rate limiting, AWB locks, pincode caching (24h TTL), and L2 API cache across workers, while automatic in-memory fallback lets local dev, CI, and evaluation scripts run cleanly without Redis provisioned. Trade-off: multi-instance deployments share locks/rate limits only when Redis is configured. |
| **Single-SQL CTE Aggregations + L1/L2 Cache** | Multiple Prisma ORM queries per dashboard card | Neon serverless Postgres adds round-trip latency per query. Consolidating dashboard KPIs, analytics trends, and slim list projections into single-round-trip parameterized SQL CTEs plus write-invalidated L1/L2 caching cuts page load latency and Neon compute usage. Trade-off: raw SQL CTEs must be kept aligned with Prisma schema migrations. |
| **Split Deployment: Vercel (SPA) + Render (Persistent Node + Socket.IO)** | Deploying Express inside Vercel Serverless Functions | Vercel Serverless cannot maintain stateful Socket.IO WebSocket connections, in-memory L1 cache warmup, or background polling intervals. Splitting static React/Vite onto Vercel (`frontend/vercel.json` SPA rewrites) and Express + Socket.IO onto Render keeps realtime updates reliable on free tiers (trade-off: Render free tier sleeps after 15 min idle without an external `/ping` monitor). |

---

## 5. Additional Documentation

- [Discovery & Pilot Constraints](docs/discovery.md)
- [Dataset Analysis](docs/dataset-analysis.md)
- [Data Dictionary](docs/data-dictionary.md)
- [Database Design](docs/database.md)
- [API Specification](docs/api.md)
- [AI Architecture, Guardrails & Cost Analysis](docs/ai-usage.md)
