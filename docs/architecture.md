# System Architecture — Dellivery AI NDR Recovery Platform

## 1. High-Level Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React + Vite + MUI)"]
        Chat["WhatsApp-Style Customer Chat"]
        Ops["11-Page Enterprise Ops Console"]
    end

    subgraph Backend["Backend API (Node.js + Express + TypeScript)"]
        Routes["REST API & /api/eval/*"]
        Socket["Socket.IO Realtime Gateway"]
        Sync["TMS Poller & Reconciliation Worker"]
        Agent["LangGraph Multilingual AI Agent"]
        Rules["Deterministic Business Rules & Validators"]
        PII["PII Masker & Redaction Logger"]
        Writeback["Idempotent TMS Write-Back Engine"]
    end

    subgraph Data["Managed Data & Cache"]
        Neon[("Neon PostgreSQL (Prisma ORM)")]
        Redis[("Upstash Redis (Rate Limit / Locks / Cache)")]
    end

    subgraph External["External Services"]
        TMS["Dellivery TMS Sandbox API (30 RPM, flaky 5xx)"]
        LLM["Groq LLM Provider Abstraction (openai/gpt-oss-120b)"]
    end

    Chat <-->|HTTP + Socket.IO| Routes
    Ops <-->|HTTP + Socket.IO| Routes
    Routes <--> Socket
    Routes --> Agent
    Agent --> PII
    PII --> LLM
    Agent --> Rules
    Rules --> Writeback
    Sync --> TMS
    Writeback --> TMS
    Writeback --> Redis
    Sync --> Redis
    Routes --> Neon
    Writeback --> Neon
    Sync --> Neon
```

---

## 2. Clean Folder Structure

```text
.
├── .gitignore
├── package.json                  # Workspace scripts (dev, build, eval)
├── dataset/                      # Pilot pack JSONL & briefs (gitignored, read-only)
├── docs/
│   ├── dataset-analysis.md
│   ├── discovery.md
│   ├── data-dictionary.md
│   ├── architecture.md
│   ├── database.md
│   ├── api.md
│   └── ai-usage.md
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env.example
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── seed.ts
│   └── src/
│       ├── index.ts              # Server bootstrap (HTTP + Socket.IO + optional poller)
│       ├── app.ts                # Express app factory
│       ├── config/
│       │   └── env.ts            # Zod-validated environment configuration
│       ├── types/
│       │   ├── dataset.ts        # Grounded NDR, Conversation & Gold schemas
│       │   └── tms.ts            # Grounded TMS request/response interfaces
│       ├── utils/
│       │   ├── logger.ts         # PII/API-key redacting structured logger
│       │   ├── crypto.ts         # Deterministic hashing for phones, keys & operations
│       │   └── dateIst.ts        # IST calendar helpers (today..+3 days, no Sunday)
│       ├── integrations/
│       │   ├── db/
│       │   │   └── prisma.ts     # PrismaClient singleton (Neon PostgreSQL)
│       │   ├── redis/
│       │   │   └── client.ts     # Upstash Redis client + safe in-memory fallback
│       │   └── tms/
│       │       ├── rateLimiter.ts# Distributed 30 RPM sliding-window limiter
│       │       ├── client.ts     # Exponential backoff + jitter, timeout, 429/5xx retry
│       │       └── reconciler.ts # Idempotent write-back + read-after-write verification
│       ├── ai/
│       │   ├── piiMasker.ts      # Masks customer names, phones, street lines before LLM
│       │   ├── provider.ts       # Groq (openai/gpt-oss-120b) + deterministic fallback & cost
│       │   ├── rules.ts          # Deterministic state transitions, slots, pincodes, safety
│       │   └── graph.ts          # LangGraph orchestration (detect -> classify -> extract -> reply)
│       ├── services/
│       │   ├── ndrSync.service.ts
│       │   ├── conversation.service.ts
│       │   ├── writeback.service.ts
│       │   ├── reminder.service.ts
│       │   ├── optOut.service.ts
│       │   ├── takeover.service.ts
│       │   ├── analytics.service.ts
│       │   └── eval.service.ts
│       ├── routes/
│       │   ├── health.routes.ts
│       │   ├── dashboard.routes.ts
│       │   ├── shipments.routes.ts
│       │   ├── ndrs.routes.ts
│       │   ├── conversations.routes.ts
│       │   ├── ops.routes.ts
│       │   └── eval.routes.ts
│       ├── eval/
│       │   └── runHarness.ts
│       └── realtime/
│           └── socket.ts
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── index.html
    ├── .env.example
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── theme/
        │   ├── muiTheme.ts
        │   └── custom.css
        ├── api/
        │   ├── client.ts
        │   └── endpoints.ts
        ├── hooks/
        │   └── useRealtimeSocket.ts
        ├── components/
        │   ├── AppLayout.tsx
        │   ├── KpiCard.tsx
        │   ├── StatusChip.tsx
        │   └── WhatsAppChatWidget.tsx
        └── pages/
            ├── OverviewDashboardPage.tsx
            ├── ShipmentsPage.tsx
            ├── NdrManagementPage.tsx
            ├── ConversationsPage.tsx
            ├── ConversationDetailPage.tsx
            ├── ShipmentTimelinePage.tsx
            ├── HumanTakeoverPage.tsx
            ├── RecoveryAnalyticsPage.tsx
            ├── BrandConfigPage.tsx
            ├── AiEvaluationPage.tsx
            ├── SystemSettingsPage.tsx
            └── CustomerChatPage.tsx
```

---

## 3. Core Architectural Invariants

1. **Zero LLM Direct TMS Execution**: The LangGraph/LLM layer only returns structured JSON (`language`, `intent`, `entities`, `replyText`). All validation (`date` in `today..today+3` IST, non-Sunday, `slot` enum, `GET /v1/pincodes/{pincode}` check, confirmation state, brand policy, opt-out check) and TMS API mutations run deterministically in TypeScript backend services.
2. **Idempotent Write-Back + Read-After-Write Reconciliation**:
   - Every logical operation generates `operationId` and deterministic `Idempotency-Key` (`op:{awb}:{actionType}:{payloadHash}`).
   - Upstash Redis lock (`lock:tms-write:{awb}`) serializes concurrent writes for the same AWB.
   - If TMS returns `5xx` or drops the connection/times out, the write-back retries with the exact same `Idempotency-Key` (exponential backoff + jitter). Before declaring failure or duplicate retry success, `GET /v1/shipments/{awb}` checks `timeline` and shipment fields (`status`, `next_attempt`, `address`, `payment_mode`, `opted_out`) to reconcile actual TMS state.
   - The agent **never** tells the customer an update succeeded until `TMSWriteback.status === 'CONFIRMED'`.
3. **Strict PII Protection**:
   - `piiMasker.ts` strips customer names, 10-digit phones, and street lines (`line1`) before any prompt reaches Groq.
   - Logger redacts `phone`, `address.line1`, `Authorization`, `api_key`, `tms_api_key`, and tokens.
   - Ops dashboard DTOs return masked customer names/phones by default.
4. **Opt-Out & Single-Reminder Compliance**:
   - Detecting `STOP` or natural opt-out triggers immediate `POST /v1/shipments/{awb}/opt-out`, creates `OptOut` record, cancels pending `Reminder` records, sends one confirmation, and enforces a pre-send guard blocking all future automated messages.
   - Unanswered conversations allow at most **one** `Reminder` record (`@@unique([conversationId, attemptNumber])` enforced in PostgreSQL) before handing off to ops (`HUMAN_HANDOFF` / `NO_RESPONSE`).
