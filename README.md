# Dellivery AI — Multilingual NDR Recovery Platform

Enterprise AI-powered Non-Delivery Report (NDR) recovery platform built for D2C logistics operations. It automatically engages Cash-on-Delivery (COD) customers across **English, Hindi, Hinglish, and Tamil**, resolves delivery failures via WhatsApp-style and enterprise recovery chat with deterministic business rules and strict PII/safety guardrails, executes idempotent Transport Management System (TMS) write-backs with read-after-write reconciliation, and equips ops teams with a single-screen real-time control tower.

---

## Live Deployment & Test Access

- **Live Control Tower (Vercel):** https://dellivery-ai-ndr-recovery.vercel.app
- **Live Backend API (Render):** https://dellivery-ai-ndr-recovery.onrender.com (`/ping`, `/health`)
- **Test Logins / Auth:** **No login or credentials required** — the Ops Control Tower and Customer Chat Simulator open directly in any browser (including Incognito).
- **Quick Ways to Test Live:**
  1. **Operations Overview (`/`):** View live KPIs, failure reason breakdown, recovery outcomes, and `2,000` seeded pilot NDR shipments across 10 D2C brands (e.g., sample AWB `DLVSAMPLE100000`).
  2. **WhatsApp Customer Chat Simulator (`/chat`):** Select any AWB, start a conversation, and test multilingual flows using the built-in quick presets (`STOP` opt-out, invalid pincode, Hinglish reschedule, Hindi prepaid UPI).
  3. **Human Takeover & Conversations (`/conversations`, `/takeover`):** Inspect masked PII transcripts, audit logs, and jump in as an ops agent.
  4. **AI Evaluation Harness (`/evaluation`):** Inspect the 300-conversation evaluation metrics or trigger a live evaluation run.

---

## Feature Status

| Capability | Status | Notes / Runtime Mode |
|---|---|---|
| **Multilingual Recovery Chat (`EN`, `HI`, `HINGLISH`, `TA`)** | Implemented & Live | Hybrid LangGraph + Groq (`openai/gpt-oss-120b`) with deterministic NLU fallback |
| **Deterministic Rules & Guardrails** | Implemented & Live | Enforces IST `today..+3` non-Sunday dates, slots, `STOP` opt-out, abuse de-escalation, zero discount/refund promises, max 1 reminder |
| **PII Masking & Logger Redaction** | Implemented & Live | Masks names, phones, emails, and street lines before LLM calls and in audit logs |
| **Idempotent TMS Write-Back & Reconciler** | Implemented & Live | Uses Redis AWB lock + `Idempotency-Key` + `GET /v1/shipments/{awb}` verification; runs in transparent local simulation when `TMS_API_KEY` is unset |
| **External Evaluation API (`/api/eval/*`)** | Implemented & Live | Accepts caller-supplied `tms_api_key` (`ENABLE_EVAL_ENDPOINTS=true`) |
| **12-View Ops Control Tower + Socket.IO** | Implemented & Live | Overview, Shipments, NDRs, Conversations, Timeline, Takeover, Analytics, Brand Config, AI Eval, Settings, WhatsApp Simulator |
| **300-Conversation Evaluation CLI & UI** | Implemented & Live | Verified `183 / 300` rescued shipments at `₹0.41` cost per rescue in deterministic-first mode |
| **Live TMS Background Poller** | Optional / Configurable | Disabled by default (`TMS_POLL_ENABLED=false`); enable with a tenant `TMS_API_KEY` |
| **Upstash Redis Rate Limiter & L2 Cache** | Implemented & Live | Connects over TLS/REST when configured; falls back automatically to in-memory |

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
  - Synchronized over **Socket.IO** with route-level code splitting, client SWR caching, and single-round-trip SQL CTE aggregations.
  - Includes Operations Overview, Shipment Management, NDR Queue & Triage, Customer Conversations, Shipment Timeline, Human Takeover Queue, Recovery Analytics, Brand Configuration, AI Evaluation Harness, System Settings, and WhatsApp Customer Chat Simulator (`/chat`).
- **PII Masking & Evaluation Readiness**:
  - Masks customer names, phones, emails, and street lines before third-party LLM prompts and logs.
  - Exposes mandatory `POST /api/eval/conversations` and `POST /api/eval/conversations/:id/messages` endpoints behind `ENABLE_EVAL_ENDPOINTS`.

---

## Architecture Diagram

Full architecture details, 14-model ER schema, and engineering trade-offs are documented in [ARCHITECTURE.md](ARCHITECTURE.md).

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

- **Frontend**: React 18, Vite 6, TypeScript, Material UI, Custom CSS, Axios, React Router, Socket.IO Client, Recharts (deployed on **Vercel**)
- **Backend**: Node.js, Express.js, Compression, Helmet, TypeScript, Prisma ORM, Socket.IO, Zod, LangGraph, Groq (`openai/gpt-oss-120b`) provider abstraction (deployed on **Render**)
- **Data & Cache**: Neon PostgreSQL, Upstash Redis (`ioredis` TLS + `@upstash/redis` REST fallback)

---

## AI Usage Log

Full runtime cost & guardrail breakdown: [docs/ai-usage.md](docs/ai-usage.md).

### 1. Runtime AI & Evaluation Benchmark (In-App)
- **Model & Provider:** Groq (`openai/gpt-oss-120b`) behind a PII-masking boundary (`backend/src/ai/piiMasker.ts`), paired with deterministic TypeScript NLU and business-rule validators (`backend/src/ai/rules.ts`, `backend/src/ai/graph.ts`).
- **Measured 300-Conversation Evaluation (`npm run eval`):**
  - **Rescued Shipments:** `183 / 300` (`reattempt`: 97, `address_update`: 55, `prepaid`: 31)
  - **Messaging Cost:** `₹0.25` per conversation (`₹75.00` total)
  - **Deterministic-First LLM Cost:** `₹0.00` on structured turns (~`₹0.02–₹0.04`/turn when Groq handles ambiguous phrasing using `$0.33 / 1M` input & `$0.71 / 1M` output reference rates at `₹85 / USD`)
  - **Cost per Rescued Shipment:** **`₹0.41`** (well under the `₹10` target ceiling) | **Estimated RTO Savings:** `₹32,025` (`₹175` / rescued shipment)

### 2. AI Coding Tools Used During Development
| Task Area | How AI Was Used | Human Verification & Ownership |
|---|---|---|
| **Architecture & Schema Planning** | Drafted Prisma 14-model relational layout, TMS fault-tolerance boundaries, and API contracts | Reviewed all constraints against `dataset/client_brief.md` and `kickoff_transcript.md`; verified `prisma db push` and `seed.ts` against Neon |
| **Multilingual Rules & Guardrails** | Accelerated regex/pattern rules and reply templates across EN, HI, Hinglish, and TA | Audited PII masking (`piiMasker.ts`), date/Sunday validation (`dateIst.ts`), and 2-step confirmation gates via 300-conversation eval harness |
| **Frontend UI & Performance** | Generated MUI/Recharts views, SWR client cache, and Socket.IO hooks | Tested build (`tsc -b && vite build`), single-viewport layouts, and live Vercel↔Render CORS/WebSocket connectivity |
| **Deployment & Debugging** | Added `frontend/vercel.json` SPA rewrites, `/ping` probe, and diagnosed Render CORS env config | Executed `prisma:generate`, `prisma:push`, `prisma:seed`, and verified live `/health` and production UI |

---

## Setup Instructions

### 1. Prerequisites
- Node.js >= 20
- A **Neon PostgreSQL** database (`DATABASE_URL` pooled + `DIRECT_URL` direct)
- An **Upstash Redis** instance (`REDIS_URL` TLS or `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, with automatic in-memory fallback when omitted)
- Optional: `GROQ_API_KEY` (falls back seamlessly to deterministic multilingual NLU if unset)
- Optional: `TMS_API_KEY` (write-backs simulate locally if unset; `/api/eval/*` accepts `tms_api_key` per request)

### 2. Install Dependencies
```bash
npm run install:all
```

### 3. Environment Variables

Copy [`backend/.env.example`](backend/.env.example) to `backend/.env` and [`frontend/.env.example`](frontend/.env.example) to `frontend/.env`:

#### Backend (`backend/.env`)
| Variable | Description |
|---|---|
| `PORT` | Backend HTTP port (default `4000`) |
| `NODE_ENV` | Runtime environment (`development` / `production`) |
| `FRONTEND_URL` | Allowed CORS origin(s), comma-separated, e.g. `https://dellivery-ai-ndr-recovery.vercel.app,http://localhost:5173` |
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
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [docs/discovery.md](docs/discovery.md)
- [docs/dataset-analysis.md](docs/dataset-analysis.md)
- [docs/data-dictionary.md](docs/data-dictionary.md)
- [docs/architecture.md](docs/architecture.md)
- [docs/database.md](docs/database.md)
- [docs/ai-usage.md](docs/ai-usage.md)
