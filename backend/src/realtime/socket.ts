import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env.js';
import { apiCache, type CacheNamespace } from '../utils/cache.js';
import { logger } from '../utils/logger.js';

let io: SocketIOServer | null = null;

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.FRONTEND_URL.split(',').map((s) => s.trim()),
      methods: ['GET', 'POST', 'PATCH'],
    },
  });

  io.on('connection', (socket) => {
    logger.info('Socket.IO client connected', { socketId: socket.id });

    socket.on('join:conversation', (conversationId: string) => {
      if (typeof conversationId === 'string' && conversationId.length > 0) {
        socket.join(`conv:${conversationId}`);
      }
    });

    socket.on('leave:conversation', (conversationId: string) => {
      if (typeof conversationId === 'string' && conversationId.length > 0) {
        socket.leave(`conv:${conversationId}`);
      }
    });

    socket.on('disconnect', () => {
      logger.info('Socket.IO client disconnected', { socketId: socket.id });
    });
  });

  return io;
}

const EVENT_INVALIDATIONS: Record<string, CacheNamespace[]> = {
  'conversation:started': ['conversations', 'dashboard', 'shipments', 'ndrs'],
  'conversation:message': ['conversations', 'dashboard', 'shipments', 'ndrs', 'takeovers'],
  'conversation:updated': ['conversations', 'dashboard', 'shipments', 'ndrs', 'takeovers'],
  'takeover:updated': ['takeovers', 'conversations', 'dashboard', 'ndrs'],
  'takeover:resolved': ['takeovers', 'conversations', 'dashboard', 'shipments', 'ndrs'],
  'tms:synced': ['shipments', 'ndrs', 'dashboard', 'conversations', 'brands'],
  'shipment:reconciled': ['shipments', 'ndrs', 'dashboard', 'conversations'],
};

export function emitRealtimeEvent(event: string, payload: unknown, conversationId?: string): void {
  const namespaces = EVENT_INVALIDATIONS[event];
  if (namespaces) {
    apiCache.invalidate(...namespaces);
  }
  if (!io) return;
  if (conversationId) {
    io.to(`conv:${conversationId}`).emit(event, payload);
  }
  io.emit(event, payload);
}
