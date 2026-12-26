import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Box, CssBaseline, Skeleton, ThemeProvider } from '@mui/material';
import { AppLayout } from './components/AppLayout';
import { muiTheme } from './theme/muiTheme';
import { routeLoaders, warmCoreRoutesInIdle } from './routes/routeLoaders';

const OverviewDashboardPage = lazy(() =>
  routeLoaders.overview().then((m) => ({ default: m.OverviewDashboardPage }))
);
const ShipmentsPage = lazy(() =>
  routeLoaders.shipments().then((m) => ({ default: m.ShipmentsPage }))
);
const NdrManagementPage = lazy(() =>
  routeLoaders.ndrs().then((m) => ({ default: m.NdrManagementPage }))
);
const ConversationsPage = lazy(() =>
  routeLoaders.conversations().then((m) => ({ default: m.ConversationsPage }))
);
const ConversationDetailPage = lazy(() =>
  routeLoaders.conversationDetail().then((m) => ({ default: m.ConversationDetailPage }))
);
const ShipmentTimelinePage = lazy(() =>
  routeLoaders.timeline().then((m) => ({ default: m.ShipmentTimelinePage }))
);
const HumanTakeoverPage = lazy(() =>
  routeLoaders.takeover().then((m) => ({ default: m.HumanTakeoverPage }))
);
const RecoveryAnalyticsPage = lazy(() =>
  routeLoaders.analytics().then((m) => ({ default: m.RecoveryAnalyticsPage }))
);
const BrandConfigPage = lazy(() =>
  routeLoaders.brands().then((m) => ({ default: m.BrandConfigPage }))
);
const AiEvaluationPage = lazy(() =>
  routeLoaders.evaluation().then((m) => ({ default: m.AiEvaluationPage }))
);
const SystemSettingsPage = lazy(() =>
  routeLoaders.settings().then((m) => ({ default: m.SystemSettingsPage }))
);
const CustomerChatPage = lazy(() =>
  routeLoaders.chat().then((m) => ({ default: m.CustomerChatPage }))
);

function RouteSkeleton() {
  return (
    <Box className="page-viewport-shell" sx={{ gap: 1.5 }}>
      <Skeleton variant="rounded" height={52} sx={{ borderRadius: 2.5 }} />
      <Box className="overview-kpi-grid">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} variant="rounded" height={96} sx={{ borderRadius: 2.5 }} />
        ))}
      </Box>
      <Skeleton variant="rounded" sx={{ flex: 1, minHeight: 240, borderRadius: 2.5 }} />
    </Box>
  );
}

export function App() {
  useEffect(() => {
    warmCoreRoutesInIdle();
  }, []);

  return (
    <ThemeProvider theme={muiTheme}>
      <CssBaseline />
      <BrowserRouter>
        <AppLayout>
          <Suspense fallback={<RouteSkeleton />}>
            <Routes>
              <Route path="/" element={<OverviewDashboardPage />} />
              <Route path="/shipments" element={<ShipmentsPage />} />
              <Route path="/ndrs" element={<NdrManagementPage />} />
              <Route path="/conversations" element={<ConversationsPage />} />
              <Route path="/conversations/:id" element={<ConversationDetailPage />} />
              <Route path="/timeline" element={<ShipmentTimelinePage />} />
              <Route path="/timeline/:awb" element={<ShipmentTimelinePage />} />
              <Route path="/takeover" element={<HumanTakeoverPage />} />
              <Route path="/analytics" element={<RecoveryAnalyticsPage />} />
              <Route path="/brands" element={<BrandConfigPage />} />
              <Route path="/evaluation" element={<AiEvaluationPage />} />
              <Route path="/settings" element={<SystemSettingsPage />} />
              <Route path="/chat" element={<CustomerChatPage />} />
            </Routes>
          </Suspense>
        </AppLayout>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
