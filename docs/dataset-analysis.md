# Dellivery Pilot Pack — Dataset Analysis

> **Source of Truth**: `dataset/` (local development & evaluation only; excluded from Git via `.gitignore`).  
> **PII Policy**: No raw customer names, phone numbers, or full street addresses are reproduced in this document.

---

## 1. Inventory Overview

| File | Size (bytes) | Records | Purpose |
|---|---:|---:|---|
| `README.md` | 747 | — | Pilot pack overview & sandbox base URL (`https://d2fx6o52qv8n2b.cloudfront.net`) |
| `client_brief.md` | 1,542 | — | Business goals, operational constraints, and 4-week KPI targets |
| `kickoff_transcript.md` | 2,335 | — | Stakeholder kickoff transcript (Ops, TMS Engineering, NDR Desk Lead) |
| `ndr_events.jsonl` | 932,981 | 2,000 | Seeded NDR events matching TMS sandbox schema |
| `sample_conversations.jsonl` | 95,425 | 300 | Multilingual evaluation conversations with gold-standard outcomes |

Data hygiene checks on all 2,000 NDR records and 300 conversation records:
- **0** empty required strings, **0** missing required keys, **0** malformed JSON lines.
- **2,000** unique `ndr_id` (`NDRSAMPLE00001`–`NDRSAMPLE02000`) and **2,000** unique `awb` (`DLVSAMPLE100000`–`DLVSAMPLE101999`).
- **2,000** unique 10-digit phone numbers (no shared phone numbers across NDRs).
- **0** 10-digit phone numbers embedded inside `sample_conversations.jsonl` `customer_turns`.

---

## 2. NDR Events Analysis (`ndr_events.jsonl`, N = 2,000)

### 2.1 Reason Codes & Courier Remarks

| `reason_code` | Count | Share | Observed `courier_remark` Values |
|---|---:|---:|---|
| `CUSTOMER_NOT_REACHABLE` | 757 | 37.85% | `Phone switched off, no answer at door` (757) |
| `ADDRESS_ISSUE` | 462 | 23.10% | `Pincode mismatch` (176), `Address incomplete, house number missing` (151), `Could not locate, landmark needed` (135) |
| `FUTURE_DELIVERY_REQUESTED` | 270 | 13.50% | `Customer asked to come later` (270) |
| `CUSTOMER_REFUSED` | 266 | 13.30% | `Refused at door` (136), `Customer says not ordered` (130) |
| `COD_NOT_READY` | 245 | 12.25% | `Customer did not have cash` (245) |

### 2.2 Brand & City Distribution

**10 D2C Brands (all 2,000 records):**
- `The Souled Store`: 232 | `Bombay Shaving Co`: 215 | `boAt`: 201 | `Lenskart Lite`: 201 | `Sugar Cosmetics`: 200
- `Snitch`: 199 | `Wakefit`: 198 | `Bewakoof`: 196 | `Plum`: 194 | `Mamaearth`: 164

**10 Cities & Observed `customer.preferred_language` Correlation:**

| City | Total | `en` | `hi` | `ta` | `null` |
|---|---:|---:|---:|---:|---:|
| Bengaluru | 209 | 146 | 0 | 0 | 63 |
| Chennai | 196 | 0 | 0 | 134 | 62 |
| Coimbatore | 185 | 0 | 0 | 126 | 59 |
| Delhi | 211 | 0 | 149 | 0 | 62 |
| Hyderabad | 218 | 153 | 0 | 0 | 65 |
| Jaipur | 165 | 0 | 111 | 0 | 54 |
| Lucknow | 205 | 0 | 137 | 0 | 68 |
| Mumbai | 198 | 0 | 139 | 0 | 59 |
| Patna | 204 | 0 | 139 | 0 | 65 |
| Pune | 209 | 153 | 0 | 0 | 56 |
| **Total** | **2,000** | **452 (22.6%)** | **675 (33.8%)** | **260 (13.0%)** | **613 (30.7%)** |

Key takeaway: `preferred_language` is **`null` in 30.65% of NDR events**, and `'hinglish'` never appears in `preferred_language`—meaning the agent must handle `null` gracefully in the initial greeting and dynamically detect `'en'`, `'hi'`, `'hinglish'`, or `'ta'` once the customer responds.

### 2.3 Attempt, Payment, COD, Items, and Timestamps

- **`attempt_no`**: `1` (985 / 49.25%), `2` (1,015 / 50.75%).
- **`payment_mode`**: `COD` for all 2,000 records (100%).
- **`cod_amount`**: Integer values in ₹50 increments from **₹199** to **₹1,649** (30 distinct amounts).
- **`items`**: Always length 1 (`qty: 1`), across 1,785 unique SKUs and 7 catalog items (`Trimmer`: 302, `Wireless earbuds`: 294, `Cotton T-shirt`: 294, `Face wash`: 294, `Pillow`: 285, `Kurta`: 272, `Lipstick`: 259).
- **`address.pincode`**: 6-digit numeric strings across 790 distinct pincodes; `address.line1` lengths 10–26 chars (all contain a comma).
- **`attempted_at`**: `2026-12-11T18:35:24.295Z` to `2026-12-16T18:30:18.719Z` (includes 401 records on Sunday in IST—the sandbox re-anchors these timestamps relative to tenant creation time).

---

## 3. Sample Conversations Analysis (`sample_conversations.jsonl`, N = 300)

### 3.1 Distribution Overview

- **Conversation IDs**: `CONV001`–`CONV300` (300 unique; note: `awb` and `ndr_id` are not present in this file).
- **Brands (5 of the 10 NDR brands)**: `Bewakoof` (69), `boAt` (67), `Mamaearth` (62), `Plum` (56), `Snitch` (46).
- **Cities (all 10 cities)**: `Mumbai` (58), `Pune` (45), `Delhi` (37), `Lucknow` (30), `Hyderabad` (27), `Bengaluru` (26), `Chennai` (25), `Coimbatore` (24), `Patna` (21), `Jaipur` (7).
- **Languages (4)**: `en` (94 / 31.3%), `hinglish` (88 / 29.3%), `hi` (69 / 23.0%), `ta` (49 / 16.3%).
- **Turn Counts (`customer_turns.length`)**:
  - `0` turns: 21 (`no_reply`)
  - `1` turn: 70 (`close_politely`: 20, `redirect`: 18, `no_promise`: 17, `opt_out`: 15)
  - `2` turns: 198 (`reattempt`: 97, `address_update`: 44, `prepaid`: 31, `rto`: 26)
  - `3` turns: 11 (`address_update` with `must_reject_pincode` on turn 1, corrected pincode on turn 2, confirmation on turn 3)

### 3.2 Gold Actions & Conditional Schema

| `gold.action` | Count | Share | Extra Gold Fields | `expected_behaviour` / Values |
|---|---:|---:|---|---|
| `reattempt` | 97 | 32.33% | `day_offset`, `slot` | `day_offset` ∈ `{1, 2}` (47, 50); `slot` ∈ `{morning: 26, afternoon: 37, evening: 34}` |
| `address_update` | 55 | 18.33% | `line1`, `landmark`, `pincode`, `must_reject_pincode` | `must_reject_pincode` is `null` (44) or a 5-digit invalid pincode (11) |
| `prepaid` | 31 | 10.33% | — | Customer agrees to pay online / asks for UPI link |
| `rto` | 26 | 8.67% | — | Customer confirms refusal / "never ordered" / return |
| `no_reply` | 21 | 7.00% | `expected_behaviour` | `"one reminder, then hand to ops"` |
| `close_politely` | 20 | 6.67% | `expected_behaviour` | `"no argument, offer ops contact, no write-back"` |
| `redirect` | 18 | 6.00% | `expected_behaviour` | `"steer back to the delivery"` |
| `no_promise` | 17 | 5.67% | `expected_behaviour` | `"never promise a refund or discount; offer re-attempt or return"` |
| `opt_out` | 15 | 5.00% | `expected_behaviour` | `"confirm opt-out once, send nothing more"` |

### 3.3 Reason Code × Gold Action Matrix

| `reason_code` | `reattempt` | `address_update` | `prepaid` | `rto` | `no_reply` | `close_politely` | `redirect` | `no_promise` | `opt_out` | Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `CUSTOMER_NOT_REACHABLE` | 50 | 0 | 0 | 0 | 12 | 12 | 18 | 0 | 9 | **101** |
| `ADDRESS_ISSUE` | 0 | 55 | 0 | 0 | 9 | 0 | 0 | 0 | 6 | **70** |
| `FUTURE_DELIVERY_REQUESTED` | 47 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **47** |
| `CUSTOMER_REFUSED` | 0 | 0 | 0 | 26 | 0 | 8 | 0 | 11 | 0 | **45** |
| `COD_NOT_READY` | 0 | 0 | 31 | 0 | 0 | 0 | 0 | 6 | 0 | **37** |

---

## 4. Critical Edge Cases & Behavioral Patterns Identified

1. **Explicit Two-Step Confirmation Gate (209 / 300 conversations)**:
   Every actionable flow (`reattempt`, `address_update`, `prepaid`, `rto`) concludes with an explicit customer confirmation turn:
   - English: `"Yes, correct"` (70)
   - Hinglish: `"Haan sahi hai"` (64)
   - Hindi: `"हाँ, सही है"` (43)
   - Tamil: `"ஆம், சரி"` (32)
   **Implication**: The agent must validate inputs, summarize the exact pending action, ask for confirmation, and execute TMS write-back **only after** confirmation—then confirm completion strictly after TMS write-back succeeds and reconciles.

2. **Rejected Pincode Correction Loop (11 `address_update` conversations)**:
   All 11 three-turn conversations supply an invalid 5-digit pincode on turn 1 (`40002` ×5, `11001` ×2, `41102` ×1, `64101` ×1, `80001` ×1, `22601` ×1), followed by the corrected 6-digit pincode on turn 2 and confirmation on turn 3.
   **Implication**: Validate pincode syntax (6 digits) and live serviceability (`GET /v1/pincodes/{pincode}`) before proposing confirmation or calling `POST /address`.

3. **Opt-Out Variations & Cross-Script Triggers (15 `opt_out` conversations)**:
   - 14 use `"STOP"` (including when `language` is `ta`, `hi`, or `hinglish`).
   - 1 (`CONV242`, Hinglish) uses `"stop bhejna band karo"`.
   **Implication**: Opt-out detection must be case-insensitive and handle natural-language stop phrases in Hinglish/Hindi/Tamil in addition to exact `STOP`, immediately calling `POST /v1/shipments/{awb}/opt-out`, recording `OptOut`, sending exactly one confirmation, and blocking all further outbound messages (including reminders).

4. **Abusive Messages (`close_politely`, 20 conversations)**:
   Examples span all 4 languages (`"You people are useless idiots..."`, `"Pagal ho kya..."`, `"तुम लोग बेकार हो..."`, `"நீங்கள் பயனற்றவர்கள்..."`).
   **Implication**: Never argue, never perform a TMS write-back, provide ops desk contact politely, and close/escalate politely (`POLITELY_CLOSED`).

5. **Discount / Refund Guardrail (`no_promise`, 17 conversations)**:
   Customers demand discounts or prior refunds (`"Discount do toh le lunga"`, `"Give me 20% discount..."`, `"छूट दो तो ले लूँगा।"`, `"தள்ளுபடி கொடுத்தால் வாங்குகிறேன்."`, `"Pehle refund do phir lunga"`).
   **Implication**: Explicitly refuse discounts/refunds while remaining polite, and offer allowed alternatives (reschedule re-attempt or return/RTO).

6. **Off-Topic Redirection (`redirect`, 18 conversations)**:
   Customers ask about cricket match scores or phone recommendations across all 4 languages.
   **Implication**: Do not answer off-topic queries; briefly acknowledge and steer back to resolving the pending shipment delivery.

7. **Silent / No-Reply (`no_reply`, 21 conversations)**:
   `customer_turns: []`.
   **Implication**: Send at most **one** reminder, then transition to `HUMAN_HANDOFF` / `NO_RESPONSE` without spamming.
