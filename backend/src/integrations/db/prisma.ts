import { PrismaClient } from '@prisma/client';
import { logger } from '../../utils/logger.js';

declare global {
  // eslint-disable-next-line no-var
  var __delliveryPrisma: PrismaClient | undefined;
}

export const prisma: PrismaClient =
  global.__delliveryPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  global.__delliveryPrisma = prisma;
}

export async function checkDbHealth(): Promise<{ ok: boolean; error?: string }> {
  if (!process.env.DATABASE_URL) {
    return { ok: false, error: 'DATABASE_URL not configured' };
  }
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown database error';
    logger.warn('Database health check failed', { error: message });
    return { ok: false, error: message };
  }
}
