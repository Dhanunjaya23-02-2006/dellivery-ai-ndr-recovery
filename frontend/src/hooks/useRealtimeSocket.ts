import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { clientCache } from '../api/cache';

const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;

let sharedSocket: Socket | null = null;

const INVALIDATION_MAP: Record<string, string[]> = {
  'conversation:started': ['conversations', 'shipments', 'ndrs', 'dashboard', 'analytics'],
  'conversation:message': ['conversations', 'conv:', 'dashboard', 'analytics', 'shipments', 'ndrs', 'takeovers'],
  'conversation:updated': ['conversations', 'conv:', 'dashboard', 'analytics', 'shipments', 'ndrs', 'takeovers'],
  'takeover:updated': ['takeovers', 'conversations', 'conv:', 'dashboard', 'ndrs'],
  'takeover:resolved': ['takeovers', 'conversations', 'conv:', 'dashboard', 'analytics', 'shipments', 'ndrs'],
  'tms:synced': ['shipments', 'ndrs', 'dashboard', 'analytics', 'conversations', 'brands'],
  'shipment:reconciled': ['shipments', 'shipment:', 'timeline:', 'ndrs', 'dashboard', 'conversations'],
  'eval:progress': [],
  'eval:completed': ['eval'],
};

function getSocket(): Socket {
  if (!sharedSocket) {
    sharedSocket = io(socketUrl, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
    for (const [ev, prefixes] of Object.entries(INVALIDATION_MAP)) {
      sharedSocket.on(ev, () => {
        clientCache.markStale(...prefixes);
      });
    }
  }
  return sharedSocket;
}

export function useRealtimeSocket(
  conversationId?: string,
  onEvent?: (eventName: string, payload: unknown) => void
) {
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    const sock = getSocket();
    setConnected(sock.connected);

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    sock.on('connect', onConnect);
    sock.on('disconnect', onDisconnect);

    if (conversationId) {
      sock.emit('join:conversation', conversationId);
    }

    const events = Object.keys(INVALIDATION_MAP);
    const handlers = events.map((ev) => {
      const fn = (payload: unknown) => onEventRef.current?.(ev, payload);
      sock.on(ev, fn);
      return { ev, fn };
    });

    return () => {
      if (conversationId) {
        sock.emit('leave:conversation', conversationId);
      }
      sock.off('connect', onConnect);
      sock.off('disconnect', onDisconnect);
      for (const { ev, fn } of handlers) {
        sock.off(ev, fn);
      }
    };
  }, [conversationId]);

  return { connected };
}
