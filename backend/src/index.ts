import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { initSocketServer } from './realtime/socket.js';
import { ndrSyncService } from './services/ndrSync.service.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = http.createServer(app);
initSocketServer(server);

async function warmCoreCaches() {
  const baseUrl = `http://127.0.0.1:${env.PORT}`;
  const paths = [
    '/api/dashboard/metrics',
    '/api/analytics/recovery',
    '/api/brands',
    '/api/settings',
    '/api/eval/summary',
    '/api/takeovers',
    '/api/shipments?page=1&limit=6',
    '/api/shipments?page=1&limit=5',
    '/api/ndrs?page=1&limit=6',
    '/api/ndrs?page=1&limit=5',
    '/api/conversations?page=1&limit=6',
    '/api/conversations?page=1&limit=5',
  ];

  await Promise.allSettled(
    paths.map((p) => fetch(`${baseUrl}${p}`, { headers: { 'Accept-Encoding': 'gzip' } }))
  );
  logger.info('Backend read caches warmed for instant UI loads');
}

if (env.TMS_POLL_ENABLED && env.TMS_API_KEY) {
  setInterval(async () => {
    try {
      await ndrSyncService.syncFromTmsOrDataset({ tmsApiKey: env.TMS_API_KEY, maxPages: 5 });
    } catch (err) {
      logger.warn('Background TMS poller tick failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, env.TMS_POLL_INTERVAL_MS);
}

server.listen(env.PORT, () => {
  logger.info(`Dellivery NDR backend listening on port ${env.PORT}`);
  setTimeout(() => {
    void warmCoreCaches();
  }, 150);
});
