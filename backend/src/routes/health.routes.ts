import { Router } from 'express';
import { aiProviderService } from '../ai/provider.js';
import { env } from '../config/env.js';
import { checkDbHealth } from '../integrations/db/prisma.js';
import { redisService } from '../integrations/redis/client.js';

export const healthRouter = Router();

healthRouter.get('/ping', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'dellivery-ndr-api',
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get('/health', async (_req, res) => {
  const [db, redis] = await Promise.all([checkDbHealth(), redisService.healthCheck()]);
  res.status(200).json({
    ok: true,
    service: 'dellivery-ndr-api',
    timestamp: new Date().toISOString(),
    database: db,
    redis,
    aiProvider: aiProviderService.getConfiguredProvider(),
    evalEndpointsEnabled: env.ENABLE_EVAL_ENDPOINTS,
  });
});
