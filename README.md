# Dellivery AI — Multilingual NDR Recovery Platform

Enterprise AI-powered Non-Delivery Report (NDR) recovery platform built for D2C logistics operations. It automatically engages Cash-on-Delivery (COD) customers across **English, Hindi, Hinglish, and Tamil**, resolves delivery failures via WhatsApp-style and enterprise recovery chat with deterministic business rules and strict PII/safety guardrails, executes idempotent Transport Management System (TMS) write-backs with read-after-write reconciliation, and equips ops teams with a single-screen real-time control tower.

---

## Features

- **Multilingual AI Recovery Agent (LangGraph + Groq + Deterministic Rules)**:
  - Supports **English (`EN`)**, **Hindi (`HI`)**, **Hinglish (`HINGLISH`)**, and **Tamil (`TA`)**.
  - Resolves all 5 TMS NDR failure reasons (`CUSTOMER_NOT_REACHABLE`, `ADDRESS_ISSUE`, `FUTURE_DELIVERY_REQUESTED`, `CUSTOMER_REFUSED`, `COD_NOT_READY`).
  - Two-step customer confirmation gate before executing any TMS mutation (`REATTEMPT`, `ADDRESS_UPDATE`, `PREPAID_CONVERSION`, `RTO`, `OPT_OUT`).
  - Strict safety & compliance guardrails: **zero discount/refund/delivery-guarantee promises**, polite abuse de-escalation (`POLITELY_CLOSED`), off-topic redirection, **single-reminder limit** before ops handoff, and instant `STOP` opt-out enforcement.
- **Resilient TMS Sandbox Integration**:
  - **30 RPM** per-key rate limiting coordinated via **Upstash Redis** (with automatic in-memory fallback).
  - Exponential backoff + jitter on `5xx`, `429` (`Retry-After`), and timeouts.
  - Deterministic `Idempotency-Key` + per-AWB Redis locks + **read-after-write reconciliation** via `GET /v1/shipments/{awb}` so lost HTTP responses never create duplicate reschedules.
  - Cached pincode serviceability validation (`GET /v1/pincodes/{pincode}`).
- **Low-Latency Control Tower & 12 Single-Screen Views**:
  - All views fit cleanly inside a single viewport without outer desktop scrolling, synchronized over **Socket.IO**.
  - **Operations Overview**: 8 KPI sparkline cards, NDR Failure Reasons bar chart, Recovery Outcomes donut, time-range filter, and recent shipments table.
  - **Shipment Management**: Filterable by AWB, D2C brand, NDR reason, status, language, and date range, with CSV export and timeline/chat launchers.
  - **NDR Queue & Triage**: Search, reason/status/brand/date filters, queue KPI summary cards, and quick AI chat/reconciliation actions.
  - **Customer Conversations & NDR Recovery Chat**: Searchable thread queue (`EN`, `HI`, `HINGLISH`, `TA`) + enterprise clean conversation detail view with `Shipment Details`, `Quick Actions`, manual resolution modal, TMS write-back/PII audit logs, and ops takeover composer.
  - **Shipment Timeline**: Live searchable AWB picker on the left paired with a connected lifecycle event timeline, idempotent write-back modal, and recovery action/language/INR cost tiles on the right.
  - **Human Takeover Queue**: Priority/status/language/age/brand filters, masked customer rows, auto-assignment launcher (`Assign Next`), recovery guidelines, and playbook modal.
  - **Recovery Analytics**: 6 pastel KPI cards, Recovery Rate ring, real daily `Performance Trend` multi-line chart (`7D` / `30D` / `90D`), Language Distribution donut, Top NDR Reasons horizontal bars, Key Insights, and CSV report export.
  - **Brand Configuration**: Manage recovery permissions (`Allow Reattempt`, `Allow Address Update`, `Allow Prepaid UPI`, `Allow RTO`), split contact email/phone, reminder delay, communication tone/custom guidelines, and create new brands (`POST /api/brands`).
  - **AI Evaluation Harness**: Real-time Socket.IO evaluation progress (`eval:progress`), per-language accuracy breakdown, gold-standard action breakdown, persisted run history (`View Details`), and INR cost/ROI calculation across 300 dataset conversations.
  - **System Settings & Infrastructure**: Live health/latency diagnostic runner (`PostgreSQL`, `Redis`, `Groq AI`, `API Rate Limit`), TMS sandbox sync, activity logs, and runtime/cost configuration modals.
  - **WhatsApp Customer Chat Simulator**: Dedicated WhatsApp-style simulator (`/chat`) with quick multilingual test presets (`STOP` opt-out, 3-turn invalid pincode, Hinglish reschedule, Hindi prepaid UPI).
- **Performance & Caching Architecture**:
  - **Database & SQL Optimization**: Single-round-trip parameterized SQL CTE aggregations (`AnalyticsService`, `Shipments`, `NDRs`, `Conversations`), slim list projections omitting heavy `rawPayloadJson` blobs, and composite Neon PostgreSQL sort/status indexes.
  - **Backend Caching & Compression**: Write-invalidated L1 + optional Upstash Redis L2 read-through cache with single-flight request deduplication (`apiCache`), startup cache warmup, and gzip response compression (`compression`).
  - **Frontend Speed**: Route-level `React.lazy` code splitting + Vite `manualChunks`, client SWR cache + request deduplication (`clientCache`), Socket.IO automatic cache invalidation, and sidebar hover/idle route prefetching.
- **PII Masking & Evaluation Readiness**:
  - Masks customer names, phones, emails, and street lines before third-party LLM prompts and logs.
  - Exposes mandatory `POST /api/eval/conversations` and `POST /api/eval/conversations/:id/messages` endpoints behind `ENABLE_EVAL_ENDPOINTS`.

---

## Architecture Diagram

```mermaid
flowchart LR
    UI["React 18 + Vite + MUI + Recharts\n12-View Control Tower & Client SWR Cache"]
    API["Node.js + Express + Socket.IO\nGzip + L1/L2 Cache + SQL CTEs + /api/eval/*"]
    AI["LangGraph Agent + PII Masker\nGroq (openai/gpt-oss-120b) + Deterministic Rules"]
    WB["Idempotent Write-Back & Reconciler"]
    DB[("Neon PostgreSQL\nPrisma ORM (14 Models)")]
    Redis[("Upstash Redis (TLS / REST)\n30 RPM Limiter / Locks / L2 Cache")]
    TMS["Dellivery TMS Sandbox API"]

    UI <-->|REST + WebSockets| API
    API --> AI
    AI --> WB
    API --> DB
    WB --> Redis
    API --> Redis
    WB --> TMS
    API --> TMS
```

---

## Technology Stack

- **Frontend**: React 18, Vite 6, TypeScript, Material UI, Custom CSS, Axios, React Router, Socket.IO Client, Recharts
- **Backend**: Node.js, Express.js, Compression, Helmet, TypeScript, Prisma ORM, Socket.IO, Zod, LangGraph, Groq (`openai/gpt-oss-120b`) provider abstraction
- **Data & Cache**: Neon PostgreSQL, Upstash Redis (`ioredis` TLS + `@upstash/redis` REST fallback)

---

## Setup Instructions

### 1. Prerequisites
- Node.js >= 20
- A **Neon PostgreSQL** database (`DATABASE_URL` pooled + `DIRECT_URL` direct)
- An **Upstash Redis** instance (`REDIS_URL` TLS or `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, with automatic in-memory fallback when omitted)
- Optional: `GROQ_API_KEY` (falls back seamlessly to deterministic multilingual NLU if unset)

### 2. Install Dependencies
```bash
npm run install:all
```

### 3. Environment Variables

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`:

#### Backend (`backend/.env`)
| Variable | Description |
|---|---|
| `PORT` | Backend HTTP port (default `4000`) |
| `NODE_ENV` | Runtime environment (`development` / `production`) |
| `FRONTEND_URL` | Allowed CORS origin(s), e.g. `http://localhost:5173` |
| `DATABASE_URL` | Neon PostgreSQL pooled connection string |
| `DIRECT_URL` | Neon PostgreSQL direct connection string for Prisma |
| `REDIS_URL` | Upstash Redis TLS connection URL (`rediss://default:...@host:6379`) |
| `UPSTASH_REDIS_REST_URL` | Optional Upstash Redis REST URL fallback |
| `UPSTASH_REDIS_REST_TOKEN` | Optional Upstash Redis REST Token fallback |
| `TMS_BASE_URL` | Dellivery TMS base URL (`https://d2fx6o52qv8n2b.cloudfront.net`) |
| `TMS_API_KEY` | Optional default TMS tenant Bearer key |
| `TMS_TIMEOUT_MS` | HTTP request timeout in ms (default `8000`) |
| `TMS_RATE_LIMIT_PER_MIN` | Per-key rate limit ceiling (default `30`) |
| `TMS_POLL_ENABLED` | Enable background TMS NDR poller (`true` / `false`) |
| `TMS_POLL_INTERVAL_MS` | Background poller interval in ms (default `60000`) |
| `AI_PROVIDER` | `auto` or `groq` |
| `GROQ_API_KEY` | Optional Groq API key |
| `GROQ_MODEL` | Groq model identifier (default `openai/gpt-oss-120b`) |
| `ENABLE_EVAL_ENDPOINTS` | `true` to expose `/api/eval/conversations*` |
| `PII_HASH_SALT` | Secret salt for deterministic phone SHA-256 hashing |
| `USD_TO_INR_RATE` | Currency rate for AI token cost reporting (default `85`) |
| `DATASET_DIR` | Relative path to local pilot pack (default `../dataset`) |

#### Frontend (`frontend/.env`)
| Variable | Description |
|---|---|
| `VITE_API_BASE_URL` | Backend API base URL (default `http://localhost:4000`) |
| `VITE_SOCKET_URL` | Socket.IO server URL (default `http://localhost:4000`) |

### 4. Database Setup (Neon PostgreSQL + Prisma)
```bash
npm run prisma:generate
npm run prisma:push --prefix backend
npm run prisma:seed
```

### 5. Running Locally
```bash
# Terminal 1 — Backend API & Socket.IO
npm run dev:backend

# Terminal 2 — Frontend Vite Dev Server
npm run dev:frontend
```

Open `http://localhost:5173` in your browser.

### 6. Building for Production Locally
```bash
npm run build
```

### 7. Running the 300-Conversation AI Evaluation CLI
```bash
npm run eval
```

---

## API Documentation

Full endpoint specifications are available in [docs/api.md](docs/api.md).

Mandatory External Evaluation Endpoints (`ENABLE_EVAL_ENDPOINTS=true`):
- `POST /api/eval/conversations` — `{ "awb": "...", "tms_api_key": "..." }` -> `{ "conversation_id": "...", "messages": [{ "text": "..." }] }`
- `POST /api/eval/conversations/:id/messages` — `{ "text": "..." }` -> `{ "messages": [{ "text": "..." }] }`

Additional Documentation:
- [docs/discovery.md](docs/discovery.md)
- [docs/dataset-analysis.md](docs/dataset-analysis.md)
- [docs/data-dictionary.md](docs/data-dictionary.md)
- [docs/architecture.md](docs/architecture.md)
- [docs/database.md](docs/database.md)
- [docs/ai-usage.md](docs/ai-usage.md)
