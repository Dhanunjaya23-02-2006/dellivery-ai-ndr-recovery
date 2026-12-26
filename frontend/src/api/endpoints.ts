import { clientCache, buildCacheKey, getDefaultTableLimit } from './cache';
import { apiClient } from './client';

export interface DashboardMetrics {
  totalShipments: number;
  ndrEvents: number;
  customersContacted: number;
  resolvedShipments: number;
  rescuedShipments: number;
  rtoConfirmed: number;
  rescuePercentage: number;
  avgTimeToResolveMinutes: number;
  pendingHumanIntervention: number;
  estimatedSavingsInr: number;
  costPerRescuedShipmentInr: number;
  totalExecutions: number;
  activeBrands?: number;
}

export interface RecentShipmentSummary {
  awb: string;
  brand: string;
  customerNameMasked: string;
  status: string;
  reasonCode: string;
  conversationId: string | null;
  updatedAt: string;
}

export interface DailyTrendPoint {
  label: string;
  ndrCount: number;
  contactedCount: number;
  rescuedCount: number;
  rtoCount: number;
  rescueRate: number;
  contactRate: number;
  rtoRate: number;
}

export interface RecoveryAnalytics {
  outcomeCounts: Array<{ outcome: string; count: number; savingsInr: number }>;
  reasonDistribution: Array<{ reasonCode: string; count: number }>;
  languageDistribution: Array<{ language: string; count: number }>;
  brandStats: Array<{ brand: string; shipments: number; conversations: number }>;
  dailyTrend?: DailyTrendPoint[];
  recentShipments?: RecentShipmentSummary[];
}

const metricsKey = () => 'dashboard:metrics';
const analyticsKey = (days?: number) => `analytics:days=${days && days > 0 ? days : 'all'}`;
const shipmentsKey = (params?: Record<string, string | number | undefined>) =>
  buildCacheKey('shipments', params);
const shipmentDetailKey = (awb: string) => `shipment:${awb}`;
const timelineKey = (awb: string) => `timeline:${awb}`;
const ndrsKey = (params?: Record<string, string | number | undefined>) => buildCacheKey('ndrs', params);
const conversationsKey = (params?: Record<string, string | number | undefined>) =>
  buildCacheKey('conversations', params);
const conversationDetailKey = (id: string) => `conv:${id}`;
const takeoversKey = (status?: string) => `takeovers:${status || 'all'}`;
const brandsKey = () => 'brands:all';
const settingsKey = () => 'settings:current';
const evalSummaryKey = () => 'eval:summary';

export const api = {
  getHealth: () => apiClient.get('/health').then((r) => r.data),

  peekMetrics: () => clientCache.peek<DashboardMetrics>(metricsKey()),
  getMetrics: (force = false) =>
    clientCache.get(
      metricsKey(),
      () => apiClient.get<DashboardMetrics>('/api/dashboard/metrics').then((r) => r.data),
      45_000,
      force
    ),

  peekAnalytics: (days?: number) => clientCache.peek<RecoveryAnalytics>(analyticsKey(days)),
  getAnalytics: (days?: number, force = false) =>
    clientCache.get(
      analyticsKey(days),
      () =>
        apiClient
          .get<RecoveryAnalytics>('/api/analytics/recovery', { params: days ? { days } : undefined })
          .then((r) => r.data),
      45_000,
      force
    ),

  peekShipments: <T = any>(params?: Record<string, string | number | undefined>) =>
    clientCache.peek<T>(shipmentsKey(params)),
  getShipments: <T = any>(params?: Record<string, string | number | undefined>, force = false) =>
    clientCache.get<T>(
      shipmentsKey(params),
      () => apiClient.get<T>('/api/shipments', { params }).then((r) => r.data),
      45_000,
      force
    ),

  getShipmentDetail: (awb: string, force = false) =>
    clientCache.get(
      shipmentDetailKey(awb),
      () => apiClient.get(`/api/shipments/${encodeURIComponent(awb)}`).then((r) => r.data),
      15_000,
      force
    ),

  peekShipmentTimeline: <T = any>(awb: string) => clientCache.peek<T>(timelineKey(awb)),
  getShipmentTimeline: <T = any>(awb: string, force = false) =>
    clientCache.get<T>(
      timelineKey(awb),
      () => apiClient.get<T>(`/api/shipments/${encodeURIComponent(awb)}/timeline`).then((r) => r.data),
      15_000,
      force
    ),

  reconcileShipment: async (awb: string, tmsApiKey?: string) => {
    const res = await apiClient
      .post(`/api/shipments/${encodeURIComponent(awb)}/reconcile`, { tmsApiKey })
      .then((r) => r.data);
    clientCache.markStale('shipments', `shipment:${awb}`, `timeline:${awb}`, 'ndrs', 'dashboard', 'conv:');
    return res;
  },

  peekNdrs: <T = any>(params?: Record<string, string | number | undefined>) =>
    clientCache.peek<T>(ndrsKey(params)),
  getNdrs: <T = any>(params?: Record<string, string | number | undefined>, force = false) =>
    clientCache.get<T>(
      ndrsKey(params),
      () => apiClient.get<T>('/api/ndrs', { params }).then((r) => r.data),
      45_000,
      force
    ),

  peekConversations: <T = any>(params?: Record<string, string | number | undefined>) =>
    clientCache.peek<T>(conversationsKey(params)),
  getConversations: <T = any>(params?: Record<string, string | number | undefined>, force = false) =>
    clientCache.get<T>(
      conversationsKey(params),
      () => apiClient.get<T>('/api/conversations', { params }).then((r) => r.data),
      45_000,
      force
    ),

  startConversation: async (awb: string, tmsApiKey?: string) => {
    const res = await apiClient
      .post('/api/conversations/start', { awb, tmsApiKey })
      .then((r) => r.data);
    clientCache.markStale('conversations', 'shipments', 'ndrs', 'dashboard', 'analytics');
    return res;
  },

  peekConversationDetail: <T = any>(id: string) => clientCache.peek<T>(conversationDetailKey(id)),
  getConversationDetail: <T = any>(id: string, force = false) =>
    clientCache.get<T>(
      conversationDetailKey(id),
      () => apiClient.get<T>(`/api/conversations/${encodeURIComponent(id)}`).then((r) => r.data),
      8_000,
      force
    ),

  sendMessage: async (
    id: string,
    text: string,
    senderType: 'CUSTOMER' | 'HUMAN_AGENT' = 'CUSTOMER'
  ) => {
    const res = await apiClient
      .post(`/api/conversations/${encodeURIComponent(id)}/messages`, { text, senderType })
      .then((r) => r.data);
    clientCache.markStale(`conv:${id}`, 'conversations', 'dashboard', 'analytics', 'shipments', 'ndrs', 'takeovers', 'timeline:');
    return res;
  },

  sendReminder: async (id: string) => {
    const res = await apiClient.post(`/api/conversations/${encodeURIComponent(id)}/reminder`).then((r) => r.data);
    clientCache.markStale(`conv:${id}`, 'conversations', 'dashboard', 'analytics', 'ndrs', 'takeovers');
    return res;
  },

  takeoverConversation: async (id: string, operatorName: string, reason: string) => {
    const res = await apiClient
      .post(`/api/conversations/${encodeURIComponent(id)}/takeover`, { operatorName, reason })
      .then((r) => r.data);
    clientCache.markStale(`conv:${id}`, 'takeovers', 'conversations', 'dashboard', 'ndrs', 'timeline:');
    return res;
  },

  resolveTakeover: async (id: string, notes: string, outcome?: string) => {
    const res = await apiClient
      .post(`/api/conversations/${encodeURIComponent(id)}/resolve-takeover`, { notes, outcome })
      .then((r) => r.data);
    clientCache.markStale(`conv:${id}`, 'takeovers', 'conversations', 'dashboard', 'analytics', 'shipments', 'ndrs', 'timeline:');
    return res;
  },

  peekTakeovers: <T = any>(status?: string) => clientCache.peek<T>(takeoversKey(status)),
  getTakeovers: <T = any>(status?: string, force = false) =>
    clientCache.get<T>(
      takeoversKey(status),
      () => apiClient.get<T>('/api/takeovers', { params: status ? { status } : undefined }).then((r) => r.data),
      15_000,
      force
    ),

  peekBrands: <T = any>() => clientCache.peek<T>(brandsKey()),
  getBrands: <T = any>(force = false) =>
    clientCache.get<T>(
      brandsKey(),
      () => apiClient.get<T>('/api/brands').then((r) => r.data),
      60_000,
      force
    ),

  createBrand: async (payload: {
    name: string;
    opsContactInfo?: string;
    reminderDelayMinutes?: number;
    toneGuidelines?: string;
  }) => {
    const res = await apiClient.post('/api/brands', payload).then((r) => r.data);
    clientCache.markStale('brands', 'dashboard');
    return res;
  },

  updateBrandConfig: async (brandId: string, config: Record<string, unknown>) => {
    const res = await apiClient
      .patch(`/api/brands/${encodeURIComponent(brandId)}/config`, config)
      .then((r) => r.data);
    clientCache.markStale('brands', 'conv:');
    return res;
  },

  peekSettings: <T = any>() => clientCache.peek<T>(settingsKey()),
  getSettings: <T = any>(force = false) =>
    clientCache.get<T>(
      settingsKey(),
      () => apiClient.get<T>('/api/settings').then((r) => r.data),
      30_000,
      force
    ),

  updateSettings: async (payload: Record<string, unknown>) => {
    const res = await apiClient.patch('/api/settings', payload).then((r) => r.data);
    clientCache.markStale('settings', 'dashboard');
    return res;
  },

  testInfrastructure: (service: 'db' | 'redis' | 'ai' | 'all' = 'all') =>
    apiClient.post('/api/settings/test', { service }).then((r) => r.data),

  syncTms: async (payload?: { tenantApiKey?: string; datasetLimit?: number }) => {
    const res = await apiClient.post('/api/tms/sync', payload ?? {}).then((r) => r.data);
    clientCache.markStale('shipments', 'ndrs', 'dashboard', 'analytics', 'conversations', 'brands');
    return res;
  },

  peekEvalSummary: <T = any>() => clientCache.peek<T>(evalSummaryKey()),
  getEvalSummary: <T = any>(force = false) =>
    clientCache.get<T>(
      evalSummaryKey(),
      () => apiClient.get<T>('/api/eval/summary').then((r) => r.data),
      60_000,
      force
    ),

  runEval: async (limit?: number) => {
    const res = await apiClient.post('/api/eval/run', { limit }).then((r) => r.data);
    clientCache.markStale('eval');
    return res;
  },
};

export function prefetchRouteData(path: string): void {
  const defaultLimit = getDefaultTableLimit();
  if (path === '/') {
    void api.getMetrics();
    void api.getAnalytics();
    return;
  }
  if (path.startsWith('/shipments')) {
    void api.getShipments({ page: 1, limit: defaultLimit });
    void api.getMetrics();
    void api.getBrands();
    return;
  }
  if (path.startsWith('/ndrs')) {
    void api.getNdrs({ page: 1, limit: defaultLimit });
    void api.getBrands();
    return;
  }
  if (path.startsWith('/conversations')) {
    void api.getConversations({ page: 1, limit: defaultLimit });
    return;
  }
  if (path.startsWith('/timeline')) {
    void api.getShipmentTimeline('DLVSAMPLE100000');
    void api.getShipments({ page: 1, limit: 5 });
    void api.getMetrics();
    return;
  }
  if (path.startsWith('/takeover')) {
    void api.getTakeovers();
    return;
  }
  if (path.startsWith('/analytics')) {
    void api.getAnalytics(30);
    void api.getAnalytics();
    void api.getMetrics();
    return;
  }
  if (path.startsWith('/brands')) {
    void api.getBrands();
    return;
  }
  if (path.startsWith('/evaluation')) {
    void api.getEvalSummary();
    return;
  }
  if (path.startsWith('/settings')) {
    void api.getSettings();
    return;
  }
  if (path.startsWith('/chat')) {
    void api.getShipments({ limit: 25 });
  }
}
