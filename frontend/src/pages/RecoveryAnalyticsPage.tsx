import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  InputAdornment,
  MenuItem,
  TextField,
  Tooltip as MuiTooltip,
  Typography,
} from '@mui/material';
import BarChartIcon from '@mui/icons-material/BarChart';
import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined';
import DownloadIcon from '@mui/icons-material/Download';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import GroupIcon from '@mui/icons-material/Group';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import TrackChangesIcon from '@mui/icons-material/TrackChanges';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import LanguageIcon from '@mui/icons-material/Language';
import EqualizerIcon from '@mui/icons-material/Equalizer';
import LightbulbOutlinedIcon from '@mui/icons-material/LightbulbOutlined';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import SavingsIcon from '@mui/icons-material/Savings';
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, type DashboardMetrics, type RecoveryAnalytics } from '../api/endpoints';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';

const RESCUED_OUTCOMES = new Set([
  'REATTEMPT_SCHEDULED',
  'ADDRESS_UPDATED',
  'PREPAID_CONVERSION',
]);

const REASON_LABELS: Record<string, string> = {
  CUSTOMER_NOT_REACHABLE: 'Not Reachable',
  ADDRESS_ISSUE: 'Address Issue',
  FUTURE_DELIVERY_REQUESTED: 'Future Delivery',
  CUSTOMER_REFUSED: 'Refused',
  COD_NOT_READY: 'COD Not Ready',
};

const REASON_BAR_GRADIENTS = [
  'linear-gradient(90deg, #1d63f0 0%, #3b82f6 100%)',
  'linear-gradient(90deg, #2563eb 0%, #6366f1 100%)',
  'linear-gradient(90deg, #4f46e5 0%, #7c3aed 100%)',
  'linear-gradient(90deg, #6366f1 0%, #8b5cf6 100%)',
  'linear-gradient(90deg, #8b5cf6 0%, #a855f7 100%)',
];

const LANG_CONFIG: Array<{ code: string; label: string; color: string }> = [
  { code: 'EN', label: 'English', color: '#1d63f0' },
  { code: 'HI', label: 'Hindi', color: '#f59e0b' },
  { code: 'HINGLISH', label: 'Hinglish', color: '#10b981' },
  { code: 'TA', label: 'Tamil', color: '#8b5cf6' },
];

interface MiniKpiProps {
  title: string;
  value: string;
  deltaText: string;
  bg: string;
  border: string;
  accent: string;
  icon: ReactNode;
}

function PastelMiniKpi({ title, value, deltaText, bg, border, accent, icon }: MiniKpiProps) {
  return (
    <Card
      className="kpi-card-hover"
      sx={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '12px',
        bgcolor: bg,
        border: `1px solid ${border}`,
        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
      }}
    >
      {/* Decorative mini wave */}
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          right: 4,
          bottom: 2,
          width: 66,
          height: 32,
          pointerEvents: 'none',
          opacity: 0.75,
        }}
      >
        <svg viewBox="0 0 80 34" width="100%" height="100%" preserveAspectRatio="none">
          <path
            d="M2,28 C16,24 26,18 40,22 C52,26 62,8 78,6"
            fill="none"
            stroke={accent}
            strokeOpacity="0.45"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </Box>

      <CardContent
        sx={{
          p: '9px 12px !important',
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 0.55,
          height: '100%',
        }}
      >
        <Box
          sx={{
            width: 24,
            height: 24,
            borderRadius: '7px',
            bgcolor: '#ffffff',
            border: `1px solid ${border}`,
            color: accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            '& svg': { fontSize: 15 },
          }}
        >
          {icon}
        </Box>

        <Box display="flex" alignItems="baseline" justifyContent="space-between" gap={0.5}>
          <Box minWidth={0}>
            <Typography
              sx={{
                fontWeight: 800,
                fontSize: { xs: '1.15rem', lg: '1.35rem' },
                lineHeight: 1.1,
                color: '#0f172a',
                letterSpacing: '-0.02em',
              }}
            >
              {value}
            </Typography>
            <Typography
              noWrap
              sx={{
                fontSize: '0.71rem',
                color: '#475569',
                fontWeight: 600,
                mt: 0.15,
              }}
            >
              {title}
            </Typography>
          </Box>
          <Typography
            sx={{
              fontSize: '0.67rem',
              fontWeight: 700,
              color: accent,
              whiteSpace: 'nowrap',
              pr: 0.25,
            }}
          >
            {deltaText}
          </Typography>
        </Box>
      </CardContent>
    </Card>
  );
}

export function RecoveryAnalyticsPage() {
  const [daysFilter, setDaysFilter] = useState<number>(30);
  const queryDays = daysFilter > 0 ? daysFilter : undefined;

  const [analytics, setAnalytics] = useState<RecoveryAnalytics | null>(
    () => api.peekAnalytics(queryDays) ?? api.peekAnalytics() ?? null
  );
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(() => api.peekMetrics() ?? null);

  const load = useCallback(async (force = false) => {
    const d = daysFilter > 0 ? daysFilter : undefined;
    const cachedA = !force ? api.peekAnalytics(d) : undefined;
    const cachedM = !force ? api.peekMetrics() : undefined;
    if (cachedA) setAnalytics(cachedA);
    if (cachedM) setMetrics(cachedM);

    const [a, m] = await Promise.all([api.getAnalytics(d, force), api.getMetrics(force)]);
    setAnalytics(a);
    setMetrics(m);
  }, [daysFilter]);

  useEffect(() => {
    void load(false);
  }, [load]);

  useRealtimeSocket(undefined, () => {
    void load(true);
  });

  // Derived real metrics
  const totalShipments = metrics?.totalShipments ?? 0;
  const ndrEvents = metrics?.ndrEvents ?? 0;
  const contacted = metrics?.customersContacted ?? 0;
  const resolved = metrics?.resolvedShipments ?? 0;
  const rescued = metrics?.rescuedShipments ?? 0;
  const rtoConfirmed = metrics?.rtoConfirmed ?? 0;
  const rescueRate = metrics?.rescuePercentage ?? 0;

  const ndrPct = totalShipments > 0 ? ((ndrEvents / totalShipments) * 100).toFixed(0) : '0';
  const contactRatePct = ndrEvents > 0 ? ((contacted / ndrEvents) * 100).toFixed(1) : '0';
  const resolvedPct = contacted > 0 ? ((resolved / contacted) * 100).toFixed(1) : '0';
  const rtoRatePct = ndrEvents > 0 ? ((rtoConfirmed / ndrEvents) * 100).toFixed(1) : '0';

  const noResponseCount = Math.max(
    0,
    (analytics?.outcomeCounts ?? [])
      .filter((o) => !RESCUED_OUTCOMES.has(o.outcome) && o.outcome !== 'RTO_CONFIRMED')
      .reduce((acc, o) => acc + o.count, 0) +
      Math.max(0, contacted - resolved)
  );
  const openUntouched = Math.max(0, ndrEvents - rescued - rtoConfirmed - noResponseCount);

  const recoveryPieData =
    rescued > 0 || rtoConfirmed > 0 || noResponseCount > 0
      ? [
          ...(rescued > 0 ? [{ name: 'Rescued', value: rescued, color: '#10b981' }] : []),
          ...(rtoConfirmed > 0
            ? [{ name: 'RTO Confirmed', value: rtoConfirmed, color: '#1d63f0' }]
            : []),
          ...(noResponseCount > 0
            ? [{ name: 'No Response', value: noResponseCount, color: '#f59e0b' }]
            : []),
          ...(openUntouched > 0 ? [{ name: 'Awaiting', value: openUntouched, color: '#e2e8f0' }] : []),
        ]
      : [{ name: 'Awaiting Recovery', value: Math.max(1, ndrEvents), color: '#e2e8f0' }];

  // Language Distribution
  const langMap = new Map(
    (analytics?.languageDistribution ?? []).map((l) => [l.language.toUpperCase(), l.count])
  );
  const totalLangChats = Array.from(langMap.values()).reduce((sum, n) => sum + n, 0);
  const langRows = LANG_CONFIG.map((cfg) => {
    const count = langMap.get(cfg.code) ?? 0;
    const pct = totalLangChats > 0 ? Number(((count / totalLangChats) * 100).toFixed(1)) : 0;
    return { ...cfg, count, pct };
  });
  const langPieData =
    totalLangChats > 0
      ? langRows.filter((r) => r.count > 0)
      : [{ code: 'NONE', label: 'No Chats Yet', color: '#e2e8f0', count: 1, pct: 0 }];

  // Top NDR Reasons (sorted & % of total)
  const reasonsRaw = analytics?.reasonDistribution ?? [];
  const totalReasons = reasonsRaw.reduce((sum, r) => sum + r.count, 0);
  const reasonBars = reasonsRaw.slice(0, 5).map((r, idx) => ({
    code: r.reasonCode,
    label: REASON_LABELS[r.reasonCode] ?? r.reasonCode.replace(/_/g, ' '),
    count: r.count,
    pct: totalReasons > 0 ? Number(((r.count / totalReasons) * 100).toFixed(1)) : 0,
    gradient: REASON_BAR_GRADIENTS[idx % REASON_BAR_GRADIENTS.length],
  }));
  const maxReasonPct = Math.max(1, ...reasonBars.map((r) => r.pct));

  // Performance trend data (real daily aggregates from Neon)
  const trendData = analytics?.dailyTrend ?? [];

  const handleExportReport = () => {
    const lines: string[] = [
      'Section,Metric,Value',
      `KPI,Total Shipments,${totalShipments}`,
      `KPI,NDR Events,${ndrEvents}`,
      `KPI,Customers Contacted,${contacted}`,
      `KPI,Resolved Shipments,${resolved}`,
      `KPI,Rescued Shipments,${rescued}`,
      `KPI,Rescue Rate %,${rescueRate}%`,
      `KPI,RTO Rate %,${rtoRatePct}%`,
      `KPI,Estimated Savings INR,${metrics?.estimatedSavingsInr ?? 0}`,
      '',
      'NDR Reason,Count,Percentage',
      ...reasonBars.map((r) => `"${r.label}",${r.count},${r.pct}%`),
      '',
      'Language,Count,Share %',
      ...langRows.map((l) => `"${l.label}",${l.count},${l.pct}%`),
      '',
      'Date,NDR Count,Contacted,Rescued,RTO Confirmed,Contact Rate %,Rescue Rate %,RTO Rate %',
      ...trendData.map(
        (d) =>
          `"${d.label}",${d.ndrCount},${d.contactedCount},${d.rescuedCount},${d.rtoCount},${d.contactRate}%,${d.rescueRate}%,${d.rtoRate}%`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dellivery-recovery-analytics-${daysFilter || 'all'}d.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Box className="page-viewport-shell" sx={{ gap: 1.25 }}>
      {/* Header Row */}
      <Box
        display="flex"
        justifyContent="space-between"
        alignItems="center"
        flexWrap="wrap"
        gap={1.25}
        className="page-shrink-0"
      >
        <Box display="flex" alignItems="center" gap={1.25}>
          <Box
            sx={{
              width: 42,
              height: 42,
              borderRadius: '11px',
              bgcolor: '#eff6ff',
              border: '1px solid #dbeafe',
              color: '#1d63f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <BarChartIcon sx={{ fontSize: 22 }} />
          </Box>
          <Box>
            <Typography
              variant="h5"
              sx={{
                fontWeight: 800,
                fontSize: { xs: '1.18rem', md: '1.42rem' },
                color: '#0f172a',
                lineHeight: 1.15,
                letterSpacing: '-0.02em',
              }}
            >
              Recovery Analytics
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.79rem', display: 'block' }}>
              Track performance, measure impact and optimize NDR recovery strategies
            </Typography>
          </Box>
        </Box>

        <Box display="flex" alignItems="center" gap={1}>
          <TextField
            select
            size="small"
            value={daysFilter}
            onChange={(e) => setDaysFilter(Number(e.target.value))}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <CalendarTodayOutlinedIcon sx={{ fontSize: 15, color: '#475569' }} />
                </InputAdornment>
              ),
            }}
            sx={{
              minWidth: 152,
              bgcolor: '#ffffff',
              '& .MuiOutlinedInput-root': {
                height: 36,
                borderRadius: '9px',
                fontSize: '0.82rem',
                fontWeight: 600,
              },
            }}
          >
            <MenuItem value={7}>Last 7 Days</MenuItem>
            <MenuItem value={30}>Last 30 Days</MenuItem>
            <MenuItem value={90}>Last 90 Days</MenuItem>
            <MenuItem value={0}>All Time</MenuItem>
          </TextField>

          <Button
            variant="contained"
            size="small"
            startIcon={<DownloadIcon sx={{ fontSize: 17 }} />}
            onClick={handleExportReport}
            sx={{
              height: 36,
              px: 1.85,
              borderRadius: '9px',
              bgcolor: '#1d63f0',
              fontWeight: 600,
              fontSize: '0.82rem',
              textTransform: 'none',
              boxShadow: '0 2px 6px rgba(29, 99, 240, 0.25)',
              '&:hover': { bgcolor: '#1557d0' },
            }}
          >
            Export Report
          </Button>
        </Box>
      </Box>

      {/* Row 1: 6 Pastel KPI Cards */}
      <Box
        className="page-shrink-0"
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'repeat(2, minmax(0, 1fr))',
            sm: 'repeat(3, minmax(0, 1fr))',
            md: 'repeat(6, minmax(0, 1fr))',
          },
          gap: 1.15,
        }}
      >
        <PastelMiniKpi
          title="Total Shipments"
          value={totalShipments.toLocaleString()}
          deltaText={`${metrics?.activeBrands ?? 10} brands`}
          bg="#f4f8ff"
          border="#dbeafe"
          accent="#1d63f0"
          icon={<Inventory2Icon />}
        />
        <PastelMiniKpi
          title="NDR Events"
          value={ndrEvents.toLocaleString()}
          deltaText={`${ndrPct}% feed`}
          bg="#fff5f5"
          border="#fecaca"
          accent="#ef4444"
          icon={<WarningAmberIcon />}
        />
        <PastelMiniKpi
          title="Customers Contacted"
          value={contacted.toLocaleString()}
          deltaText={`${contactRatePct}%`}
          bg="#f0fdf9"
          border="#ccfbf1"
          accent="#0d9488"
          icon={<GroupIcon />}
        />
        <PastelMiniKpi
          title="Resolved"
          value={resolved.toLocaleString()}
          deltaText={`${resolvedPct}%`}
          bg="#f2fdf5"
          border="#bbf7d0"
          accent="#16a34a"
          icon={<CheckCircleIcon />}
        />
        <PastelMiniKpi
          title="Rescued Shipments"
          value={rescued.toLocaleString()}
          deltaText={`${rescueRate}%`}
          bg="#f9f5ff"
          border="#e9d5ff"
          accent="#7c3aed"
          icon={<VerifiedUserIcon />}
        />
        <PastelMiniKpi
          title="RTO Rate"
          value={`${rtoRatePct}%`}
          deltaText={`${rtoConfirmed} RTO`}
          bg="#f2faff"
          border="#bae6fd"
          accent="#0284c7"
          icon={<AutorenewIcon />}
        />
      </Box>

      {/* Row 2: Recovery Rate Donut + Performance Trend Line Chart */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(0, 1.65fr)' },
          gap: 1.25,
          flex: { xs: 'none', md: '1.08 1 0%' },
          minHeight: 0,
        }}
      >
        {/* Recovery Rate Card */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: { xs: 250, md: 0 },
            overflow: 'hidden',
          }}
        >
          <CardContent
            sx={{
              p: '12px 16px !important',
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              minHeight: 0,
            }}
          >
            <Box display="flex" alignItems="center" gap={0.85} flexShrink={0}>
              <TrackChangesIcon sx={{ fontSize: 19, color: '#1d63f0' }} />
              <Typography fontWeight={700} fontSize="0.95rem" color="#0f172a">
                Recovery Rate
              </Typography>
            </Box>

            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1.5,
                py: 0.5,
              }}
            >
              <Box sx={{ width: { xs: 128, md: 116, lg: 142 }, height: { xs: 128, md: 116, lg: 142 }, position: 'relative', flexShrink: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={recoveryPieData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius="68%"
                      outerRadius="92%"
                      startAngle={90}
                      endAngle={-270}
                      stroke="none"
                      paddingAngle={recoveryPieData.length > 1 ? 2 : 0}
                    >
                      {recoveryPieData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: number, name: string) => [val.toLocaleString(), name]} />
                  </PieChart>
                </ResponsiveContainer>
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
                  <Typography fontWeight={800} fontSize="1.38rem" lineHeight={1.05} color="#0f172a">
                    {rescueRate}%
                  </Typography>
                  <Typography fontSize="0.69rem" color="#64748b" fontWeight={600}>
                    Rescue Rate
                  </Typography>
                  <Box
                    sx={{
                      mt: 0.35,
                      px: 0.9,
                      py: 0.15,
                      borderRadius: '999px',
                      bgcolor: rescued > 0 ? '#ecfdf5' : '#f1f5f9',
                      color: rescued > 0 ? '#047857' : '#475569',
                      fontSize: '0.64rem',
                      fontWeight: 700,
                    }}
                  >
                    {rescued} rescued
                  </Box>
                </Box>
              </Box>

              <Box flex={1} minWidth={0} display="flex" flexDirection="column" gap={1.15}>
                {[
                  { label: 'Rescued', val: rescued, color: '#10b981' },
                  { label: 'RTO Confirmed', val: rtoConfirmed, color: '#1d63f0' },
                  { label: 'No Response', val: noResponseCount, color: '#f59e0b' },
                ].map((item) => (
                  <Box key={item.label} display="flex" alignItems="center" justifyContent="space-between" gap={1}>
                    <Box display="flex" alignItems="center" gap={0.85} minWidth={0}>
                      <Box
                        sx={{
                          width: 9,
                          height: 9,
                          borderRadius: '50%',
                          bgcolor: item.color,
                          flexShrink: 0,
                        }}
                      />
                      <Typography fontSize="0.8rem" fontWeight={500} color="#334155" noWrap>
                        {item.label}
                      </Typography>
                    </Box>
                    <Typography fontSize="0.82rem" fontWeight={700} color="#0f172a">
                      {item.val.toLocaleString()}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>

            <Box
              sx={{
                bgcolor: '#fffbeb',
                border: '1px solid #fde68a',
                borderRadius: '9px',
                px: 1.35,
                py: 0.65,
                display: 'flex',
                alignItems: 'center',
                gap: 0.9,
                flexShrink: 0,
              }}
            >
              <EmojiEventsIcon sx={{ fontSize: 17, color: '#d97706', flexShrink: 0 }} />
              <Typography fontSize="0.74rem" fontWeight={600} color="#78350f" noWrap>
                {rescued > 0
                  ? `₹${(metrics?.estimatedSavingsInr ?? 0).toLocaleString()} freight saved across ${rescued} recoveries`
                  : `${ndrEvents.toLocaleString()} NDR shipments synced across ${metrics?.activeBrands ?? 10} D2C brands`}
              </Typography>
            </Box>
          </CardContent>
        </Card>

        {/* Performance Trend Card */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: { xs: 250, md: 0 },
            overflow: 'hidden',
          }}
        >
          <CardContent
            sx={{
              p: '12px 16px !important',
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
            }}
          >
            <Box
              display="flex"
              justifyContent="space-between"
              alignItems="center"
              gap={1}
              mb={0.5}
              flexShrink={0}
            >
              <Box display="flex" alignItems="center" gap={0.85}>
                <TrendingUpIcon sx={{ fontSize: 19, color: '#1d63f0' }} />
                <Typography fontWeight={700} fontSize="0.95rem" color="#0f172a">
                  Performance Trend
                </Typography>
              </Box>

              <Box
                sx={{
                  display: 'inline-flex',
                  bgcolor: '#f1f5f9',
                  p: '2px',
                  borderRadius: '8px',
                  gap: 0.3,
                }}
              >
                {[
                  { label: '7D', val: 7 },
                  { label: '30D', val: 30 },
                  { label: '90D', val: 90 },
                ].map((opt) => {
                  const active = daysFilter === opt.val;
                  return (
                    <Button
                      key={opt.val}
                      size="small"
                      onClick={() => setDaysFilter(opt.val)}
                      sx={{
                        minWidth: 38,
                        height: 24,
                        px: 1,
                        borderRadius: '6px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        bgcolor: active ? '#1d63f0' : 'transparent',
                        color: active ? '#ffffff' : '#475569',
                        '&:hover': {
                          bgcolor: active ? '#1557d0' : '#e2e8f0',
                        },
                      }}
                    >
                      {opt.label}
                    </Button>
                  );
                })}
              </Box>
            </Box>

            <Box display="flex" justifyContent="flex-end" gap={2} mb={0.5} flexShrink={0}>
              {[
                { label: 'Rescue Rate', color: '#1d63f0' },
                { label: 'Contact Rate', color: '#10b981' },
                { label: 'RTO Rate', color: '#8b5cf6' },
              ].map((s) => (
                <Box key={s.label} display="flex" alignItems="center" gap={0.6}>
                  <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: s.color }} />
                  <Typography fontSize="0.72rem" fontWeight={600} color="#475569">
                    {s.label}
                  </Typography>
                </Box>
              ))}
            </Box>

            <Box sx={{ flex: 1, minHeight: 120, position: 'relative' }}>
              {trendData.length === 0 ? (
                <Box
                  height="100%"
                  display="flex"
                  alignItems="center"
                  justifyContent="center"
                  color="text.secondary"
                >
                  <Typography variant="caption">
                    No NDR events in the selected {daysFilter > 0 ? `${daysFilter}-day` : ''} window — switch to 30D or 90D.
                  </Typography>
                </Box>
              ) : (
                <Box sx={{ position: 'absolute', inset: 0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendData} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f6" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(value: number, name: string) => [`${value}%`, name]}
                        contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: '0.78rem' }}
                      />
                      <Line
                        type="monotone"
                        dataKey="rescueRate"
                        name="Rescue Rate"
                        stroke="#1d63f0"
                        strokeWidth={2.4}
                        dot={{ r: 3.5, fill: '#1d63f0' }}
                        activeDot={{ r: 5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="contactRate"
                        name="Contact Rate"
                        stroke="#10b981"
                        strokeWidth={2.4}
                        dot={{ r: 3.5, fill: '#10b981' }}
                        activeDot={{ r: 5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="rtoRate"
                        name="RTO Rate"
                        stroke="#8b5cf6"
                        strokeWidth={2.2}
                        dot={{ r: 3.5, fill: '#8b5cf6' }}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </Box>
              )}
            </Box>
          </CardContent>
        </Card>
      </Box>

      {/* Row 3: Language Distribution + Top NDR Reasons + Key Insights */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            md: 'minmax(0, 1fr) minmax(0, 1.25fr) minmax(0, 1fr)',
          },
          gap: 1.25,
          flex: { xs: 'none', md: '1 1 0%' },
          minHeight: 0,
        }}
      >
        {/* Card 1: Language Distribution */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: { xs: 230, md: 0 },
            overflow: 'hidden',
          }}
        >
          <CardContent
            sx={{
              p: '12px 16px !important',
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
            }}
          >
            <Box display="flex" alignItems="center" gap={0.85} mb={0.75} flexShrink={0}>
              <LanguageIcon sx={{ fontSize: 19, color: '#1d63f0' }} />
              <Typography fontWeight={700} fontSize="0.93rem" color="#0f172a">
                Language Distribution
              </Typography>
            </Box>

            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1.5,
              }}
            >
              <Box sx={{ width: { xs: 120, md: 108, lg: 132 }, height: { xs: 120, md: 108, lg: 132 }, position: 'relative', flexShrink: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={langPieData}
                      dataKey="count"
                      nameKey="label"
                      innerRadius="62%"
                      outerRadius="90%"
                      stroke="none"
                      paddingAngle={langPieData.length > 1 ? 2 : 0}
                    >
                      {langPieData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: number, name: string) => [val.toLocaleString(), name]} />
                  </PieChart>
                </ResponsiveContainer>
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
                  <Typography fontWeight={800} fontSize="1.15rem" lineHeight={1.05} color="#0f172a">
                    {totalLangChats.toLocaleString()}
                  </Typography>
                  <Typography fontSize="0.63rem" color="#64748b" fontWeight={600}>
                    Conversations
                  </Typography>
                </Box>
              </Box>

              <Box flex={1} minWidth={0} display="flex" flexDirection="column" gap={0.85}>
                {langRows.map((l) => (
                  <Box key={l.code} display="flex" alignItems="center" justifyContent="space-between" gap={0.75}>
                    <Box display="flex" alignItems="center" gap={0.75} minWidth={0}>
                      <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: l.color, flexShrink: 0 }} />
                      <Typography fontSize="0.78rem" fontWeight={500} color="#334155" noWrap>
                        {l.label}
                      </Typography>
                    </Box>
                    <Typography fontSize="0.79rem" fontWeight={700} color="#0f172a">
                      {l.pct}%
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          </CardContent>
        </Card>

        {/* Card 2: Top NDR Reasons */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: { xs: 230, md: 0 },
            overflow: 'hidden',
          }}
        >
          <CardContent
            sx={{
              p: '12px 16px !important',
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
            }}
          >
            <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.75} flexShrink={0}>
              <Box display="flex" alignItems="center" gap={0.85}>
                <EqualizerIcon sx={{ fontSize: 19, color: '#1d63f0' }} />
                <Typography fontWeight={700} fontSize="0.93rem" color="#0f172a">
                  Top NDR Reasons
                </Typography>
              </Box>
              <Typography fontSize="0.72rem" color="#64748b" fontWeight={600}>
                {totalReasons.toLocaleString()} events
              </Typography>
            </Box>

            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-evenly',
                gap: 0.5,
              }}
            >
              {reasonBars.length === 0 ? (
                <Typography variant="caption" color="text.secondary" textAlign="center">
                  No NDR reasons in the selected window.
                </Typography>
              ) : (
                reasonBars.map((r) => {
                  const barWidthPct = Math.max(12, Math.round((r.pct / maxReasonPct) * 100));
                  return (
                    <MuiTooltip key={r.code} title={`${r.label}: ${r.count.toLocaleString()} shipments (${r.pct}%)`} arrow>
                      <Box display="flex" alignItems="center" gap={1.25}>
                        <Typography
                          noWrap
                          sx={{ width: 96, flexShrink: 0, fontSize: '0.76rem', color: '#334155', fontWeight: 500 }}
                        >
                          {r.label}
                        </Typography>
                        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', minWidth: 0 }}>
                          <Box
                            sx={{
                              width: `${barWidthPct}%`,
                              height: 15,
                              borderRadius: '6px',
                              background: r.gradient,
                              transition: 'width 0.3s ease',
                            }}
                          />
                        </Box>
                        <Typography
                          sx={{
                            width: 44,
                            flexShrink: 0,
                            textAlign: 'right',
                            fontSize: '0.77rem',
                            fontWeight: 700,
                            color: '#0f172a',
                          }}
                        >
                          {r.pct}%
                        </Typography>
                      </Box>
                    </MuiTooltip>
                  );
                })
              )}
            </Box>
          </CardContent>
        </Card>

        {/* Card 3: Key Insights */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: { xs: 230, md: 0 },
            overflow: 'hidden',
          }}
        >
          <CardContent
            sx={{
              p: '12px 16px !important',
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
            }}
          >
            <Box display="flex" alignItems="center" gap={0.85} mb={0.85} flexShrink={0}>
              <LightbulbOutlinedIcon sx={{ fontSize: 19, color: '#f59e0b' }} />
              <Typography fontWeight={700} fontSize="0.93rem" color="#0f172a">
                Key Insights
              </Typography>
            </Box>

            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 0.75,
              }}
            >
              {[
                {
                  bg: '#f0fdf4',
                  border: '#dcfce7',
                  iconBg: '#dcfce7',
                  iconColor: '#16a34a',
                  icon: <TrendingUpIcon sx={{ fontSize: 16 }} />,
                  title: `Rescue rate: ${rescueRate}%`,
                  sub: `${rescued.toLocaleString()} rescued from ${contacted.toLocaleString()} contacted`,
                },
                {
                  bg: '#eff6ff',
                  border: '#dbeafe',
                  iconBg: '#dbeafe',
                  iconColor: '#1d63f0',
                  icon: <AccessTimeIcon sx={{ fontSize: 16 }} />,
                  title: `Avg. time to resolve: ${metrics?.avgTimeToResolveMinutes ?? 0} min`,
                  sub: `Across ${resolved.toLocaleString()} resolved NDR recoveries`,
                },
                {
                  bg: '#faf5ff',
                  border: '#f3e8ff',
                  iconBg: '#f3e8ff',
                  iconColor: '#7c3aed',
                  icon: <SavingsIcon sx={{ fontSize: 16 }} />,
                  title: `Estimated savings: ₹${(metrics?.estimatedSavingsInr ?? 0).toLocaleString()}`,
                  sub: `Cost/rescue: ₹${metrics?.costPerRescuedShipmentInr ?? 0} (Target < ₹10)`,
                },
              ].map((insight) => (
                <Box
                  key={insight.title}
                  sx={{
                    flex: 1,
                    minHeight: 0,
                    bgcolor: insight.bg,
                    border: `1px solid ${insight.border}`,
                    borderRadius: '10px',
                    px: 1.25,
                    py: 0.65,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.15,
                  }}
                >
                  <Box
                    sx={{
                      width: 28,
                      height: 28,
                      borderRadius: '8px',
                      bgcolor: insight.iconBg,
                      color: insight.iconColor,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {insight.icon}
                  </Box>
                  <Box minWidth={0}>
                    <Typography fontWeight={700} fontSize="0.79rem" color="#0f172a" noWrap>
                      {insight.title}
                    </Typography>
                    <Typography fontSize="0.7rem" color="#475569" noWrap>
                      {insight.sub}
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Box>
          </CardContent>
        </Card>
      </Box>
    </Box>
  );
}
