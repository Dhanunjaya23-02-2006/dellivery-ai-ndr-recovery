import { prefetchRouteData } from '../api/endpoints';

export const routeLoaders = {
  overview: () => import('../pages/OverviewDashboardPage'),
  shipments: () => import('../pages/ShipmentsPage'),
  ndrs: () => import('../pages/NdrManagementPage'),
  conversations: () => import('../pages/ConversationsPage'),
  conversationDetail: () => import('../pages/ConversationDetailPage'),
  timeline: () => import('../pages/ShipmentTimelinePage'),
  takeover: () => import('../pages/HumanTakeoverPage'),
  analytics: () => import('../pages/RecoveryAnalyticsPage'),
  brands: () => import('../pages/BrandConfigPage'),
  evaluation: () => import('../pages/AiEvaluationPage'),
  settings: () => import('../pages/SystemSettingsPage'),
  chat: () => import('../pages/CustomerChatPage'),
};

const prefetchedChunks = new Set<string>();

export function prefetchRouteChunk(path: string): void {
  if (prefetchedChunks.has(path)) return;
  prefetchedChunks.add(path);

  if (path === '/') void routeLoaders.overview();
  else if (path.startsWith('/shipments')) void routeLoaders.shipments();
  else if (path.startsWith('/ndrs')) void routeLoaders.ndrs();
  else if (path.startsWith('/conversations/')) void routeLoaders.conversationDetail();
  else if (path.startsWith('/conversations')) void routeLoaders.conversations();
  else if (path.startsWith('/timeline')) void routeLoaders.timeline();
  else if (path.startsWith('/takeover')) void routeLoaders.takeover();
  else if (path.startsWith('/analytics')) void routeLoaders.analytics();
  else if (path.startsWith('/brands')) void routeLoaders.brands();
  else if (path.startsWith('/evaluation')) void routeLoaders.evaluation();
  else if (path.startsWith('/settings')) void routeLoaders.settings();
  else if (path.startsWith('/chat')) void routeLoaders.chat();
}

export function prefetchRoute(path: string): void {
  prefetchRouteChunk(path);
  prefetchRouteData(path);
}

export function warmCoreRoutesInIdle(): void {
  const corePaths = ['/', '/shipments', '/ndrs', '/conversations', '/takeover', '/analytics', '/brands'];
  const schedule =
    typeof window !== 'undefined' && 'requestIdleCallback' in window
      ? (cb: () => void) => (window as Window & { requestIdleCallback: (fn: () => void) => number }).requestIdleCallback(cb)
      : (cb: () => void) => window.setTimeout(cb, 250);

  schedule(() => {
    for (const p of corePaths) {
      prefetchRoute(p);
    }
    prefetchRouteChunk('/conversations/detail');
    prefetchRouteChunk('/timeline');
    prefetchRouteChunk('/evaluation');
    prefetchRouteChunk('/settings');
    prefetchRouteChunk('/chat');
  });
}
