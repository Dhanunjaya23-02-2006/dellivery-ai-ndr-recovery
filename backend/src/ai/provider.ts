import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export const llmNluOutputSchema = z.object({
  language: z.enum(['en', 'hi', 'hinglish', 'ta']),
  intent: z.enum([
    'REATTEMPT',
    'ADDRESS_UPDATE',
    'PREPAID',
    'RTO',
    'CONFIRM',
    'DENY',
    'OPT_OUT',
    'ABUSE',
    'NO_PROMISE',
    'OFF_TOPIC',
    'PROVIDE_PINCODE',
    'PROVIDE_SLOT',
    'UNCLEAR',
  ]),
  day_offset: z.number().int().min(0).max(7).nullable().optional(),
  slot: z.enum(['morning', 'afternoon', 'evening']).nullable().optional(),
  pincode: z.string().nullable().optional(),
  landmark: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).default(0.85),
  reply: z.string().optional(),
});

export type LlmNluOutput = z.infer<typeof llmNluOutputSchema>;

export interface LlmCallResult {
  provider: 'groq' | 'deterministic';
  model: string;
  output: LlmNluOutput | null;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  costInr: number;
  latencyMs: number;
  errorMessage?: string;
}

export interface CostAssumptions {
  usdToInr: number;
  groqInputPer1MUsd: number;
  groqOutputPer1MUsd: number;
}

const DEFAULT_COST_ASSUMPTIONS: CostAssumptions = {
  usdToInr: env.USD_TO_INR_RATE,
  groqInputPer1MUsd: 0.33,
  groqOutputPer1MUsd: 0.71,
};

function computeCost(
  provider: 'groq' | 'deterministic',
  promptTokens: number,
  completionTokens: number,
  assumptions: CostAssumptions = DEFAULT_COST_ASSUMPTIONS
): { costUsd: number; costInr: number } {
  if (provider === 'deterministic') {
    return { costUsd: 0, costInr: 0 };
  }
  const costUsd =
    (promptTokens / 1_000_000) * assumptions.groqInputPer1MUsd +
    (completionTokens / 1_000_000) * assumptions.groqOutputPer1MUsd;
  const costInr = costUsd * assumptions.usdToInr;
  return { costUsd, costInr };
}

async function callGroq(systemPrompt: string, userPrompt: string): Promise<LlmCallResult> {
  const start = Date.now();
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.GROQ_MODEL,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(8000),
  });

  const latencyMs = Date.now() - start;
  if (!res.ok) {
    throw new Error(`Groq HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const text = data.choices?.[0]?.message?.content ?? '{}';
  const parsed = llmNluOutputSchema.parse(JSON.parse(text));
  const promptTokens = data.usage?.prompt_tokens ?? Math.ceil(userPrompt.length / 4);
  const completionTokens = data.usage?.completion_tokens ?? Math.ceil(text.length / 4);
  const { costUsd, costInr } = computeCost('groq', promptTokens, completionTokens);

  return {
    provider: 'groq',
    model: env.GROQ_MODEL,
    output: parsed,
    promptTokens,
    completionTokens,
    costUsd,
    costInr,
    latencyMs,
  };
}

export class AiProviderService {
  getConfiguredProvider(): 'groq' | 'deterministic' {
    if ((env.AI_PROVIDER === 'groq' || env.AI_PROVIDER === 'auto') && env.GROQ_API_KEY) {
      return 'groq';
    }
    return 'deterministic';
  }

  async classifyMaskedTurn(params: {
    systemPrompt: string;
    maskedUserPrompt: string;
  }): Promise<LlmCallResult> {
    const provider = this.getConfiguredProvider();
    if (provider === 'deterministic') {
      return {
        provider: 'deterministic',
        model: 'rule-nlu-v1',
        output: null,
        promptTokens: 0,
        completionTokens: 0,
        costUsd: 0,
        costInr: 0,
        latencyMs: 0,
      };
    }

    try {
      return await callGroq(params.systemPrompt, params.maskedUserPrompt);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn('Groq LLM provider call failed; falling back to deterministic NLU', {
        error: msg,
      });
      return {
        provider: 'deterministic',
        model: 'rule-nlu-v1',
        output: null,
        promptTokens: 0,
        completionTokens: 0,
        costUsd: 0,
        costInr: 0,
        latencyMs: 0,
        errorMessage: msg,
      };
    }
  }
}

export const aiProviderService = new AiProviderService();
