import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  LinearProgress,
  Menu,
  MenuItem,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import ForumIcon from '@mui/icons-material/Forum';
import ChatBubbleIcon from '@mui/icons-material/ChatBubble';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import GroupIcon from '@mui/icons-material/Group';
import RefreshIcon from '@mui/icons-material/Refresh';
import DownloadIcon from '@mui/icons-material/Download';
import FilterAltIcon from '@mui/icons-material/FilterAlt';
import SearchIcon from '@mui/icons-material/Search';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { api } from '../api/endpoints';
import { KpiCard } from '../components/KpiCard';
import { StatusChip } from '../components/StatusChip';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';

interface ConversationSummary {
  id: string;
  status: string;
  detectedLanguage: string | null;
  startedAt: string;
  resolvedAt: string | null;
  brand: { name: string };
  shipment: { awb: string; codAmount: number; addressCity: string; customerNameMasked: string };
  ndr: { reasonCode: string };
  recoveryOutcome: { outcome: string; confirmedAt: string } | null;
  messages: Array<{ rawText: string }>;
}

interface ConvStats {
  totalAll: number;
  resolved: number;
  pending: number;
  aiHandledPct: number;
}

const LANG_STYLE: Record<string, { bg: string; color: string; border: string }> = {
  EN: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  HI: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  HINGLISH: { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  TA: { bg: '#f3e8ff', color: '#7e22ce', border: '#e9d5ff' },
};

const EMPTY_FILTERS = {
  search: '',
  status: '',
  language: '',
  days: '',
};

function getDefaultConvRows(): number {
  if (typeof window === 'undefined') return 6;
  return window.innerHeight < 760 ? 5 : 6;
}

function formatResolvedAt(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ConversationsPage() {
  const [limit, setLimit] = useState<number>(getDefaultConvRows);
  const [page, setPage] = useState(1);
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);

  const cachedInit = api.peekConversations<{
    data: ConversationSummary[];
    total: number;
    stats?: ConvStats;
  }>({ ...appliedFilters, page, limit });

  const [rows, setRows] = useState<ConversationSummary[]>(() => cachedInit?.data ?? []);
  const [stats, setStats] = useState<ConvStats>(
    () =>
      cachedInit?.stats ?? {
        totalAll: 0,
        resolved: 0,
        pending: 0,
        aiHandledPct: 100,
      }
  );
  const [total, setTotal] = useState<number>(() => cachedInit?.total ?? 0);
  const [loading, setLoading] = useState<boolean>(() => !cachedInit);
  const [menuAnchor, setMenuAnchor] = useState<{ el: HTMLElement; row: ConversationSummary } | null>(null);
  const navigate = useNavigate();

  const load = useCallback(async (force = false) => {
    const reqParams = { ...appliedFilters, page, limit };
    const cached = !force
      ? api.peekConversations<{ data: ConversationSummary[]; total: number; stats?: ConvStats }>(reqParams)
      : undefined;
    if (cached) {
      setRows(cached.data ?? []);
      setTotal(cached.total ?? 0);
      if (cached.stats) setStats(cached.stats);
    }
    setLoading(true);
    try {
      const res = await api.getConversations(reqParams, force);
      setRows(res.data ?? []);
      setTotal(res.total ?? 0);
      if (res.stats) setStats(res.stats);
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, page, limit]);

  useEffect(() => {
    void load(false);
  }, [load]);

  useRealtimeSocket(undefined, () => {
    void load(true);
  });

  const handleApply = () => {
    setPage(1);
    setAppliedFilters(draftFilters);
  };

  const handleReset = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const handleExportCsv = () => {
    const headers = ['AWB', 'Customer', 'Language', 'Last Message', 'Status', 'Resolved At'];
    const csvRows = rows.map((c) => [
      c.shipment.awb,
      c.shipment.customerNameMasked,
      c.detectedLanguage ?? 'EN',
      c.messages[0]?.rawText ?? '',
      c.recoveryOutcome?.outcome ?? c.status,
      c.resolvedAt ?? c.recoveryOutcome?.confirmedAt ?? '',
    ]);
    const csv = [headers, ...csvRows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dellivery-conversations-page-${page}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const startIndex = total === 0 ? 0 : (page - 1) * limit + 1;
  const endIndex = Math.min(total, page * limit);
  const resolvedPct = stats.totalAll > 0 ? Math.round((stats.resolved / stats.totalAll) * 100) : 0;

  return (
    <Box className="page-viewport-shell">
      {/* Header */}
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} className="page-shrink-0">
        <Box display="flex" alignItems="center" gap={1.25}>
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: 2.25,
              bgcolor: '#dbeafe',
              color: '#1d4ed8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ForumIcon fontSize="small" />
          </Box>
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 800, fontSize: { xs: '1.2rem', md: '1.45rem' }, lineHeight: 1.15 }}>
              Customer Conversations
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.78rem' }}>
              Active and resolved multilingual AI recovery threads across English, Hindi, Hinglish, and Tamil.
            </Typography>
          </Box>
        </Box>
        <Box display="flex" gap={1}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<RefreshIcon fontSize="small" />}
            onClick={() => void load(true)}
            sx={{ bgcolor: '#fff', borderColor: '#cbd5e1', color: '#0f172a', px: 1.6 }}
          >
            Refresh
          </Button>
          <Button
            size="small"
            variant="contained"
            startIcon={<DownloadIcon fontSize="small" />}
            onClick={handleExportCsv}
            sx={{
              px: 1.8,
              background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)',
            }}
          >
            Export CSV
          </Button>
        </Box>
      </Box>

      {/* 4 KPI Summary Cards */}
      <Box className="overview-kpi-grid">
        <KpiCard
          compact
          title="Total Conversations"
          value={stats.totalAll.toLocaleString()}
          subtitle="Multilingual recovery threads"
          icon={<ChatBubbleIcon />}
          accent="#2563eb"
        />
        <KpiCard
          compact
          title="Resolved"
          value={stats.resolved.toLocaleString()}
          subtitle={`${resolvedPct}% resolution rate`}
          icon={<CheckCircleIcon />}
          accent="#10b981"
        />
        <KpiCard
          compact
          title="Pending"
          value={stats.pending.toLocaleString()}
          subtitle="Awaiting customer / ops"
          icon={<AccessTimeIcon />}
          accent="#f59e0b"
        />
        <KpiCard
          compact
          title="AI Handled"
          value={`${stats.aiHandledPct}%`}
          subtitle="Automated without takeover"
          icon={<GroupIcon />}
          accent="#8b5cf6"
        />
      </Box>

      {/* Filter Bar */}
      <Card className="page-shrink-0" sx={{ borderRadius: 2.5 }}>
        <CardContent sx={{ p: '10px 14px !important' }}>
          <Grid container spacing={1} alignItems="center">
            <Grid size={{ xs: 12, sm: 6, md: 3.6 }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Search AWB, Customer, or Message..."
                value={draftFilters.search}
                onChange={(e) => setDraftFilters({ ...draftFilters, search: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleApply();
                }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                    </InputAdornment>
                  ),
                }}
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 2.1 }}>
              <TextField
                select
                fullWidth
                size="small"
                label="Status"
                InputLabelProps={{ shrink: true }}
                SelectProps={{ displayEmpty: true }}
                value={draftFilters.status}
                onChange={(e) => setDraftFilters({ ...draftFilters, status: e.target.value })}
              >
                <MenuItem value="">All Statuses</MenuItem>
                <MenuItem value="AWAITING_CUSTOMER">Awaiting Customer</MenuItem>
                <MenuItem value="AWAITING_CONFIRMATION">Awaiting Confirmation</MenuItem>
                <MenuItem value="HUMAN_HANDOFF">Human Handoff</MenuItem>
                <MenuItem value="RESOLVED">Resolved</MenuItem>
                <MenuItem value="CLOSED">Closed</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 2.1 }}>
              <TextField
                select
                fullWidth
                size="small"
                label="Language"
                InputLabelProps={{ shrink: true }}
                SelectProps={{ displayEmpty: true }}
                value={draftFilters.language}
                onChange={(e) => setDraftFilters({ ...draftFilters, language: e.target.value })}
              >
                <MenuItem value="">All Languages</MenuItem>
                <MenuItem value="EN">English</MenuItem>
                <MenuItem value="HI">Hindi</MenuItem>
                <MenuItem value="HINGLISH">Hinglish</MenuItem>
                <MenuItem value="TA">Tamil</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 2 }}>
              <TextField
                select
                fullWidth
                size="small"
                label="Date Range"
                InputLabelProps={{ shrink: true }}
                SelectProps={{ displayEmpty: true }}
                value={draftFilters.days}
                onChange={(e) => setDraftFilters({ ...draftFilters, days: e.target.value })}
              >
                <MenuItem value="">All Dates</MenuItem>
                <MenuItem value="1">Last 24 Hours</MenuItem>
                <MenuItem value="7">Last 7 Days</MenuItem>
                <MenuItem value="30">Last 30 Days</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, md: 2.2 }}>
              <Box display="flex" gap={0.75}>
                <Button
                  fullWidth
                  size="small"
                  variant="contained"
                  startIcon={<FilterAltIcon fontSize="small" />}
                  onClick={handleApply}
                  sx={{
                    py: 0.75,
                    background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Apply Filters
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<RefreshIcon fontSize="small" />}
                  onClick={handleReset}
                  sx={{ py: 0.75, borderColor: '#cbd5e1', color: '#0f172a', bgcolor: '#fff' }}
                >
                  Reset
                </Button>
              </Box>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Conversation Threads Table Card */}
      <Card className="page-fill-card" sx={{ borderRadius: 2.5 }}>
        <Box
          sx={{
            px: 2,
            py: 0.85,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1,
            borderBottom: '1px solid #f1f5f9',
            flexShrink: 0,
          }}
        >
          <Box display="flex" alignItems="center" gap={0.8}>
            <FormatListBulletedIcon sx={{ color: '#2563eb', fontSize: 18 }} />
            <Typography variant="subtitle2" fontWeight={700}>
              Conversation Threads
            </Typography>
          </Box>
          <Box display="flex" alignItems="center" gap={0.75}>
            <Chip
              size="small"
              label={`Showing ${startIndex}-${endIndex} of ${total.toLocaleString()}`}
              variant="outlined"
              sx={{ borderColor: '#cbd5e1', bgcolor: '#f8fafc', fontWeight: 600, height: 24, fontSize: '0.73rem' }}
            />
            <IconButton
              size="small"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              sx={{ border: '1px solid #e2e8f0', p: 0.4 }}
            >
              <ChevronLeftIcon fontSize="small" />
            </IconButton>
            <IconButton
              size="small"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              sx={{ border: '1px solid #e2e8f0', p: 0.4 }}
            >
              <ChevronRightIcon fontSize="small" />
            </IconButton>
          </Box>
        </Box>

        <TableContainer className="page-table-wrap" sx={{ position: 'relative' }}>
          {loading && (
            <LinearProgress
              sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, zIndex: 2 }}
            />
          )}
          <Table
            size="small"
            sx={{
              opacity: loading && rows.length > 0 ? 0.72 : 1,
              transition: 'opacity 0.12s ease',
              height: rows.length >= limit ? '100%' : 'auto',
              '& th': {
                bgcolor: '#f8fafc',
                color: 'text.secondary',
                fontWeight: 600,
                py: 0.55,
                fontSize: '0.76rem',
                whiteSpace: 'nowrap',
              },
              '& td': {
                py: 0.35,
                fontSize: '0.79rem',
                whiteSpace: 'nowrap',
              },
            }}
          >
            <TableHead>
              <TableRow>
                <TableCell>AWB</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell>Language</TableCell>
                <TableCell>Last Message</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Resolved At</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading && rows.length === 0 ? (
                Array.from({ length: limit }).map((_, idx) => (
                  <TableRow key={`conv-sk-${idx}`}>
                    <TableCell colSpan={7} sx={{ py: 1 }}>
                      <Skeleton variant="rounded" height={24} />
                    </TableCell>
                  </TableRow>
                ))
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    No conversations yet. Start one from Shipment Management, NDR Queue, or Customer Chat UI.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((c) => {
                  const langCode = c.detectedLanguage ?? 'EN';
                  const langPalette = LANG_STYLE[langCode] ?? LANG_STYLE.EN;
                  const resolvedTs = c.resolvedAt ?? c.recoveryOutcome?.confirmedAt ?? null;
                  return (
                    <TableRow key={c.id} hover>
                      <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>{c.shipment.awb}</TableCell>
                      <TableCell>{c.shipment.customerNameMasked}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={langCode}
                          sx={{
                            bgcolor: langPalette.bg,
                            color: langPalette.color,
                            border: `1px solid ${langPalette.border}`,
                            fontWeight: 700,
                            fontSize: '0.7rem',
                            height: 22,
                          }}
                        />
                      </TableCell>
                      <TableCell
                        sx={{
                          maxWidth: 290,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          color: 'text.secondary',
                        }}
                      >
                        {c.messages[0]?.rawText ?? '—'}
                      </TableCell>
                      <TableCell>
                        <StatusChip value={c.recoveryOutcome?.outcome ?? c.status} />
                      </TableCell>
                      <TableCell sx={{ color: 'text.secondary', fontSize: '0.76rem' }}>
                        {formatResolvedAt(resolvedTs)}
                      </TableCell>
                      <TableCell align="right">
                        <Box display="inline-flex" alignItems="center" gap={0.25}>
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<ChatBubbleOutlineIcon sx={{ fontSize: '14px !important', color: '#2563eb' }} />}
                            onClick={() => navigate(`/conversations/${c.id}`)}
                            sx={{
                              borderColor: '#93c5fd',
                              color: '#1d4ed8',
                              bgcolor: '#f8fafc',
                              py: 0.2,
                              px: 1.15,
                              fontSize: '0.74rem',
                              '&:hover': { bgcolor: '#eff6ff', borderColor: '#3b82f6' },
                            }}
                          >
                            Open Chat
                          </Button>
                          <IconButton
                            size="small"
                            onClick={(e: MouseEvent<HTMLElement>) => setMenuAnchor({ el: e.currentTarget, row: c })}
                            sx={{ p: 0.35 }}
                          >
                            <MoreVertIcon fontSize="small" />
                          </IconButton>
                        </Box>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <Menu
          anchorEl={menuAnchor?.el ?? null}
          open={Boolean(menuAnchor)}
          onClose={() => setMenuAnchor(null)}
        >
          <MenuItem
            onClick={() => {
              const target = menuAnchor?.row;
              setMenuAnchor(null);
              if (target) navigate(`/conversations/${target.id}`);
            }}
          >
            Open Conversation Details
          </MenuItem>
          <MenuItem
            onClick={() => {
              const target = menuAnchor?.row;
              setMenuAnchor(null);
              if (target) navigate(`/timeline?awb=${encodeURIComponent(target.shipment.awb)}`);
            }}
          >
            View Shipment Timeline
          </MenuItem>
        </Menu>

        <Box px={2} py={0.8} display="flex" justifyContent="space-between" alignItems="center" borderTop="1px solid #f1f5f9" flexShrink={0}>
          <Box display="flex" alignItems="center" gap={0.75}>
            <Typography variant="caption" color="text.secondary" fontWeight={600}>
              Rows per page:
            </Typography>
            <TextField
              select
              size="small"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              sx={{ '& .MuiInputBase-input': { py: 0.3, fontSize: '0.78rem' } }}
            >
              <MenuItem value={5}>5</MenuItem>
              <MenuItem value={6}>6</MenuItem>
            </TextField>
          </Box>
          <Pagination
            size="small"
            count={totalPages}
            page={page}
            onChange={(_e, p) => setPage(p)}
            color="primary"
            shape="rounded"
          />
        </Box>
      </Card>
    </Box>
  );
}
