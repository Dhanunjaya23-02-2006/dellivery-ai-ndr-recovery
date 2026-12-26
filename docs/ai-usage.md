# AI Architecture, Guardrails & Unit Cost Analysis

## 1. Hybrid LangGraph + Deterministic Rules Design

The NDR recovery agent separates **natural language understanding/generation** from **business rule execution and TMS mutations**:

```text
[Customer Turn]
      │
      ▼
1. maskAndNormalize (piiMasker.ts)
   - Strips phone numbers, emails, saved customer names, saved address lines, and house/flat lines
   - Produces maskedPrompt logged to AgentExecution and passed to third-party LLM providers
      │
      ▼
2. analyzeTurn (rules.ts + provider.ts)
   - Detects language: English ('en'), Hindi Devanagari ('hi'), Hinglish ('hinglish'), Tamil ('ta')
   - Extracts deterministic safety triggers (STOP, abuse, discount/refund demand, off-topic)
   - Extracts structured entities locally (day_offset, date, slot, line1, landmark, pincode, rtoReason)
   - Invokes Groq (`openai/gpt-oss-120b`, JSON structured output) when configured for ambiguous free-form phrasing
      │
      ▼
3. validateAndDecide (rules.ts + TMS pincode check)
   - Deterministic date/IST window check (today..+3 days, zero Sundays)
   - Deterministic slot validation (morning | afternoon | evening) & BrandConfig check
   - Live pincode syntax + serviceability check (GET /v1/pincodes/{pincode})
   - Mandatory two-step explicit confirmation gate before any TMS mutation
      │
      ▼
4. generateReply / Confirmed Write-Back (graph.ts + writeback.service.ts)
   - Generates localized reply in customer's exact language
   - Never promises discounts, refunds, or delivery guarantees
   - Confirms TMS update ONLY after idempotent write + read-after-write reconciliation succeeds
```

---

## 2. PII Masking & Privacy Controls

Implemented in `backend/src/ai/piiMasker.ts` and `backend/src/utils/logger.ts`:
- Customer names, 10-digit Indian phone numbers, emails, and street lines are redacted into `[CUSTOMER_NAME]`, `[PHONE]`, `[EMAIL]`, `[SAVED_ADDRESS]`, `[ADDRESS_LINE]` prior to any third-party LLM call and prior to storing `AgentExecution.promptMasked`.
- Structured logger automatically scrubs `api_key`, `tms_api_key`, `Authorization` headers, `phone`, and `address.line1` across all log lines.

---

## 3. Cost Per Rescued Shipment Analysis & Assumptions

Measured across the 300-conversation evaluation harness (`backend/src/eval/runHarness.ts`):
- **Rescued Shipments**: **183 / 300** (`reattempt`: 97, `address_update`: 55, `prepaid`: 31).
- **Assumptions**:
  - `USD_TO_INR_RATE`: ₹85 / USD.
  - **Messaging Cost**: ₹0.25 per conversation (₹75.00 across 300 conversations).
  - **Groq `openai/gpt-oss-120b` Reference Pricing** (when `GROQ_API_KEY` is enabled for ambiguous NLU turns): \$0.33 / 1M input tokens, \$0.71 / 1M output tokens.
  - **RTO Freight Saved per Rescued Shipment**: ₹175 (midpoint of ₹150–₹200 two-way freight cost).
- **Measured Results (Deterministic-First Hybrid Mode)**:
  - Total LLM Token Cost: **₹0.00** (fast deterministic NLU resolved 100% of structured & safety patterns without external LLM calls; when LLM is invoked on ambiguous turns, average ~500 tokens/call adds ~₹0.02–₹0.04/turn).
  - Total Cost (300 conversations): **₹75.00**.
  - **Cost per Rescued Shipment**: **₹0.41** (well under the **₹10** stakeholder ceiling from `kickoff_transcript.md`).
  - **Estimated RTO Savings**: **₹32,025** (~**427x** cost-to-savings ratio).
