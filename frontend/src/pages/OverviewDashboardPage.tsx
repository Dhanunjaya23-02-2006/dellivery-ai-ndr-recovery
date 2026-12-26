import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import SyncIcon from '@mui/icons-material/Sync';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import GroupIcon from '@mui/icons-material/Group';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import VerifiedIcon from '@mui/icons-material/Verified';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import EqualizerIcon from '@mui/icons-material/Equalizer';
import PieChartIcon from '@mui/icons-material/PieChart';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, type DashboardMetrics, type RecoveryAnalytics } from '../api/endpoints';
import { KpiCard } from '../components/KpiCard';
import { StatusChip } from '../components/StatusChip';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';

const REASON_LABELS: Record<string, string> = {
  CUSTOMER_NOT_REACHABLE: 'Customer Unavailable',
  ADDRESS_ISSUE: 'Address Issue',
  FUTURE_DELIVERY_REQUESTED: 'Future Delivery',
  CUSTOMER_REFUSED: 'Customer Refused',
  COD_NOT_READY: 'COD Not Ready',
};

const OUTCOME_COLORS: Record<string, string> = {
  Rescued: '#10b981',
  'RTO Confirmed': '#2563eb',
  Pending: '#f59e0b',
  Unresolved: '#cbd5e1',
};

function formatRelativeTime(iso: string): string {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} mins ago`;
  const hrs = Math.round(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export function OverviewDashboardPage() {
  const [daysFilter, setDaysFilter] = useState<number>(0);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(() => api.peekMetrics() ?? null);
  const [analytics, setAnalytics] = useState<RecoveryAnalytics | null>(
    () => api.peekAnalytics() ?? null
  );
  const [loading, setLoading] = useState(() => !api.peekMetrics() || !api.peekAnalytics());
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const load = useCallback(async (force = false) => {
    try {
      const days = daysFilter > 0 ? daysFilter : undefined;
      const cachedM = !force ? api.peekMetrics() : undefined;
      const cachedA = !force ? api.peekAnalytics(days) : undefined;
      if (cachedM && !metrics) setMetrics(cachedM);
      if (cachedA) setAnalytics(cachedA);

      const [m, a] = await Promise.all([
        api.getMetrics(force),
        api.getAnalytics(days, force),
      ]);
      setMetrics(m);
      setAnalytics(a);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard metrics');
    } finally {
      setLoading(false);
    }
  }, [daysFilter]);

  useEffect(() => {
    void load(false);
  }, [load]);

  useRealtimeSocket(undefined, () => {
    void load(true);
  });

  const handleSync = async () => {
    setSyncing(true);
    try {
      await api.syncTms({ datasetLimit: 200 });
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const barData = (analytics?.reasonDistribution ?? []).map((r) => ({
    label: REASON_LABELS[r.reasonCode] ?? r.reasonCode,
    count: r.count,
  }));

  const rescuedCount = metrics?.rescuedShipments ?? 0;
  const rtoCount = metrics?.rtoConfirmed ?? 0;
  const pendingCount = metrics?.pendingHumanIntervention ?? 0;
  const openNdrCount = Math.max(
    0,
    (metrics?.ndrEvents ?? 0) - rescuedCount - rtoCount - pendingCount
  );
  const outcomeTotal = rescuedCount + rtoCount + pendingCount + openNdrCount;

  const outcomeRows = [
    { name: 'Rescued', value: rescuedCount, pct: outcomeTotal > 0 ? Math.round((rescuedCount / outcomeTotal) * 100) : 0 },
    { name: 'RTO Confirmed', value: rtoCount, pct: outcomeTotal > 0 ? Math.round((rtoCount / outcomeTotal) * 100) : 0 },
    { name: 'Pending', value: pendingCount, pct: outcomeTotal > 0 ? Math.round((pendingCount / outcomeTotal) * 100) : 0 },
    { name: 'Unresolved', value: openNdrCount, pct: outcomeTotal > 0 ? Math.round((openNdrCount / outcomeTotal) * 100) : 0 },
  ];

  const donutChartData =
    outcomeTotal > 0 && (rescuedCount > 0 || rtoCount > 0 || pendingCount > 0)
      ? outcomeRows.filter((r) => r.value > 0)
      : [{ name: 'Unresolved', value: Math.max(1, openNdrCount), pct: 100 }];

  const recentRows = (analytics?.recentShipments ?? []).slice(0, 2);

  return (
    <Box className="overview-viewport-shell">
      {/* Header */}
      <Box
        display="flex"
        justifyContent="space-between"
        alignItems="center"
        flexWrap="wrap"
        gap={1}
        className="overview-header"
      >
        <Box>
          <Box display="flex" alignItems="center" gap={1}>
            <EqualizerIcon sx={{ color: '#2563eb', fontSize: 26 }} />
            <Typography
              variant="h5"
              sx={{ fontWeight: 800, fontSize: { xs: '1.25rem', md: '1.45rem' }, lineHeight: 1.15 }}
            >
              Operations Overview
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.8rem' }}>
            Real-time COD Non-Delivery recovery, RTO prevention &amp; cost efficiency across pilot D2C brands
          </Typography>
        </Box>

        <Box display="flex" gap={1.25} alignItems="center">
          <Button
            size="small"
            variant="outlined"
            startIcon={<PlayArrowIcon sx={{ color: '#2563eb' }} />}
            onClick={() => navigate('/evaluation')}
            sx={{ bgcolor: '#fff', borderColor: '#cbd5e1', color: '#0f172a', px: 1.75 }}
          >
            Run 300-Conv Eval
          </Button>
          <Button
            size="small"
            variant="contained"
            startIcon={<SyncIcon />}
            onClick={() => void handleSync()}
            disabled={syncing}
            sx={{
              px: 2,
              background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)',
              boxShadow: '0 4px 12px rgba(37, 99, 235, 0.28)',
            }}
          >
            {syncing ? 'Syncing...' : 'Sync NDR Feed'}
          </Button>
        </Box>
      </Box>

      {error && (
        <Alert severity="warning" sx={{ py: 0.25, mb: 1 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <Box className="overview-kpi-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} variant="rounded" height={100} />
          ))}
        </Box>
      ) : (
        metrics && (
          <>
            {/* 8 KPI Cards — 4x2 responsive grid */}
            <Box className="overview-kpi-grid">
              <KpiCard
                compact
                title="Total Shipments"
                value={metrics.totalShipments.toLocaleString()}
                subtitle={`${metrics.activeBrands ?? 10} D2C brands synced`}
                icon={<LocalShippingIcon />}
                accent="#2563eb"
              />
              <KpiCard
                compact
                title="NDR Events"
                value={metrics.ndrEvents.toLocaleString()}
                subtitle="100% COD pilot feed"
                icon={<WarningAmberIcon />}
                accent="#f59e0b"
              />
              <KpiCard
                compact
                title="Customers Contacted"
                value={metrics.customersContacted.toLocaleString()}
                subtitle={
                  metrics.ndrEvents > 0
                    ? `${Math.round((metrics.customersContacted / metrics.ndrEvents) * 100)}% outreach rate`
                    : 'Awaiting outreach'
                }
                icon={<GroupIcon />}
                accent="#10b981"
              />
              <KpiCard
                compact
                title="Rescue Percentage"
                value={`${metrics.rescuePercentage}%`}
                subtitle={`${metrics.rescuedShipments} rescued / ${metrics.resolvedShipments} resolved`}
                icon={<CheckCircleIcon />}
                accent="#10b981"
              />
              <KpiCard
                compact
                title="Rescued Shipments"
                value={metrics.rescuedShipments.toLocaleString()}
                subtitle={`₹${metrics.estimatedSavingsInr.toLocaleString()} est. RTO saved`}
                icon={<VerifiedIcon />}
                accent="#059669"
              />
              <KpiCard
                compact
                title="RTO Confirmed"
                value={metrics.rtoConfirmed.toLocaleString()}
                subtitle="Customer refused / returned"
                icon={<AutorenewIcon />}
                accent="#ef4444"
              />
              <KpiCard
                compact
                title="Avg Time to Resolve"
                value={`${metrics.avgTimeToResolveMinutes}m`}
                subtitle="Target: < 120 mins"
                icon={<AccessTimeIcon />}
                accent="#3b82f6"
              />
              <KpiCard
                compact
                title="Pending Human Takeover"
                value={metrics.pendingHumanIntervention.toLocaleString()}
                subtitle={`Cost/Rescue: ₹${metrics.costPerRescuedShipmentInr}`}
                icon={<SupportAgentIcon />}
                accent="#8b5cf6"
              />
            </Box>

            {/* Charts Row — fills remaining vertical viewport height */}
            <Box className="overview-charts-row">
              <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                <CardContent
                  sx={{
                    p: '14px 18px !important',
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: 0,
                  }}
                >
                  <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.75}>
                    <Box display="flex" alignItems="center" gap={0.9}>
                      <EqualizerIcon sx={{ color: '#2563eb', fontSize: 20 }} />
                      <Typography variant="subtitle1" fontWeight={700}>
                        NDR Failure Reasons Breakdown
                      </Typography>
                    </Box>
                    <TextField
                      select
                      size="small"
                      value={daysFilter}
                      onChange={(e) => setDaysFilter(Number(e.target.value))}
                      sx={{ minWidth: 122, '& .MuiInputBase-input': { py: 0.45, fontSize: '0.78rem' } }}
                    >
                      <MenuItem value={0}>All Seeded</MenuItem>
                      <MenuItem value={30}>Last 30 Days</MenuItem>
                      <MenuItem value={7}>Last 7 Days</MenuItem>
                    </TextField>
                  </Box>
                  <Box sx={{ flex: 1, minHeight: 140, position: 'relative' }}>
                    <Box sx={{ position: 'absolute', inset: 0 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={barData} margin={{ top: 20, right: 12, left: -12, bottom: 2 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f6" />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                          <Tooltip />
                          <Bar dataKey="count" fill="#1d64f2" radius={[6, 6, 0, 0]} maxBarSize={68}>
                            <LabelList dataKey="count" position="top" style={{ fill: '#0f172a', fontSize: 12, fontWeight: 700 }} />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </Box>
                  </Box>
                </CardContent>
              </Card>

              <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                <CardContent
                  sx={{
                    p: '14px 18px !important',
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: 0,
                  }}
                >
                  <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.75}>
                    <Box display="flex" alignItems="center" gap={0.9}>
                      <PieChartIcon sx={{ color: '#2563eb', fontSize: 20 }} />
                      <Typography variant="subtitle1" fontWeight={700}>
                        Recovery Outcomes
                      </Typography>
                    </Box>
                    <Chip
                      size="small"
                      label={`₹${metrics.costPerRescuedShipmentInr} / rescue`}
                      sx={{ bgcolor: '#ecfdf5', color: '#047857', fontWeight: 700, fontSize: '0.72rem' }}
                    />
                  </Box>

                  <Box
                    sx={{
                      flex: 1,
                      minHeight: 0,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5,
                    }}
                  >
                    <Box sx={{ width: '54%', height: '100%', position: 'relative', minHeight: 130 }}>
                      <Box sx={{ position: 'absolute', inset: 0 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={donutChartData}
                              dataKey="value"
                              nameKey="name"
                              innerRadius="58%"
                              outerRadius="86%"
                              paddingAngle={2}
                              stroke="none"
                            >
                              {donutChartData.map((entry) => (
                                <Cell key={entry.name} fill={OUTCOME_COLORS[entry.name] ?? '#cbd5e1'} />
                              ))}
                            </Pie>
                            <Tooltip />
                          </PieChart>
                        </ResponsiveContainer>
                      </Box>
                      <Box
                        sx={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          pointerEvents: 'none',
                        }}
                      >
                        <Typography variant="h6" fontWeight={800} lineHeight={1}>
                          {metrics.rescuePercentage}%
                        </Typography>
                        <Typography variant="caption" color="text.secondary" fontSize="0.68rem">
                          Rescue Rate
                        </Typography>
                      </Box>
                    </Box>

                    <Box sx={{ width: '46%', display: 'flex', flexDirection: 'column', gap: 0.9 }}>
                      {outcomeRows.map((item) => (
                        <Box key={item.name} display="flex" alignItems="center" justifyContent="space-between">
                          <Box display="flex" alignItems="center" gap={0.8}>
                            <Box
                              sx={{
                                width: 9,
                                height: 9,
                                borderRadius: '50%',
                                bgcolor: OUTCOME_COLORS[item.name],
                                flexShrink: 0,
                              }}
                            />
                            <Typography variant="caption" fontWeight={600} color="text.primary">
                              {item.name}
                            </Typography>
                          </Box>
                          <Typography variant="caption" fontWeight={700} color="text.secondary">
                            {item.pct}%
                          </Typography>
                        </Box>
                      ))}
                    </Box>
                  </Box>
                </CardContent>
              </Card>
            </Box>

            {/* Recent Shipments Compact Strip */}
            <Card className="overview-recent-card">
              <CardContent sx={{ p: '10px 16px !important' }}>
                <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.5}>
                  <Box display="flex" alignItems="center" gap={0.8}>
                    <FormatListBulletedIcon sx={{ color: '#2563eb', fontSize: 18 }} />
                    <Typography variant="subtitle2" fontWeight={700}>
                      Recent Shipments
                    </Typography>
                  </Box>
                  <Button
                    size="small"
                    endIcon={<ArrowForwardIcon fontSize="small" />}
                    onClick={() => navigate('/shipments')}
                    sx={{ py: 0, fontSize: '0.78rem' }}
                  >
                    View All
                  </Button>
                </Box>

                <Table size="small" sx={{ '& td, & th': { py: 0.55, px: 1, borderColor: '#f1f5f9', fontSize: '0.79rem' } }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ color: 'text.secondary', fontWeight: 600 }}>Shipment AWB</TableCell>
                      <TableCell sx={{ color: 'text.secondary', fontWeight: 600 }}>Brand / Customer</TableCell>
                      <TableCell sx={{ color: 'text.secondary', fontWeight: 600 }}>Status</TableCell>
                      <TableCell sx={{ color: 'text.secondary', fontWeight: 600 }}>Reason</TableCell>
                      <TableCell sx={{ color: 'text.secondary', fontWeight: 600 }}>Action</TableCell>
                      <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 600 }}>Time</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {recentRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} align="center" sx={{ color: 'text.secondary' }}>
                          No shipments synced yet. Click "Sync NDR Feed" to ingest NDR records.
                        </TableCell>
                      </TableRow>
                    ) : (
                      recentRows.map((row) => (
                        <TableRow key={row.awb} hover>
                          <TableCell sx={{ fontWeight: 700 }}>{row.awb}</TableCell>
                          <TableCell>
                            {row.brand} • {row.customerNameMasked}
                          </TableCell>
                          <TableCell>
                            <StatusChip value={row.status} />
                          </TableCell>
                          <TableCell>{REASON_LABELS[row.reasonCode] ?? row.reasonCode}</TableCell>
                          <TableCell>
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={() =>
                                navigate(
                                  row.conversationId
                                    ? `/conversations/${row.conversationId}`
                                    : `/timeline?awb=${encodeURIComponent(row.awb)}`
                                )
                              }
                              sx={{ py: 0.15, px: 1.2, fontSize: '0.73rem', borderColor: '#cbd5e1', color: '#0f172a' }}
                            >
                              View Details
                            </Button>
                          </TableCell>
                          <TableCell align="right" sx={{ color: 'text.secondary' }}>
                            {formatRelativeTime(row.updatedAt)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </>
        )
      )}
    </Box>
  );
}
