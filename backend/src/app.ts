import compression from 'compression';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { TmsApiError } from './integrations/tms/client.js';
import { conversationsRouter } from './routes/conversations.routes.js';
import { dashboardRouter } from './routes/dashboard.routes.js';
import { evalRouter } from './routes/eval.routes.js';
import { healthRouter } from './routes/health.routes.js';
import { ndrsRouter } from './routes/ndrs.routes.js';
import { opsRouter } from './routes/ops.routes.js';
import { shipmentsRouter } from './routes/shipments.routes.js';
import { logger } from './utils/logger.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(compression({ threshold: 512 }));
  app.use(
    cors({
      origin: env.FRONTEND_URL.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use(healthRouter);
  app.use('/api', dashboardRouter);
  app.use('/api', shipmentsRouter);
  app.use('/api', ndrsRouter);
  app.use('/api', conversationsRouter);
  app.use('/api', opsRouter);
  app.use('/api', evalRouter);

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
      return;
    }

    if (err instanceof TmsApiError) {
      res.status(err.status >= 400 && err.status < 500 ? err.status : 502).json({
        error: err.message,
        code: err.code,
      });
      return;
    }

    const message = err instanceof Error ? err.message : 'Internal server error';
    logger.error('Unhandled API error', { path: req.path, method: req.method, error: message });
    res.status(500).json({ error: message });
  });

  return app;
}
