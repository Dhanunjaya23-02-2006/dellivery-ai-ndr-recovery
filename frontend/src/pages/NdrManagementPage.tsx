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
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import VerifiedIcon from '@mui/icons-material/Verified';
import RefreshIcon from '@mui/icons-material/Refresh';
import FilterAltIcon from '@mui/icons-material/FilterAlt';
import SearchIcon from '@mui/icons-material/Search';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import { api } from '../api/endpoints';
import { BrandBadge } from '../components/BrandBadge';
import { KpiCard } from '../components/KpiCard';
import { StatusChip } from '../components/StatusChip';

interface NdrRow {
  id: string;
  ndrId: string;
  awb: string;
  reasonCode: string;
  courierRemark: string;
  attemptNo: number;
  attemptedAt: string;
  resolutionStatus: string;
  shipment: {
    brand: { name: string };
    codAmount: number;
    addressCity: string;
    optedOut: boolean;
  };
  conversations: Array<{ id: string }>;
}

interface NdrStats {
  totalAll: number;
  pendingTriage: number;
  inProgress: number;
  resolved: number;
  escalated: number;
}

const EMPTY_FILTERS = {
  search: '',
  reasonCode: '',
  status: '',
  brand: '',
  days: '',
};

function getDefaultNdrRows(): number {
  if (typeof window === 'undefined') return 6;
  return window.innerHeight < 760 ? 5 : 6;
}

export function NdrManagementPage() {
  const [limit, setLimit] = useState<number>(getDefaultNdrRows);
  const [page, setPage] = useState(1);
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);

  const cachedInit = api.peekNdrs<{ data: NdrRow[]; total: number; stats?: NdrStats }>({
    ...appliedFilters,
    page,
    limit,
  });
  const cachedBrands = api.peekBrands<{ data: Array<{ name: string }> }>();

  const [rows, setRows] = useState<NdrRow[]>(() => cachedInit?.data ?? []);
  const [brands, setBrands] = useState<string[]>(() => (cachedBrands?.data ?? []).map((b) => b.name));
  const [stats, setStats] = useState<NdrStats>(
    () =>
      cachedInit?.stats ?? {
        totalAll: 0,
        pendingTriage: 0,
        inProgress: 0,
        resolved: 0,
        escalated: 0,
      }
  );
  const [total, setTotal] = useState<number>(() => cachedInit?.total ?? 0);
  const [loading, setLoading] = useState<boolean>(() => !cachedInit);
  const [menuAnchor, setMenuAnchor] = useState<{ el: HTMLElement; row: NdrRow } | null>(null);
  const navigate = useNavigate();

  const load = useCallback(async (force = false) => {
    const reqParams = { ...appliedFilters, page, limit };
    const cached = !force
      ? api.peekNdrs<{ data: NdrRow[]; total: number; stats?: NdrStats }>(reqParams)
      : undefined;
    if (cached) {
      setRows(cached.data ?? []);
      setTotal(cached.total ?? 0);
      if (cached.stats) setStats(cached.stats);
    }
    setLoading(true);
    try {
      const res = await api.getNdrs(reqParams, force);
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

  useEffect(() => {
    void api.getBrands().then((res) => {
      setBrands((res.data ?? []).map((b: { name: string }) => b.name));
    });
  }, []);

  const handleApply = () => {
    setPage(1);
    setAppliedFilters(draftFilters);
  };

  const handleReset = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const handleOpenChat = async (row: NdrRow) => {
    if (row.conversations[0]?.id) {
      navigate(`/conversations/${row.conversations[0].id}`);
      return;
    }
    const created = await api.startConversation(row.awb);
    navigate(`/conversations/${created.conversation.id}`);
  };

  const handleMenuOpen = (e: MouseEvent<HTMLElement>, row: NdrRow) => {
    setMenuAnchor({ el: e.currentTarget, row });
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const startIndex = total === 0 ? 0 : (page - 1) * limit + 1;
  const endIndex = Math.min(total, page * limit);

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
            <WarningAmberIcon fontSize="small" />
          </Box>
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 800, fontSize: { xs: '1.2rem', md: '1.45rem' }, lineHeight: 1.15 }}>
              NDR Queue &amp; Triage
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.78rem' }}>
              Monitor failed first/second delivery attempts and launch automated multilingual recovery.
            </Typography>
          </Box>
        </Box>
        <Button
          size="small"
          variant="outlined"
          startIcon={<RefreshIcon fontSize="small" />}
          onClick={() => void load(true)}
          sx={{ bgcolor: '#fff', borderColor: '#cbd5e1', color: '#0f172a', px: 1.75 }}
        >
          Refresh Queue
        </Button>
      </Box>

      {/* 4 KPI Summary Cards */}
      <Box className="overview-kpi-grid">
        <KpiCard
          compact
          title="Total NDR Events"
          value={stats.totalAll.toLocaleString()}
          subtitle={`${brands.length || 10} active D2C brands`}
          icon={<Inventory2Icon />}
          accent="#2563eb"
        />
        <KpiCard
          compact
          title="Pending Triage"
          value={stats.pendingTriage.toLocaleString()}
          subtitle="Awaiting initial outreach"
          icon={<AccessTimeIcon />}
          accent="#f59e0b"
        />
        <KpiCard
          compact
          title="In Progress"
          value={stats.inProgress.toLocaleString()}
          subtitle="Active customer conversations"
          icon={<CheckCircleIcon />}
          accent="#10b981"
        />
        <KpiCard
          compact
          title="Resolved / Closed"
          value={stats.resolved.toLocaleString()}
          subtitle={`${stats.escalated} escalated to ops`}
          icon={<VerifiedIcon />}
          accent="#ef4444"
        />
      </Box>

      {/* Filter Bar */}
      <Card className="page-shrink-0" sx={{ borderRadius: 2.5 }}>
        <CardContent sx={{ p: '10px 14px !important' }}>
          <Grid container spacing={1} alignItems="center">
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Search AWB, Brand, or Customer..."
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
            <Grid size={{ xs: 6, sm: 4, md: 2 }}>
              <TextField
                select
                fullWidth
                size="small"
                label="Failure Reason"
                InputLabelProps={{ shrink: true }}
                SelectProps={{ displayEmpty: true }}
                value={draftFilters.reasonCode}
                onChange={(e) => setDraftFilters({ ...draftFilters, reasonCode: e.target.value })}
              >
                <MenuItem value="">All Failure Reasons</MenuItem>
                <MenuItem value="CUSTOMER_NOT_REACHABLE">Customer Not Reachable</MenuItem>
                <MenuItem value="ADDRESS_ISSUE">Address Issue</MenuItem>
                <MenuItem value="FUTURE_DELIVERY_REQUESTED">Future Delivery</MenuItem>
                <MenuItem value="CUSTOMER_REFUSED">Customer Refused</MenuItem>
                <MenuItem value="COD_NOT_READY">COD Not Ready</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 1.8 }}>
              <TextField
                select
                fullWidth
                size="small"
                label="Resolution Status"
                InputLabelProps={{ shrink: true }}
                SelectProps={{ displayEmpty: true }}
                value={draftFilters.status}
                onChange={(e) => setDraftFilters({ ...draftFilters, status: e.target.value })}
              >
                <MenuItem value="">All Statuses</MenuItem>
                <MenuItem value="OPEN">OPEN</MenuItem>
                <MenuItem value="AWAITING_CUSTOMER">AWAITING CUSTOMER</MenuItem>
                <MenuItem value="RESOLVED">RESOLVED</MenuItem>
                <MenuItem value="ESCALATED">ESCALATED</MenuItem>
                <MenuItem value="CLOSED">CLOSED</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 1.6 }}>
              <TextField
                select
                fullWidth
                size="small"
                label="Brand"
                InputLabelProps={{ shrink: true }}
                SelectProps={{ displayEmpty: true }}
                value={draftFilters.brand}
                onChange={(e) => setDraftFilters({ ...draftFilters, brand: e.target.value })}
              >
                <MenuItem value="">All Brands</MenuItem>
                {brands.map((b) => (
                  <MenuItem key={b} value={b}>
                    {b}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 1.6 }}>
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
            <Grid size={{ xs: 12, md: 2 }}>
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

      {/* NDR Queue Card */}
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
              NDR Queue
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
                <TableCell>NDR ID</TableCell>
                <TableCell>AWB</TableCell>
                <TableCell>Brand</TableCell>
                <TableCell>Attempt</TableCell>
                <TableCell>Reason &amp; Remark</TableCell>
                <TableCell>Resolution</TableCell>
                <TableCell align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading && rows.length === 0 ? (
                Array.from({ length: limit }).map((_, idx) => (
                  <TableRow key={`ndr-sk-${idx}`}>
                    <TableCell colSpan={7} sx={{ py: 1 }}>
                      <Skeleton variant="rounded" height={24} />
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                rows.map((r) => {
                const hasConv = Boolean(r.conversations[0]?.id);
                return (
                  <TableRow key={r.id} hover>
                    <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>{r.ndrId}</TableCell>
                    <TableCell>{r.awb}</TableCell>
                    <TableCell>
                      <BrandBadge name={r.shipment.brand.name} />
                    </TableCell>
                    <TableCell>#{r.attemptNo}</TableCell>
                    <TableCell sx={{ maxWidth: 280 }}>
                      <Typography variant="caption" fontWeight={700} display="block" lineHeight={1.15} noWrap>
                        {r.reasonCode}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block" lineHeight={1.15} noWrap>
                        {r.courierRemark}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <StatusChip value={r.resolutionStatus} />
                    </TableCell>
                    <TableCell align="right">
                      <Box display="inline-flex" alignItems="center">
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={
                            hasConv ? (
                              <ChatBubbleOutlineIcon sx={{ fontSize: '14px !important', color: '#2563eb' }} />
                            ) : (
                              <AutoAwesomeIcon sx={{ fontSize: '14px !important', color: '#2563eb' }} />
                            )
                          }
                          endIcon={<KeyboardArrowDownIcon sx={{ fontSize: '15px !important', color: '#2563eb' }} />}
                          onClick={(e) => handleMenuOpen(e, r)}
                          sx={{
                            borderColor: '#93c5fd',
                            color: '#1d4ed8',
                            bgcolor: '#f8fafc',
                            py: 0.25,
                            px: 1.25,
                            fontSize: '0.75rem',
                            '&:hover': { bgcolor: '#eff6ff', borderColor: '#3b82f6' },
                          }}
                        >
                          {hasConv ? 'View Chat' : 'Initiate AI'}
                        </Button>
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
              if (target) void handleOpenChat(target);
            }}
          >
            {menuAnchor?.row.conversations[0]?.id ? 'Open AI Conversation' : 'Initiate AI Outreach'}
          </MenuItem>
          <MenuItem
            onClick={() => {
              const target = menuAnchor?.row;
              setMenuAnchor(null);
              if (target) navigate(`/timeline?awb=${encodeURIComponent(target.awb)}`);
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
