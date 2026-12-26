import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  InputAdornment,
  LinearProgress,
  Pagination,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import TimelineIcon from '@mui/icons-material/Timeline';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import SearchIcon from '@mui/icons-material/Search';
import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LanguageIcon from '@mui/icons-material/Language';
import CurrencyRupeeIcon from '@mui/icons-material/CurrencyRupee';
import SyncIcon from '@mui/icons-material/Sync';
import CloseIcon from '@mui/icons-material/Close';
import { api, type DashboardMetrics } from '../api/endpoints';
import { StatusChip } from '../components/StatusChip';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';

interface ShipmentPickerRow {
  id: string;
  awb: string;
  status: string;
  updatedAt: string;
  optedOut: boolean;
  brand: { name: string };
  ndrs: Array<{ attemptedAt?: string; reasonCode?: string }>;
  recoveryOutcomes: Array<{ outcome: string }>;
}

interface TimelineResponse {
  awb: string;
  brand: string;
  status: string;
  paymentMode: string;
  codAmount?: number;
  addressCity?: string;
  addressPincode?: string;
  customerNameMasked?: string;
  customerPhoneMasked?: string;
  language?: string;
  conversationId?: string | null;
  recoveryAction?: string | null;
  aiCostInr?: number;
  optedOut: boolean;
  timeline: Array<{
    id: string;
    source: string;
    eventType: string;
    detail: string;
    occurredAt: string;
  }>;
  writebacks: Array<{
    id: string;
    operationId: string;
    idempotencyKey: string;
    actionType: string;
    status: string;
    attemptCount: number;
    reconciledAt: string | null;
  }>;
}

const BRAND_MINI: Record<string, { bg: string; color: string; border: string; label: string }> = {
  Wakefit: { bg: '#4f46e5', color: '#ffffff', border: '#4338ca', label: 'wakefit' },
  Bewakoof: { bg: '#facc15', color: '#0f172a', border: '#eab308', label: 'Bwkf' },
  'Lenskart Lite': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', label: 'LK' },
  Mamaearth: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', label: 'mama' },
  Plum: { bg: '#faf5ff', color: '#7e22ce', border: '#e9d5ff', label: 'plum' },
  boAt: { bg: '#0f172a', color: '#ffffff', border: '#0f172a', label: 'boAt' },
  Snitch: { bg: '#18181b', color: '#ffffff', border: '#27272a', label: 'SNTCH' },
  'Sugar Cosmetics': { bg: '#fdf4ff', color: '#86198f', border: '#f5d0fe', label: 'SUGAR' },
  'Bombay Shaving Co': { bg: '#f0fdfa', color: '#0f766e', border: '#99f6e4', label: 'BSC' },
  'The Souled Store': { bg: '#fff1f2', color: '#be123c', border: '#fecdd3', label: 'TSS' },
};

const LANG_LABEL: Record<string, string> = {
  EN: 'English',
  en: 'English',
  HI: 'Hindi',
  hi: 'Hindi',
  HINGLISH: 'Hinglish',
  hinglish: 'Hinglish',
  TA: 'Tamil',
  ta: 'Tamil',
};

function BrandBadgeBox({ name, size = 32 }: { name: string; size?: number }) {
  const b = BRAND_MINI[name] ?? { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', label: name.slice(0, 4) };
  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: size >= 40 ? '10px' : '8px',
        bgcolor: b.bg,
        color: b.color,
        border: `1px solid ${b.border}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 800,
        fontSize: size >= 40 ? '0.68rem' : '0.56rem',
        letterSpacing: '-0.02em',
        flexShrink: 0,
      }}
    >
      {b.label}
    </Box>
  );
}

function formatRelTime(iso?: string): string {
  if (!iso) return '—';
  const diffMin = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.round(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return `${days}d ago`;
}

function formatEventTitle(eventType: string): string {
  switch (eventType) {
    case 'NDR_RECORDED':
    case 'DELIVERY_FAILED':
      return 'Delivery Attempt Failed';
    case 'AI_GREETING_SENT':
      return 'AI Recovery Outreach Sent';
    case 'CUSTOMER_REPLY':
      return 'Customer Response';
    case 'HUMAN_TAKEOVER':
      return 'Human Takeover Initiated';
    case 'TAKEOVER_RESOLVED':
    case 'RECOVERY_COMPLETED':
      return 'Recovery Completed';
    case 'REATTEMPT_SCHEDULED':
      return 'Reattempt Scheduled in TMS';
    case 'ADDRESS_UPDATED':
      return 'Address Updated in TMS';
    case 'PREPAID_CONVERSION':
      return 'Prepaid Payment Link Issued';
    case 'RTO_CONFIRMED':
      return 'RTO Confirmed in TMS';
    case 'CUSTOMER_OPTED_OUT':
      return 'Customer Opted Out (STOP)';
    default:
      return eventType
        .toLowerCase()
        .split('_')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
  }
}

function formatActionLabel(action?: string | null, status?: string): string {
  const key = action || status || '';
  if (!key || key === 'NDR') return 'Awaiting Customer';
  return key
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function TimelineKpiCard({
  value,
  title,
  pillText,
  bg,
  border,
  accent,
  icon,
}: {
  value: string | number;
  title: string;
  pillText: string;
  bg: string;
  border: string;
  accent: string;
  icon: ReactNode;
}) {
  return (
    <Card
      className="kpi-card-hover"
      sx={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '13px',
        bgcolor: bg,
        border: `1px solid ${border}`,
        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
      }}
    >
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          width: '46%',
          height: '66%',
          pointerEvents: 'none',
          opacity: 0.7,
        }}
      >
        <svg viewBox="0 0 120 60" width="100%" height="100%" preserveAspectRatio="none">
          <path d="M0,50 C30,40 60,18 120,8 L120,60 L0,60 Z" fill={accent} fillOpacity="0.12" />
          <path d="M0,50 C30,40 60,18 120,8" fill="none" stroke={accent} strokeOpacity="0.28" strokeWidth="2" />
        </svg>
      </Box>

      <CardContent
        sx={{
          p: '10px 14px !important',
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Box display="flex" alignItems="center" gap={1.25} minWidth={0}>
          <Box
            sx={{
              width: 38,
              height: 38,
              borderRadius: '10px',
              bgcolor: '#ffffff',
              border: `1px solid ${border}`,
              color: accent,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {icon}
          </Box>
          <Box minWidth={0}>
            <Typography fontWeight={800} fontSize={{ xs: '1.2rem', md: '1.4rem' }} lineHeight={1.08} color="#0f172a">
              {value}
            </Typography>
            <Typography fontSize="0.74rem" fontWeight={600} color="#475569" noWrap mt={0.15}>
              {title}
            </Typography>
          </Box>
        </Box>

        <Chip
          size="small"
          label={pillText}
          sx={{
            height: 20,
            fontSize: '0.67rem',
            fontWeight: 700,
            bgcolor: '#ffffff',
            color: accent,
            border: `1px solid ${border}`,
            flexShrink: 0,
          }}
        />
      </CardContent>
    </Card>
  );
}

export function ShipmentTimelinePage() {
  const { awb: paramAwb } = useParams<{ awb?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialAwb = paramAwb || searchParams.get('awb') || 'DLVSAMPLE100000';
  const [selectedAwb, setSelectedAwb] = useState(initialAwb);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [pickerPage, setPickerPage] = useState(1);
  const pickerLimit = 5;

  const cachedPicker = api.peekShipments<{ data: ShipmentPickerRow[]; total: number; totalPages: number }>({
    awb: appliedSearch,
    status: statusFilter,
    page: pickerPage,
    limit: pickerLimit,
  });

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(() => api.peekMetrics() ?? null);
  const [shipments, setShipments] = useState<ShipmentPickerRow[]>(() => cachedPicker?.data ?? []);
  const [pickerTotal, setPickerTotal] = useState<number>(() => cachedPicker?.total ?? 0);
  const [pickerTotalPages, setPickerTotalPages] = useState<number>(() => cachedPicker?.totalPages ?? 1);
  const [pickerLoading, setPickerLoading] = useState<boolean>(() => !cachedPicker);

  const [data, setData] = useState<TimelineResponse | null>(
    () => api.peekShipmentTimeline<TimelineResponse>(initialAwb) ?? null
  );
  const [error, setError] = useState<string | null>(null);
  const [eventPage, setEventPage] = useState(1);
  const eventsPerPage = 4;

  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [reconciling, setReconciling] = useState(false);

  const loadPicker = useCallback(async (force = false) => {
    setPickerLoading(true);
    try {
      const [listRes, mRes] = await Promise.all([
        api.getShipments<{ data: ShipmentPickerRow[]; total: number; totalPages: number }>(
          {
            awb: appliedSearch,
            status: statusFilter,
            page: pickerPage,
            limit: pickerLimit,
          },
          force
        ),
        api.getMetrics(force),
      ]);
      setShipments(listRes.data ?? []);
      setPickerTotal(listRes.total ?? 0);
      setPickerTotalPages(Math.max(1, listRes.totalPages ?? 1));
      setMetrics(mRes);
    } finally {
      setPickerLoading(false);
    }
  }, [appliedSearch, statusFilter, pickerPage, pickerLimit]);

  const loadTimeline = useCallback(async (awb: string, force = false) => {
    if (!awb.trim()) return;
    const target = awb.trim();
    const cached = !force ? api.peekShipmentTimeline<TimelineResponse>(target) : undefined;
    if (cached) setData(cached);
    try {
      const res = await api.getShipmentTimeline<TimelineResponse>(target, force);
      setData(res);
      setEventPage(1);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shipment not found');
    }
  }, []);

  useEffect(() => {
    const nextAwb = paramAwb || searchParams.get('awb') || 'DLVSAMPLE100000';
    setSelectedAwb(nextAwb);
    void loadTimeline(nextAwb, false);
  }, [paramAwb, searchParams, loadTimeline]);

  useEffect(() => {
    void loadPicker(false);
  }, [loadPicker]);

  useRealtimeSocket(undefined, () => {
    void loadPicker(true);
    if (selectedAwb) void loadTimeline(selectedAwb, true);
  });

  const handleSelectShipment = (awb: string) => {
    setSelectedAwb(awb);
    setSearchParams({ awb });
    void loadTimeline(awb, false);
  };

  const handleSearchSubmit = () => {
    const q = searchInput.trim();
    setPickerPage(1);
    setAppliedSearch(q);
    if (/^DLV/i.test(q)) {
      handleSelectShipment(q.toUpperCase());
    }
  };

  const handleReconcile = async () => {
    if (!data?.awb) return;
    setReconciling(true);
    try {
      await api.reconcileShipment(data.awb);
      await loadTimeline(data.awb, true);
      await loadPicker(true);
    } finally {
      setReconciling(false);
    }
  };

  const totalShipments = metrics?.totalShipments ?? pickerTotal;
  const ndrActiveCount = Math.max(
    0,
    (metrics?.ndrEvents ?? 0) - (metrics?.rescuedShipments ?? 0) - (metrics?.rtoConfirmed ?? 0)
  );
  const timelineEvents = data?.timeline ?? [];
  const totalEventPages = Math.max(1, Math.ceil(timelineEvents.length / eventsPerPage));
  const pagedEvents = timelineEvents.slice((eventPage - 1) * eventsPerPage, eventPage * eventsPerPage);

  const startIdx = pickerTotal === 0 ? 0 : (pickerPage - 1) * pickerLimit + 1;
  const endIdx = Math.min(pickerTotal, pickerPage * pickerLimit);

  return (
    <Box className="page-viewport-shell" sx={{ gap: 1.25 }}>
      {/* Page Header */}
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} className="page-shrink-0">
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
            <TimelineIcon sx={{ fontSize: 22 }} />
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
              Shipment Timeline
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.79rem', display: 'block' }}>
              Track the complete lifecycle of shipments and recovery actions.
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* Row 1: 4 Pastel Sparkline KPI Cards */}
      <Box
        className="page-shrink-0"
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
          gap: 1.25,
        }}
      >
        <TimelineKpiCard
          value={totalShipments.toLocaleString()}
          title="Total Shipments"
          pillText={`${metrics?.activeBrands ?? 10} brands`}
          bg="#f4f8ff"
          border="#dbeafe"
          accent="#1d63f0"
          icon={<LocalShippingIcon sx={{ fontSize: 20 }} />}
        />
        <TimelineKpiCard
          value={ndrActiveCount.toLocaleString()}
          title="NDR Shipments"
          pillText={`${metrics?.ndrEvents ?? 0} events`}
          bg="#fff8f1"
          border="#fed7aa"
          accent="#ea580c"
          icon={<WarningAmberIcon sx={{ fontSize: 20 }} />}
        />
        <TimelineKpiCard
          value={`${metrics?.rescuePercentage ?? 0}%`}
          title="Recovery Success Rate"
          pillText={`${metrics?.rescuedShipments ?? 0} rescued`}
          bg="#f0fdf9"
          border="#ccfbf1"
          accent="#10b981"
          icon={<CheckCircleIcon sx={{ fontSize: 20 }} />}
        />
        <TimelineKpiCard
          value={`${metrics?.avgTimeToResolveMinutes ?? 0}m`}
          title="Avg Resolution Time"
          pillText={`${metrics?.resolvedShipments ?? 0} resolved`}
          bg="#faf5ff"
          border="#e9d5ff"
          accent="#7c3aed"
          icon={<AccessTimeIcon sx={{ fontSize: 20 }} />}
        />
      </Box>

      {error && (
        <Alert severity="warning" className="page-shrink-0" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Row 2: Left Shipment List Picker + Right Lifecycle Timeline */}
      <Box
        className="page-split-row"
        sx={{
          gridTemplateColumns: { xs: '1fr', md: '375px minmax(0, 1fr)' },
          gap: '12px !important',
        }}
      >
        {/* Left Card: Filters + Search + Shipments Picker */}
        <Card
          className="page-fill-card"
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          }}
        >
          <Box sx={{ px: 1.5, pt: 1.35, pb: 1, borderBottom: '1px solid #f1f5f9', flexShrink: 0 }}>
            <Box display="flex" alignItems="center" gap={0.85} mb={1}>
              <Box display="flex" alignItems="center" gap={0.5} flexShrink={0}>
                <FilterAltOutlinedIcon sx={{ fontSize: 16, color: '#475569' }} />
                <Typography fontWeight={700} fontSize="0.82rem" color="#0f172a">
                  Filters
                </Typography>
              </Box>
              <TextField
                fullWidth
                size="small"
                placeholder="Search AWB (press Enter)..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSearchSubmit();
                }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ fontSize: 15, color: '#94a3b8' }} />
                    </InputAdornment>
                  ),
                }}
                sx={{ '& .MuiOutlinedInput-root': { height: 32, fontSize: '0.77rem', borderRadius: '8px', bgcolor: '#f8fafc' } }}
              />
              <Tooltip title="Refresh shipments list">
                <IconButton
                  size="small"
                  onClick={() => void loadPicker(true)}
                  sx={{ border: '1px solid #e2e8f0', borderRadius: '8px', p: 0.65 }}
                >
                  <CalendarTodayOutlinedIcon sx={{ fontSize: 15, color: '#475569' }} />
                </IconButton>
              </Tooltip>
            </Box>

            <Box display="flex" gap={0.5} flexWrap="wrap">
              {[
                { label: `All (${totalShipments})`, val: '' },
                { label: `NDR (${ndrActiveCount})`, val: 'NDR' },
                { label: `Recovered (${metrics?.rescuedShipments ?? 0})`, val: 'REATTEMPT_SCHEDULED' },
                { label: `RTO (${metrics?.rtoConfirmed ?? 0})`, val: 'RTO_CONFIRMED' },
              ].map((pill) => {
                const active = statusFilter === pill.val;
                return (
                  <Button
                    key={pill.label}
                    size="small"
                    onClick={() => {
                      setStatusFilter(pill.val);
                      setPickerPage(1);
                    }}
                    sx={{
                      height: 24,
                      px: 1.05,
                      borderRadius: '999px',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      textTransform: 'none',
                      bgcolor: active ? '#1d63f0' : '#f1f5f9',
                      color: active ? '#ffffff' : '#334155',
                      '&:hover': { bgcolor: active ? '#1557d0' : '#e2e8f0' },
                    }}
                  >
                    {pill.label}
                  </Button>
                );
              })}
            </Box>
          </Box>

          {/* Shipment Picker Rows */}
          <Box sx={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            {pickerLoading && (
              <LinearProgress sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2 }} />
            )}
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: shipments.length >= pickerLimit ? 'space-between' : 'flex-start',
                py: 0.4,
              }}
            >
              {shipments.map((s) => {
                const active = selectedAwb === s.awb;
                const displaySt = s.optedOut
                  ? 'CUSTOMER_OPTED_OUT'
                  : s.recoveryOutcomes[0]?.outcome ?? s.status;
                const ts = s.ndrs[0]?.attemptedAt ?? s.updatedAt;
                return (
                  <Box
                    key={s.id}
                    onClick={() => handleSelectShipment(s.awb)}
                    sx={{
                      cursor: 'pointer',
                      px: 1.5,
                      py: 0.9,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                      borderLeft: active ? '3px solid #1d63f0' : '3px solid transparent',
                      bgcolor: active ? '#eff6ff' : 'transparent',
                      borderBottom: '1px solid #f8fafc',
                      '&:hover': { bgcolor: active ? '#eff6ff' : '#f8fafc' },
                    }}
                  >
                    <Box display="flex" alignItems="center" gap={1.15} minWidth={0}>
                      <BrandBadgeBox name={s.brand.name} size={32} />
                      <Box minWidth={0}>
                        <Typography fontWeight={700} fontSize="0.81rem" color="#0f172a" noWrap>
                          {s.awb}
                        </Typography>
                        <Typography fontSize="0.7rem" color="#64748b" noWrap>
                          {s.brand.name}
                        </Typography>
                      </Box>
                    </Box>

                    <Box display="flex" alignItems="center" gap={0.85} flexShrink={0}>
                      <StatusChip value={displaySt} />
                      <Typography fontSize="0.69rem" color="#64748b" fontWeight={500}>
                        {formatRelTime(ts)}
                      </Typography>
                      {active && <ChevronRightIcon sx={{ fontSize: 16, color: '#1d63f0' }} />}
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </Box>

          {/* Picker Footer Pagination */}
          <Box
            sx={{
              px: 1.5,
              py: 0.75,
              borderTop: '1px solid #f1f5f9',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexShrink: 0,
            }}
          >
            <Typography fontSize="0.7rem" color="#64748b">
              Showing {startIdx}–{endIdx} of {pickerTotal.toLocaleString()}
            </Typography>
            <Pagination
              size="small"
              shape="rounded"
              siblingCount={0}
              boundaryCount={1}
              count={pickerTotalPages}
              page={pickerPage}
              onChange={(_e, p) => setPickerPage(p)}
              color="primary"
            />
          </Box>
        </Card>

        {/* Right Card: Selected Shipment Lifecycle Timeline */}
        <Card
          className="page-fill-card"
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          }}
        >
          {data ? (
            <CardContent
              sx={{
                p: '14px 18px !important',
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 1.25,
              }}
            >
              {/* Shipment Header Strip */}
              <Box
                display="flex"
                justifyContent="space-between"
                alignItems="center"
                flexWrap="wrap"
                gap={1.25}
                pb={1.2}
                borderBottom="1px solid #f1f5f9"
                flexShrink={0}
              >
                <Box display="flex" alignItems="center" gap={1.4} minWidth={0}>
                  <BrandBadgeBox name={data.brand} size={46} />
                  <Box minWidth={0}>
                    <Box display="flex" alignItems="center" gap={1}>
                      <Typography fontWeight={800} fontSize="1.05rem" color="#0f172a">
                        {data.awb}
                      </Typography>
                      <StatusChip value={data.recoveryAction ?? data.status} />
                    </Box>
                    <Typography fontSize="0.76rem" color="#64748b" noWrap mt={0.2}>
                      {data.brand} &nbsp;•&nbsp; AWB: {data.awb}
                      {data.customerPhoneMasked
                        ? ` • Customer: ${data.customerPhoneMasked}`
                        : data.customerNameMasked
                          ? ` • Customer: ${data.customerNameMasked}`
                          : ''}
                    </Typography>
                  </Box>
                </Box>

                <Box display="flex" alignItems="center" gap={1}>
                  {data.conversationId && (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => navigate(`/conversations/${data.conversationId}`)}
                      sx={{
                        height: 32,
                        px: 1.4,
                        borderRadius: '8px',
                        borderColor: '#bfdbfe',
                        color: '#1d4ed8',
                        fontWeight: 600,
                        fontSize: '0.76rem',
                        textTransform: 'none',
                      }}
                    >
                      Open Chat
                    </Button>
                  )}
                  <Button
                    size="small"
                    variant="outlined"
                    endIcon={<OpenInNewIcon sx={{ fontSize: 15, color: '#1d63f0' }} />}
                    onClick={() => setDetailsModalOpen(true)}
                    sx={{
                      height: 32,
                      px: 1.5,
                      borderRadius: '8px',
                      borderColor: '#cbd5e1',
                      color: '#0f172a',
                      fontWeight: 600,
                      fontSize: '0.76rem',
                      textTransform: 'none',
                    }}
                  >
                    View Details
                  </Button>
                </Box>
              </Box>

              {/* Vertical Connected Timeline Events */}
              <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <Box display="flex" justifyContent="space-between" alignItems="center" mb={1.25} flexShrink={0}>
                  <Box display="flex" alignItems="center" gap={0.85}>
                    <AccessTimeIcon sx={{ fontSize: 18, color: '#1d63f0' }} />
                    <Typography fontWeight={700} fontSize="0.93rem" color="#0f172a">
                      Shipment Lifecycle Timeline
                    </Typography>
                  </Box>
                  {totalEventPages > 1 && (
                    <Box display="flex" alignItems="center" gap={0.5}>
                      <Typography fontSize="0.72rem" color="#64748b">
                        Page {eventPage}/{totalEventPages}
                      </Typography>
                      <IconButton
                        size="small"
                        disabled={eventPage <= 1}
                        onClick={() => setEventPage((p) => p - 1)}
                        sx={{ border: '1px solid #e2e8f0', p: 0.25 }}
                      >
                        <ChevronLeftIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        disabled={eventPage >= totalEventPages}
                        onClick={() => setEventPage((p) => p + 1)}
                        sx={{ border: '1px solid #e2e8f0', p: 0.25 }}
                      >
                        <ChevronRightIcon fontSize="small" />
                      </IconButton>
                    </Box>
                  )}
                </Box>

                <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', overflowY: 'auto', pr: 0.5 }}>
                  {pagedEvents.length === 0 ? (
                    <Typography variant="body2" color="text.secondary" py={3} textAlign="center">
                      No timeline events logged yet for {data.awb}.
                    </Typography>
                  ) : (
                    pagedEvents.map((ev, idx) => {
                      const isLast = idx === pagedEvents.length - 1;
                      const isTakeover = ev.source === 'OPS_DESK' || ev.eventType.includes('TAKEOVER');
                      const isSuccess =
                        ev.eventType.includes('COMPLETED') ||
                        ev.eventType.includes('RESOLVED') ||
                        ev.eventType.includes('NDR_RECORDED');
                      const nodeColor = isSuccess ? '#10b981' : isTakeover ? '#1d63f0' : '#2563eb';

                      return (
                        <Box key={ev.id} display="flex" alignItems="flex-start" gap={1.5}>
                          {/* Left Circle + Connecting Line */}
                          <Box display="flex" flexDirection="column" alignItems="center" flexShrink={0}>
                            <Box
                              sx={{
                                width: 28,
                                height: 28,
                                borderRadius: '50%',
                                bgcolor: nodeColor,
                                color: '#ffffff',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                boxShadow: `0 0 0 4px ${isSuccess ? '#ecfdf5' : '#eff6ff'}`,
                              }}
                            >
                              {isTakeover ? (
                                <SupportAgentIcon sx={{ fontSize: 15 }} />
                              ) : (
                                <CheckCircleIcon sx={{ fontSize: 15 }} />
                              )}
                            </Box>
                            {!isLast && (
                              <Box sx={{ width: 2, height: 30, bgcolor: '#cbd5e1', my: 0.4 }} />
                            )}
                          </Box>

                          {/* Event Copy + Timestamp */}
                          <Box
                            flex={1}
                            minWidth={0}
                            display="flex"
                            justifyContent="space-between"
                            alignItems="flex-start"
                            gap={1.5}
                            pb={isLast ? 0 : 1.75}
                          >
                            <Box minWidth={0}>
                              <Typography fontWeight={700} fontSize="0.86rem" color="#0f172a" lineHeight={1.2}>
                                {formatEventTitle(ev.eventType)}
                              </Typography>
                              <Typography fontSize="0.76rem" color="#64748b" mt={0.25} noWrap>
                                {ev.detail}
                              </Typography>
                            </Box>

                            <Typography
                              fontSize="0.73rem"
                              color="#64748b"
                              fontWeight={500}
                              sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                            >
                              {new Date(ev.occurredAt).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}{' '}
                              •{' '}
                              {new Date(ev.occurredAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </Typography>
                          </Box>
                        </Box>
                      );
                    })
                  )}
                </Box>
              </Box>

              {/* Bottom 3 Summary Tiles: Recovery Action / Language / INR Cost */}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
                  gap: 1.25,
                  flexShrink: 0,
                }}
              >
                {[
                  {
                    icon: <Inventory2OutlinedIcon sx={{ fontSize: 19, color: '#1d63f0' }} />,
                    label: 'Recovery Action',
                    val: formatActionLabel(data.recoveryAction, data.status),
                  },
                  {
                    icon: <LanguageIcon sx={{ fontSize: 19, color: '#1d63f0' }} />,
                    label: 'Language',
                    val: LANG_LABEL[data.language ?? 'EN'] ?? data.language ?? 'English',
                  },
                  {
                    icon: <CurrencyRupeeIcon sx={{ fontSize: 19, color: '#1d63f0' }} />,
                    label: 'INR Cost',
                    val: `₹${(data.aiCostInr ?? 0).toFixed(2)}`,
                  },
                ].map((tile) => (
                  <Box
                    key={tile.label}
                    sx={{
                      bgcolor: '#f4f7fb',
                      border: '1px solid #e2e8f0',
                      borderRadius: '11px',
                      px: 1.5,
                      py: 1.15,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.25,
                    }}
                  >
                    <Box
                      sx={{
                        width: 34,
                        height: 34,
                        borderRadius: '9px',
                        bgcolor: '#ffffff',
                        border: '1px solid #dbeafe',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {tile.icon}
                    </Box>
                    <Box minWidth={0}>
                      <Typography fontSize="0.72rem" color="#64748b" fontWeight={500}>
                        {tile.label}
                      </Typography>
                      <Typography fontWeight={800} fontSize="0.88rem" color="#0f172a" noWrap>
                        {tile.val}
                      </Typography>
                    </Box>
                  </Box>
                ))}
              </Box>
            </CardContent>
          ) : (
            <Box flex={1} display="flex" alignItems="center" justifyContent="center">
              <Typography color="text.secondary">Select a shipment to inspect its timeline.</Typography>
            </Box>
          )}
        </Card>
      </Box>

      {/* Details & Idempotent TMS Writebacks Modal */}
      <Dialog
        open={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        maxWidth="sm"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 3 } } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography fontWeight={700}>
            {data?.awb} — Shipment Details &amp; TMS Write-Backs
          </Typography>
          <IconButton size="small" onClick={() => setDetailsModalOpen(false)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {data && (
            <Box display="flex" flexDirection="column" gap={1.25}>
              <Box display="flex" flexWrap="wrap" gap={1}>
                <StatusChip value={data.status} />
                <Chip size="small" label={`Payment: ${data.paymentMode}${data.codAmount ? ` (₹${data.codAmount})` : ''}`} variant="outlined" />
                {data.addressCity && (
                  <Chip size="small" label={`${data.addressCity} (${data.addressPincode ?? ''})`} variant="outlined" />
                )}
                {data.optedOut && <Chip size="small" label="Opted Out" color="error" />}
              </Box>

              <Divider />
              <Typography variant="subtitle2" fontWeight={700}>
                Idempotent TMS Write-Backs ({data.writebacks.length})
              </Typography>
              {data.writebacks.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No TMS mutations recorded yet for this AWB.
                </Typography>
              ) : (
                data.writebacks.map((wb) => (
                  <Box key={wb.id} p={1.1} bgcolor="#f8fafc" border="1px solid #e2e8f0" borderRadius={2}>
                    <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.35}>
                      <Typography variant="caption" fontWeight={700}>
                        {wb.actionType}
                      </Typography>
                      <StatusChip value={wb.status} />
                    </Box>
                    <Typography variant="caption" fontFamily="monospace" color="text.secondary" display="block">
                      Op: {wb.operationId}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Attempts: {wb.attemptCount}{' '}
                      {wb.reconciledAt ? `• Reconciled ${new Date(wb.reconciledAt).toLocaleString()}` : ''}
                    </Typography>
                  </Box>
                ))
              )}
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            variant="outlined"
            size="small"
            disabled={reconciling}
            startIcon={<SyncIcon />}
            onClick={() => void handleReconcile()}
            sx={{ textTransform: 'none' }}
          >
            {reconciling ? 'Reconciling...' : 'Reconcile from TMS'}
          </Button>
          <Button onClick={() => setDetailsModalOpen(false)} sx={{ textTransform: 'none' }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
