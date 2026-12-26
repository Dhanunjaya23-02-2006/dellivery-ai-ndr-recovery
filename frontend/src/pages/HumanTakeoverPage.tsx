import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Pagination,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import ForumIcon from '@mui/icons-material/Forum';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import GroupIcon from '@mui/icons-material/Group';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import PersonIcon from '@mui/icons-material/Person';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import StarIcon from '@mui/icons-material/Star';
import BarChartIcon from '@mui/icons-material/BarChart';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CloseIcon from '@mui/icons-material/Close';
import { api, type DashboardMetrics } from '../api/endpoints';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';

interface TakeoverRow {
  id: string;
  reason: string;
  status: 'PENDING' | 'ACTIVE' | 'RESOLVED';
  assignedOperator: string | null;
  takenOverAt: string;
  shipment: {
    awb: string;
    codAmount: number;
    addressCity: string;
    customerNameMasked: string;
    customerPhoneMasked?: string;
    brand: { name: string };
  };
  conversation: {
    id: string;
    status?: string;
    detectedLanguage: string | null;
    ndr?: { reasonCode: string };
    messages: Array<{ rawText: string }>;
  };
}

const LANG_PILLS: Record<string, { label: string; bg: string; color: string; border: string }> = {
  EN: { label: 'English', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  HI: { label: 'Hindi', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  HINGLISH: { label: 'Hinglish', bg: '#f3e8ff', color: '#7e22ce', border: '#e9d5ff' },
  TA: { label: 'Tamil', bg: '#fff7ed', color: '#c2410c', border: '#fed7aa' },
};

function formatAge(takenOverAt: string): { label: string; minutes: number } {
  const diffMin = Math.max(1, Math.round((Date.now() - new Date(takenOverAt).getTime()) / 60000));
  if (diffMin < 60) return { label: `${diffMin}m`, minutes: diffMin };
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return { label: m > 0 ? `${h}h ${m}m` : `${h}h`, minutes: diffMin };
}

function derivePriority(row: TakeoverRow, ageMin: number): 'High' | 'Medium' | 'Low' {
  const lower = row.reason.toLowerCase();
  if (ageMin >= 120 || lower.includes('tms') || lower.includes('abuse') || lower.includes('no_response')) {
    return 'High';
  }
  if (ageMin >= 45 || row.shipment.codAmount >= 700) {
    return 'Medium';
  }
  return 'Low';
}

function formatIssueType(row: TakeoverRow): string {
  const r = row.reason.toLowerCase();
  if (r.includes('no_response') || r.includes('reminder')) return 'No Response';
  if (r.includes('tms')) return 'TMS Sync Failed';
  if (r.includes('address') || row.conversation.ndr?.reasonCode === 'ADDRESS_ISSUE') return 'Address Issue';
  if (r.includes('abuse')) return 'Escalated Safety';
  if (r.includes('manual')) return 'Manual Takeover';
  return row.conversation.ndr?.reasonCode?.replace(/_/g, ' ') ?? row.reason;
}

function TakeoverKpiCard({
  value,
  title,
  badgeText,
  bg,
  border,
  accent,
  icon,
}: {
  value: string | number;
  title: string;
  badgeText?: string;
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
          gap: 1.25,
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

        {badgeText && (
          <Chip
            size="small"
            label={badgeText}
            sx={{
              height: 20,
              fontSize: '0.67rem',
              fontWeight: 700,
              bgcolor: '#ecfdf5',
              color: '#047857',
              border: '1px solid #a7f3d0',
              flexShrink: 0,
            }}
          />
        )}
      </CardContent>
    </Card>
  );
}

function AgentVectorThumb() {
  return (
    <Box
      sx={{
        width: 112,
        height: 76,
        borderRadius: '10px',
        background: 'linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%)',
        border: '1px solid #e2e8f0',
        display: { xs: 'none', sm: 'flex' },
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg viewBox="0 0 120 82" width="100%" height="100%" aria-label="Ops Support Specialist">
        <circle cx="44" cy="27" r="13" fill="#0f2d63" />
        <circle cx="44" cy="29" r="9.5" fill="#fde68a" />
        <path d="M26 70c0-13 8-22 18-22s18 9 18 22Z" fill="#1d63f0" />
        <text x="44" y="64" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="800" fontFamily="sans-serif">
          D
        </text>
        <path d="M33 27a11 11 0 0 1 22 0" fill="none" stroke="#1d63f0" strokeWidth="2.5" />
        <rect x="64" y="44" width="38" height="24" rx="4" fill="#334155" />
        <rect x="67" y="47" width="32" height="16" rx="2" fill="#60a5fa" opacity="0.8" />
        <rect x="76" y="14" width="30" height="16" rx="5" fill="#dbeafe" />
        <circle cx="85" cy="22" r="1.8" fill="#1d63f0" />
        <circle cx="91" cy="22" r="1.8" fill="#1d63f0" />
        <circle cx="97" cy="22" r="1.8" fill="#1d63f0" />
      </svg>
    </Box>
  );
}

export function HumanTakeoverPage() {
  const cachedInit = api.peekTakeovers<{ data: TakeoverRow[] }>();
  const cachedBrands = api.peekBrands<{ data: Array<{ name: string }> }>();

  const [items, setItems] = useState<TakeoverRow[]>(() => cachedInit?.data ?? []);
  const [brands, setBrands] = useState<string[]>(() => (cachedBrands?.data ?? []).map((b) => b.name));
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(() => api.peekMetrics() ?? null);

  const [tabFilter, setTabFilter] = useState<'all' | 'high' | 'pending'>('all');
  const [langFilter, setLangFilter] = useState('');
  const [ageFilter, setAgeFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [sortBy, setSortBy] = useState<'oldest' | 'newest' | 'priority'>('oldest');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [playbookOpen, setPlaybookOpen] = useState(false);
  const [snack, setSnack] = useState<{ severity: 'info' | 'success'; message: string } | null>(null);

  const perPage = typeof window !== 'undefined' && window.innerHeight < 780 ? 4 : 5;
  const navigate = useNavigate();

  const load = useCallback(async (force = false) => {
    const [res, m] = await Promise.all([api.getTakeovers(undefined, force), api.getMetrics(force)]);
    setItems(res.data ?? []);
    setMetrics(m);
  }, []);

  useEffect(() => {
    void load(false);
    void api.getBrands().then((res) => {
      setBrands((res.data ?? []).map((b: { name: string }) => b.name));
    });
  }, [load]);

  useRealtimeSocket(undefined, () => {
    void load(true);
  });

  const enriched = useMemo(() => {
    return items.map((row) => {
      const age = formatAge(row.takenOverAt);
      const priority = derivePriority(row, age.minutes);
      return { row, age, priority };
    });
  }, [items]);

  const queueItems = enriched.filter((e) => e.row.status !== 'RESOLVED');
  const highPriorityCount = queueItems.filter((e) => e.priority === 'High').length;
  const pendingCount = queueItems.filter((e) => e.row.status === 'PENDING').length;
  const inProgressCount = queueItems.filter((e) => e.row.status === 'ACTIVE').length;
  const oldestPending = queueItems.reduce<string>((maxLabel, cur) => {
    if (!maxLabel) return cur.age.label;
    return cur.age.minutes >
      (queueItems.find((q) => q.age.label === maxLabel)?.age.minutes ?? 0)
      ? cur.age.label
      : maxLabel;
  }, '');

  const contacted = metrics?.customersContacted ?? 0;
  const resolved = metrics?.resolvedShipments ?? 0;
  const autoRecoveryRate =
    contacted > 0
      ? Math.max(0, Math.round(((contacted - queueItems.length) / contacted) * 100))
      : 100;

  const filtered = useMemo(() => {
    let list = enriched.filter(({ row, age, priority }) => {
      if (tabFilter === 'high' && (priority !== 'High' || row.status === 'RESOLVED')) return false;
      if (tabFilter === 'pending' && row.status !== 'PENDING') return false;
      if (langFilter && (row.conversation.detectedLanguage ?? 'EN') !== langFilter) return false;
      if (brandFilter && row.shipment.brand.name !== brandFilter) return false;
      if (ageFilter === 'lt1' && age.minutes >= 60) return false;
      if (ageFilter === '1to3' && (age.minutes < 60 || age.minutes > 180)) return false;
      if (ageFilter === 'gt3' && age.minutes <= 180) return false;
      return true;
    });

    list = [...list].sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.row.takenOverAt).getTime() - new Date(b.row.takenOverAt).getTime();
      }
      if (sortBy === 'newest') {
        return new Date(b.row.takenOverAt).getTime() - new Date(a.row.takenOverAt).getTime();
      }
      const rank = { High: 3, Medium: 2, Low: 1 };
      return rank[b.priority] - rank[a.priority];
    });

    return list;
  }, [enriched, tabFilter, langFilter, ageFilter, brandFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const paged = filtered.slice((page - 1) * perPage, page * perPage);
  const startIdx = filtered.length === 0 ? 0 : (page - 1) * perPage + 1;
  const endIdx = Math.min(filtered.length, page * perPage);

  const handleAssignNext = () => {
    const nextItem =
      filtered.find((f) => f.row.status === 'PENDING') ??
      queueItems[0] ??
      filtered[0];
    if (!nextItem) {
      setSnack({ severity: 'info', message: 'No pending takeover conversations in queue right now.' });
      return;
    }
    navigate(`/conversations/${nextItem.row.conversation.id}`);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Box className="page-viewport-shell" sx={{ gap: 1.25 }}>
      {/* Header */}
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
            <SupportAgentIcon sx={{ fontSize: 22 }} />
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
              Human Takeover Queue
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.79rem', display: 'block' }}>
              Conversations escalated due to no-reply after 1 reminder, failed TMS reconciliation, or manual desk intervention.
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* Row 1: 4 Pastel KPI Cards */}
      <Box
        className="page-shrink-0"
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
          gap: 1.25,
        }}
      >
        <TakeoverKpiCard
          value={queueItems.length}
          title="In Queue"
          bg="#f4f8ff"
          border="#dbeafe"
          accent="#1d63f0"
          icon={<ForumIcon sx={{ fontSize: 20 }} />}
        />
        <TakeoverKpiCard
          value={oldestPending || '0m'}
          title="Oldest Pending"
          bg="#f9f5ff"
          border="#e9d5ff"
          accent="#7c3aed"
          icon={<AccessTimeIcon sx={{ fontSize: 20 }} />}
        />
        <TakeoverKpiCard
          value={`${autoRecoveryRate}%`}
          title="Auto Recovery Rate"
          badgeText={`${resolved} resolved`}
          bg="#f0fdf9"
          border="#ccfbf1"
          accent="#10b981"
          icon={<CheckCircleIcon sx={{ fontSize: 20 }} />}
        />
        <TakeoverKpiCard
          value={inProgressCount}
          title="In Progress"
          bg="#faf5ff"
          border="#e9d5ff"
          accent="#7c3aed"
          icon={<GroupIcon sx={{ fontSize: 20 }} />}
        />
      </Box>

      {/* Row 2: Left Filters Sidebar + Right Queue & Guidelines */}
      <Box
        className="page-split-row"
        sx={{
          gridTemplateColumns: { xs: '1fr', md: '264px minmax(0, 1fr)' },
          gap: '12px !important',
        }}
      >
        {/* Left: Filters & Controls */}
        <Card
          className="page-fill-card"
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          }}
        >
          <CardContent
            sx={{
              p: '13px 14px !important',
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 1.25,
            }}
          >
            <Box display="flex" flexDirection="column" gap={1.25}>
              <Box display="flex" alignItems="center" gap={0.8}>
                <FilterAltOutlinedIcon sx={{ fontSize: 18, color: '#1d63f0' }} />
                <Typography fontWeight={700} fontSize="0.92rem" color="#0f172a">
                  Filters &amp; Controls
                </Typography>
              </Box>

              {/* 3 Segmented Tab Pills */}
              <Box display="flex" gap={0.5} flexWrap="wrap">
                {[
                  { id: 'all' as const, label: `All (${items.length})` },
                  { id: 'high' as const, label: `High (${highPriorityCount})` },
                  { id: 'pending' as const, label: `Pending (${pendingCount})` },
                ].map((tab) => {
                  const active = tabFilter === tab.id;
                  return (
                    <Button
                      key={tab.id}
                      size="small"
                      onClick={() => {
                        setTabFilter(tab.id);
                        setPage(1);
                      }}
                      sx={{
                        height: 26,
                        px: 1.15,
                        borderRadius: '999px',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        textTransform: 'none',
                        bgcolor: active ? '#1d63f0' : '#f1f5f9',
                        color: active ? '#ffffff' : '#334155',
                        '&:hover': { bgcolor: active ? '#1557d0' : '#e2e8f0' },
                      }}
                    >
                      {tab.label}
                    </Button>
                  );
                })}
              </Box>

              <Box>
                <Typography fontSize="0.72rem" fontWeight={600} color="#64748b" mb={0.35}>
                  Language
                </Typography>
                <TextField
                  select
                  fullWidth
                  size="small"
                  SelectProps={{ displayEmpty: true }}
                  value={langFilter}
                  onChange={(e) => {
                    setLangFilter(e.target.value);
                    setPage(1);
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.8rem', borderRadius: '8px' } }}
                >
                  <MenuItem value="">All Languages</MenuItem>
                  <MenuItem value="EN">English</MenuItem>
                  <MenuItem value="HI">Hindi</MenuItem>
                  <MenuItem value="HINGLISH">Hinglish</MenuItem>
                  <MenuItem value="TA">Tamil</MenuItem>
                </TextField>
              </Box>

              <Box>
                <Typography fontSize="0.72rem" fontWeight={600} color="#64748b" mb={0.35}>
                  Age
                </Typography>
                <TextField
                  select
                  fullWidth
                  size="small"
                  SelectProps={{ displayEmpty: true }}
                  value={ageFilter}
                  onChange={(e) => {
                    setAgeFilter(e.target.value);
                    setPage(1);
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.8rem', borderRadius: '8px' } }}
                >
                  <MenuItem value="">Any Duration</MenuItem>
                  <MenuItem value="lt1">Under 1 Hour</MenuItem>
                  <MenuItem value="1to3">1–3 Hours</MenuItem>
                  <MenuItem value="gt3">Over 3 Hours</MenuItem>
                </TextField>
              </Box>

              <Box>
                <Typography fontSize="0.72rem" fontWeight={600} color="#64748b" mb={0.35}>
                  Brand
                </Typography>
                <TextField
                  select
                  fullWidth
                  size="small"
                  SelectProps={{ displayEmpty: true }}
                  value={brandFilter}
                  onChange={(e) => {
                    setBrandFilter(e.target.value);
                    setPage(1);
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.8rem', borderRadius: '8px' } }}
                >
                  <MenuItem value="">All Brands</MenuItem>
                  {brands.map((b) => (
                    <MenuItem key={b} value={b}>
                      {b}
                    </MenuItem>
                  ))}
                </TextField>
              </Box>

              <Box display="grid" gridTemplateColumns="1fr 1.15fr" gap={0.85} pt={0.25}>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<RefreshIcon sx={{ fontSize: 15 }} />}
                  onClick={() => void load(true)}
                  sx={{
                    height: 34,
                    borderRadius: '8px',
                    borderColor: '#cbd5e1',
                    color: '#0f172a',
                    fontWeight: 600,
                    fontSize: '0.76rem',
                    textTransform: 'none',
                  }}
                >
                  Refresh
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  startIcon={<PlayArrowIcon sx={{ fontSize: 16 }} />}
                  onClick={handleAssignNext}
                  sx={{
                    height: 34,
                    borderRadius: '8px',
                    bgcolor: '#1d63f0',
                    fontWeight: 600,
                    fontSize: '0.76rem',
                    textTransform: 'none',
                    '&:hover': { bgcolor: '#1557d0' },
                  }}
                >
                  Assign Next
                </Button>
              </Box>
            </Box>

            <Box
              sx={{
                bgcolor: '#eff6ff',
                border: '1px solid #dbeafe',
                borderRadius: '10px',
                p: 1.15,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 0.85,
              }}
            >
              <InfoOutlinedIcon sx={{ fontSize: 16, color: '#1d63f0', mt: '2px', flexShrink: 0 }} />
              <Box>
                <Typography fontWeight={700} fontSize="0.74rem" color="#1d4ed8">
                  Auto-assignment is enabled
                </Typography>
                <Typography fontSize="0.7rem" color="#334155" lineHeight={1.35}>
                  Next conversation will be assigned to an available ops agent.
                </Typography>
              </Box>
            </Box>
          </CardContent>
        </Card>

        {/* Right: Takeover Queue Table + Guidelines Bottom Card */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 1.25,
            minHeight: 0,
            height: { xs: 'auto', md: '100%' },
          }}
        >
          {/* Top: Takeover Queue Card */}
          <Card
            className="page-fill-card"
            sx={{
              borderRadius: '14px',
              border: '1px solid #e2e8f0',
              bgcolor: '#ffffff',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            }}
          >
            <Box
              sx={{
                px: 2,
                py: 0.9,
                borderBottom: '1px solid #f1f5f9',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 1,
                flexShrink: 0,
              }}
            >
              <Box display="flex" alignItems="center" gap={0.85}>
                <FormatListBulletedIcon sx={{ fontSize: 18, color: '#1d63f0' }} />
                <Typography fontWeight={700} fontSize="0.92rem" color="#0f172a">
                  Takeover Queue ({filtered.length} Conversations)
                </Typography>
              </Box>

              <Box display="flex" alignItems="center" gap={1}>
                <Chip
                  size="small"
                  label="● Live Updates"
                  sx={{
                    height: 23,
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    bgcolor: '#ecfdf5',
                    color: '#047857',
                    border: '1px solid #a7f3d0',
                  }}
                />
                <TextField
                  select
                  size="small"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'oldest' | 'newest' | 'priority')}
                  sx={{
                    minWidth: 148,
                    '& .MuiOutlinedInput-root': { height: 28, fontSize: '0.74rem', borderRadius: '8px', fontWeight: 600 },
                  }}
                >
                  <MenuItem value="oldest">Sort by: Oldest First</MenuItem>
                  <MenuItem value="newest">Sort by: Newest First</MenuItem>
                  <MenuItem value="priority">Sort by: Priority</MenuItem>
                </TextField>
              </Box>
            </Box>

            <TableContainer className="page-table-wrap">
              <Table
                size="small"
                sx={{
                  height: paged.length >= perPage ? '100%' : 'auto',
                  '& th': {
                    bgcolor: '#f8fafc',
                    color: '#475569',
                    fontWeight: 600,
                    fontSize: '0.74rem',
                    py: 0.65,
                    whiteSpace: 'nowrap',
                  },
                  '& td': {
                    py: 0.45,
                    fontSize: '0.77rem',
                    whiteSpace: 'nowrap',
                    borderBottomColor: '#f1f5f9',
                  },
                }}
              >
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox" />
                    <TableCell>Customer / AWB</TableCell>
                    <TableCell>Language</TableCell>
                    <TableCell>Issue Type</TableCell>
                    <TableCell>Age</TableCell>
                    <TableCell>Priority</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paged.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                        <SupportAgentIcon sx={{ fontSize: 34, color: '#cbd5e1', display: 'block', mx: 'auto', mb: 0.75 }} />
                        <Typography fontWeight={700} fontSize="0.9rem" color="#334155">
                          Takeover Queue is Clear
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Escalated or manually claimed conversations appear here in real time.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ) : (
                    paged.map(({ row, age, priority }) => {
                      const langMeta = LANG_PILLS[row.conversation.detectedLanguage ?? 'EN'] ?? LANG_PILLS.EN;
                      const prioStyle =
                        priority === 'High'
                          ? { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca', dot: '#ef4444' }
                          : priority === 'Medium'
                            ? { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', dot: '#1d63f0' }
                            : { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', dot: '#10b981' };

                      const stStyle =
                        row.status === 'ACTIVE'
                          ? { label: 'In Progress', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' }
                          : row.status === 'RESOLVED'
                            ? { label: 'Resolved', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' }
                            : { label: 'Pending', bg: '#fff7ed', color: '#c2410c', border: '#fed7aa' };

                      return (
                        <TableRow key={row.id} hover>
                          <TableCell padding="checkbox">
                            <Checkbox
                              size="small"
                              checked={selectedIds.has(row.id)}
                              onChange={() => toggleSelect(row.id)}
                            />
                          </TableCell>
                          <TableCell>
                            <Box display="flex" alignItems="center" gap={0.85}>
                              <Box
                                sx={{
                                  width: 24,
                                  height: 24,
                                  borderRadius: '50%',
                                  bgcolor: '#e2e8f0',
                                  color: '#475569',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                <PersonIcon sx={{ fontSize: 15 }} />
                              </Box>
                              <Box>
                                <Typography fontWeight={700} fontSize="0.77rem" color="#0f172a" lineHeight={1.15}>
                                  {row.shipment.customerPhoneMasked ?? row.shipment.customerNameMasked}
                                </Typography>
                                <Typography fontSize="0.67rem" color="#64748b" lineHeight={1.1}>
                                  {row.shipment.awb} • {row.shipment.brand.name}
                                </Typography>
                              </Box>
                            </Box>
                          </TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={langMeta.label}
                              sx={{
                                height: 22,
                                fontSize: '0.69rem',
                                fontWeight: 600,
                                bgcolor: langMeta.bg,
                                color: langMeta.color,
                                border: `1px solid ${langMeta.border}`,
                              }}
                            />
                          </TableCell>
                          <TableCell sx={{ fontWeight: 500, color: '#0f172a' }}>
                            {formatIssueType(row)}
                          </TableCell>
                          <TableCell sx={{ fontWeight: 700, color: priority === 'High' ? '#dc2626' : '#334155' }}>
                            {age.label}
                          </TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              icon={
                                priority === 'High' ? (
                                  <ErrorOutlineIcon sx={{ fontSize: '13px !important', color: `${prioStyle.dot} !important` }} />
                                ) : (
                                  <Box
                                    component="span"
                                    sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: prioStyle.dot, ml: '7px !important', mr: '-2px !important' }}
                                  />
                                )
                              }
                              label={priority}
                              sx={{
                                height: 22,
                                fontSize: '0.69rem',
                                fontWeight: 700,
                                bgcolor: prioStyle.bg,
                                color: prioStyle.color,
                                border: `1px solid ${prioStyle.border}`,
                              }}
                            />
                          </TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={stStyle.label}
                              sx={{
                                height: 22,
                                fontSize: '0.69rem',
                                fontWeight: 600,
                                bgcolor: stStyle.bg,
                                color: stStyle.color,
                                border: `1px solid ${stStyle.border}`,
                              }}
                            />
                          </TableCell>
                          <TableCell align="right">
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<SupportAgentIcon sx={{ fontSize: '15px !important', color: '#1d63f0' }} />}
                              onClick={() => navigate(`/conversations/${row.conversation.id}`)}
                              sx={{
                                height: 26,
                                px: 1.35,
                                borderRadius: '999px',
                                borderColor: '#bfdbfe',
                                bgcolor: '#f8fbff',
                                color: '#1d4ed8',
                                fontWeight: 700,
                                fontSize: '0.72rem',
                                textTransform: 'none',
                                '&:hover': { bgcolor: '#eff6ff', borderColor: '#93c5fd' },
                              }}
                            >
                              Takeover
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </TableContainer>

            <Box
              sx={{
                px: 2,
                py: 0.7,
                borderTop: '1px solid #f1f5f9',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexShrink: 0,
              }}
            >
              <Typography fontSize="0.73rem" color="#64748b">
                Showing {startIdx}–{endIdx} of {filtered.length} conversations
              </Typography>
              <Pagination
                size="small"
                shape="rounded"
                count={totalPages}
                page={page}
                onChange={(_e, p) => setPage(p)}
                color="primary"
              />
            </Box>
          </Card>

          {/* Bottom Banner: Takeover Guidelines & Need Help */}
          <Card
            className="page-shrink-0 compact-hide-short"
            sx={{
              borderRadius: '14px',
              border: '1px solid #e2e8f0',
              bgcolor: '#ffffff',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            }}
          >
            <CardContent
              sx={{
                p: '10px 16px !important',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 2,
                flexWrap: { xs: 'wrap', md: 'nowrap' },
              }}
            >
              <Box display="flex" alignItems="center" gap={2} flex={1} minWidth={0}>
                <AgentVectorThumb />
                <Box minWidth={0}>
                  <Box display="flex" alignItems="center" gap={0.6} mb={0.45}>
                    <StarIcon sx={{ fontSize: 16, color: '#1d63f0' }} />
                    <Typography fontWeight={700} fontSize="0.86rem" color="#0f172a">
                      Takeover Guidelines
                    </Typography>
                  </Box>
                  <Box display="flex" flexDirection="column" gap={0.25}>
                    {[
                      'Understand customer intent before responding',
                      'Resolve delivery, payment or address issues',
                      'Escalate complex cases to support team',
                    ].map((g) => (
                      <Box key={g} display="flex" alignItems="center" gap={0.65}>
                        <CheckCircleIcon sx={{ fontSize: 14, color: '#1d63f0' }} />
                        <Typography fontSize="0.73rem" color="#334155" noWrap>
                          {g}
                        </Typography>
                      </Box>
                    ))}
                  </Box>
                </Box>
              </Box>

              <Divider orientation="vertical" flexItem sx={{ display: { xs: 'none', md: 'block' } }} />

              <Box sx={{ width: { xs: '100%', md: 230 }, flexShrink: 0 }}>
                <Box display="flex" alignItems="center" gap={0.6} mb={0.25}>
                  <BarChartIcon sx={{ fontSize: 16, color: '#1d63f0' }} />
                  <Typography fontWeight={700} fontSize="0.86rem" color="#0f172a">
                    Need Help?
                  </Typography>
                </Box>
                <Typography fontSize="0.71rem" color="#64748b" lineHeight={1.35} mb={0.85}>
                  View detailed recovery playbook or escalation policies.
                </Typography>
                <Button
                  size="small"
                  variant="contained"
                  endIcon={<ArrowForwardIcon sx={{ fontSize: 15 }} />}
                  onClick={() => setPlaybookOpen(true)}
                  sx={{
                    height: 30,
                    px: 1.75,
                    borderRadius: '8px',
                    bgcolor: '#1d63f0',
                    fontWeight: 600,
                    fontSize: '0.75rem',
                    textTransform: 'none',
                  }}
                >
                  View Playbook
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Box>
      </Box>

      {/* Playbook Modal */}
      <Dialog open={playbookOpen} onClose={() => setPlaybookOpen(false)} maxWidth="sm" fullWidth slotProps={{ paper: { sx: { borderRadius: 3 } } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography fontWeight={700}>Human Takeover &amp; Recovery Playbook</Typography>
          <IconButton size="small" onClick={() => setPlaybookOpen(false)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Box display="flex" flexDirection="column" gap={1.25}>
            <Typography variant="body2">
              <strong>1. Review Customer Language &amp; Masked PII:</strong> Respond in the detected language (English, Hindi, Hinglish, or Tamil). Never ask for full unmasked phone numbers unnecessarily.
            </Typography>
            <Typography variant="body2">
              <strong>2. Confirm Before TMS Writeback:</strong> Validate 6-digit serviceable pincodes and allowed delivery slots (Morning/Afternoon/Evening, never Sundays) before saving resolution.
            </Typography>
            <Typography variant="body2">
              <strong>3. Strict Compliance Guardrails:</strong> Never promise refunds, discounts, or delivery guarantees. Respect STOP opt-out immediately.
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPlaybookOpen(false)} sx={{ textTransform: 'none' }}>Close</Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(snack)}
        autoHideDuration={3500}
        onClose={() => setSnack(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        {snack ? (
          <Alert severity={snack.severity} onClose={() => setSnack(null)} variant="filled">
            {snack.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
