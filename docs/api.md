# Backend API Specification

Base prefix: `/api` (plus `/health` root health probe).

---

## 1. Health & System

| Method | Path | Body / Query | Description |
|---|---|---|---|
| `GET` | `/ping` | — | Lightweight keep-alive probe (does not query Neon/Redis) |
| `GET` | `/health` | — | Live DB (Neon), Redis (Upstash), and AI provider health |
| `GET` | `/api/settings` | — | Non-secret settings, AI provider/model, PII salt flag, INR cost model, rate-limit status |
| `PATCH` | `/api/settings` | `{ costModel?, runtimePreferences? }` | Update runtime preferences and cost assumptions |
| `POST` | `/api/settings/test` | `{ service?: "db" \| "redis" \| "ai" \| "all" }` | Run live infrastructure connection checks and return latency telemetry |

---

## 2. Operations Dashboard & Analytics

| Method | Path | Query | Description |
|---|---|---|---|
| `GET` | `/api/dashboard/metrics` | — | Single-SQL aggregated KPIs: shipments, NDRs, contacted, resolved, rescued, RTO confirmed, rescue %, avg resolve time, pending takeovers, savings & cost/rescue |
| `GET` | `/api/analytics/recovery` | `days` | Single-SQL CTE analytics: outcomes breakdown, daily recovery/contact/RTO `dailyTrend`, reason-code distribution, language distribution, brand stats, and recent shipments |

---

## 3. Shipments, NDRs & TMS Sync

| Method | Path | Query / Body | Description |
|---|---|---|---|
| `GET` | `/api/shipments` | `awb`, `brand`, `reasonCode`, `status`, `language`, `from`, `to`, `page`, `limit` | Paginated filtered shipment list (slim projection via single-round-trip SQL CTE) |
| `GET` | `/api/shipments/:awb` | — | Shipment detail, NDRs, conversations, recovery outcome, writebacks, and opt-out record |
| `GET` | `/api/shipments/:awb/timeline` | — | Merged chronological timeline + writebacks + masked customer metadata, language, `recoveryAction`, and `aiCostInr` |
| `POST` | `/api/shipments/:awb/reconcile` | `{ tmsApiKey? }` | Manually fetch live TMS state & reconcile local DB |
| `GET` | `/api/ndrs` | `reasonCode`, `status`, `brand`, `awb`, `search`, `days`, `page`, `limit` | Paginated NDR queue + global queue stats (`totalAll`, `pendingTriage`, `inProgress`, `resolved`, `escalated`) |
| `POST` | `/api/tms/sync` | `{ tenantApiKey?, maxPages?, datasetLimit? }` | Poll open NDRs from TMS sandbox (50/page) or sync local pilot pack |
| `POST` | `/api/webhooks/tms` | TMS webhook payload | Optional `ndr.created` webhook receiver |

---

## 4. Conversations & Customer Chat

| Method | Path | Query / Body | Description |
|---|---|---|---|
| `GET` | `/api/conversations` | `status`, `language`, `brand`, `reasonCode`, `search`, `days`, `page`, `limit` | Paginated conversations + `stats` (`totalAll`, `resolved`, `pending`, `aiHandledPct`) |
| `POST` | `/api/conversations/start` | `{ awb, tmsApiKey? }` | Start AI NDR recovery chat for an AWB |
| `GET` | `/api/conversations/:id` | — | Full conversation detail (messages, outcome, AI execution/PII audit, TMS writebacks, NDR metadata) |
| `POST` | `/api/conversations/:id/messages` | `{ text, senderType? }` | Send customer message or `HUMAN_AGENT` reply during takeover |
| `POST` | `/api/conversations/:id/reminder` | — | Trigger single permitted reminder (blocked if already sent or opted out) |

---

## 5. Human Takeover & Brand Configuration

| Method | Path | Query / Body | Description |
|---|---|---|---|
| `GET` | `/api/takeovers` | `status` | List pending/active/resolved human takeovers with masked phone & NDR reason |
| `POST` | `/api/conversations/:id/takeover` | `{ operatorName, reason }` | Pause AI and hand conversation to human operator |
| `POST` | `/api/conversations/:id/resolve-takeover` | `{ notes, outcome? }` | Complete/release human takeover |
| `GET` | `/api/brands` | — | List all brands with `BrandConfig` |
| `POST` | `/api/brands` | `{ name, opsContactInfo?, reminderDelayMinutes?, toneGuidelines? }` | Create a new D2C brand and default `BrandConfig` |
| `PATCH` | `/api/brands/:id/config` | `BrandConfig` fields | Update allowed actions, slots, reminder rules, ops contact, tone guidelines |

---

## 6. AI Evaluation & Mandatory Challenge Endpoints

### Evaluation Run & Harness API (Ops Console)
| Method | Path | Description |
|---|---|---|
| `GET` | `/api/eval/summary` | Returns `{ summary, history, progress }` (latest metrics + language breakdown, run history up to 10 runs, live progress) |
| `POST` | `/api/eval/run` | Execute 300-conversation (or sampled N via `{ limit }`) evaluation harness with real-time Socket.IO `eval:progress` events |

### Mandatory External Evaluation Contract
Enabled when `ENABLE_EVAL_ENDPOINTS=true` (no auth required when enabled).

#### `POST /api/eval/conversations`
Starts the recovery conversation for a given AWB using the supplied TMS API key.
- **Request**:
  ```json
  {
    "awb": "DLVXXXX100000",
    "tms_api_key": "tms_..."
  }
  ```
- **Response (`200`)**:
  ```json
  {
    "conversation_id": "cuid_...",
    "messages": [
      { "text": "..." }
    ]
  }
  ```

#### `POST /api/eval/conversations/:id/messages`
Processes one customer turn, runs PII-masked AI + deterministic validation + TMS write-back + reconciliation before responding, and returns all agent replies produced for that turn.
- **Request**:
  ```json
  {
    "text": "Main ghar pe nahi tha, parso subah theek hai"
  }
  ```
- **Response (`200`)**:
  ```json
  {
    "messages": [
      { "text": "..." }
    ]
  }
  ```
