import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().default(''),
  DIRECT_URL: z.string().default(''),
  REDIS_URL: z.string().default(''),
  UPSTASH_REDIS_REST_URL: z.string().default(''),
  UPSTASH_REDIS_REST_TOKEN: z.string().default(''),
  TMS_BASE_URL: z.string().url().default('https://d2fx6o52qv8n2b.cloudfront.net'),
  TMS_API_KEY: z.string().default(''),
  TMS_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  TMS_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(30),
  TMS_POLL_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  TMS_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(60000),
  AI_PROVIDER: z.enum(['groq', 'auto']).default('auto'),
  GROQ_API_KEY: z.string().default(''),
  GROQ_MODEL: z.string().default('openai/gpt-oss-120b'),
  ENABLE_EVAL_ENDPOINTS: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false'),
  PII_HASH_SALT: z.string().default('dellivery-pilot-local-salt'),
  USD_TO_INR_RATE: z.coerce.number().positive().default(85),
  DATASET_DIR: z.string().default('../dataset'),
});

export type AppEnv = z.infer<typeof envSchema>;

export const env: AppEnv = envSchema.parse(process.env);
