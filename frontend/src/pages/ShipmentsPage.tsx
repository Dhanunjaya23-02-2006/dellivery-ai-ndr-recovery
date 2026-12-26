import { useCallback, useEffect, useState } from 'react';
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
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import DownloadIcon from '@mui/icons-material/Download';
import FilterAltIcon from '@mui/icons-material/FilterAlt';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import HistoryIcon from '@mui/icons-material/History';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { api, type DashboardMetrics } from '../api/endpoints';
import { KpiCard } from '../components/KpiCard';
import { StatusChip } from '../components/StatusChip';
import { BrandBadge } from '../components/BrandBadge';

interface ShipmentRow {
  id: string;
  awb: string;
  status: string;
  paymentMode: string;
  codAmount: number;
  addressCity: string;
  addressPincode: string;
  customerNameMasked: string;
  preferredLanguage: string | null;
  optedOut: boolean;
  brand: { name: string };
  ndrs: Array<{ reasonCode: string; attemptedAt: string }>;
  conversations: Array<{ id: string; status: string; detectedLanguage: string | null }>;
  recoveryOutcomes: Array<{ outcome: string }>;
}

const EMPTY_FILTERS = {
  awb: '',
  brand: '',
  reasonCode: '',
  status: '',
  language: '',
  from: '',
  to: '',
};

function getScreenDefaultRows(): number {
  if (typeof window === 'undefined') return 6;
  return window.innerHeight < 760 ? 5 : 6;
}

export function ShipmentsPage() {
  const [limit, setLimit] = useState<number>(getScreenDefaultRows);
  const [page, setPage] = useState(1);
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);

  const cachedInit = api.peekShipments<{
    data: ShipmentRow[];
    total: number;
    totalPages: number;
  }>({ ...appliedFilters, page, limit });
  const cachedBrands = api.peekBrands<{ data: Array<{ name: string }> }>();

  const [rows, setRows] = useState<ShipmentRow[]>(() => cachedInit?.data ?? []);
  const [brands, setBrands] = useState<string[]>(() => (cachedBrands?.data ?? []).map((b) => b.name));
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(() => api.peekMetrics() ?? null);
  const [total, setTotal] = useState<number>(() => cachedInit?.total ?? 0);
  const [totalPages, setTotalPages] = useState<number>(() => Math.max(1, cachedInit?.totalPages ?? 1));
  const [loading, setLoading] = useState<boolean>(() => !cachedInit);
  const navigate = useNavigate();

  const load = useCallback(async (force = false) => {
    const reqParams = { ...appliedFilters, page, limit };
    const cached = !force
      ? api.peekShipments<{ data: ShipmentRow[]; total: number; totalPages: number }>(reqParams)
      : undefined;
    if (cached) {
      setRows(cached.data ?? []);
      setTotal(cached.total ?? 0);
      setTotalPages(Math.max(1, cached.totalPages ?? 1));
    }
    setLoading(true);
    try {
      const [shipRes, metricsRes] = await Promise.all([
        api.getShipments(reqParams, force),
        api.getMetrics(force),
      ]);
      setRows(shipRes.data ?? []);
      setTotal(shipRes.total ?? 0);
      setTotalPages(Math.max(1, shipRes.totalPages ?? 1));
      setMetrics(metricsRes);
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

  const handleApplyFilters = () => {
    setPage(1);
    setAppliedFilters(draftFilters);
  };

  const handleResetFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const handleExportCsv = () => {
    const headers = ['AWB', 'Brand', 'Customer', 'City', 'Pincode', 'COD', 'NDR Reason', 'Status'];
    const csvRows = rows.map((r) => [
      r.awb,
      r.brand.name,
      r.customerNameMasked,
      r.addressCity,
      r.addressPincode,
      r.codAmount,
      r.ndrs[0]?.reasonCode ?? '',
      r.optedOut ? 'CUSTOMER_OPTED_OUT' : r.recoveryOutcomes[0]?.outcome ?? r.status,
    ]);
    const csv = [headers, ...csvRows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dellivery-shipments-page-${page}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const startOrOpenChat = async (row: ShipmentRow) => {
    if (row.conversations[0]?.id) {
      navigate(`/conversations/${row.conversations[0].id}`);
      return;
    }
    const created = await api.startConversation(row.awb);
    navigate(`/conversations/${created.conversation.id}`);
  };

  const startIndex = total === 0 ? 0 : (page - 1) * limit + 1;
  const endIndex = Math.min(total, page * limit);
  const ndrActiveCount = Math.max(
    0,
    (metrics?.ndrEvents ?? 0) - (metrics?.rescuedShipments ?? 0) - (metrics?.rtoConfirmed ?? 0)
  );

  return (
    <Box className="page-viewport-shell">
      {/* Top Header */}
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} className="page-shrink-0">
        <Box display="flex" alignItems="center" gap={1.25}>
          <Box
            sx={{
              width: 38,
              height: 38,
              borderRadius: 2,
              bgcolor: '#dbeafe',
              color: '#1d4ed8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LocalShippingIcon fontSize="small" />
          </Box>
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 800, fontSize: { xs: '1.2rem', md: '1.4rem' }, lineHeight: 1.15 }}>
              Shipment Management
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.78rem' }}>
              Filter shipments by AWB, D2C brand, NDR failure reason, status, language, and date range.
            </Typography>
          </Box>
        </Box>
        <Button
          size="small"
          variant="outlined"
          startIcon={<DownloadIcon fontSize="small" />}
          onClick={handleExportCsv}
          sx={{ bgcolor: '#fff', borderColor: '#cbd5e1', color: '#0f172a', px: 1.75 }}
        >
          Export CSV
        </Button>
      </Box>

      {/* 4 Summary KPI Cards */}
      <Box className="overview-kpi-grid">
        <KpiCard
          compact
          title="Total Shipments"
          value={(metrics?.totalShipments ?? total).toLocaleString()}
          subtitle={`${metrics?.activeBrands ?? 10} D2C pilot brands`}
          icon={<Inventory2Icon />}
          accent="#2563eb"
        />
        <KpiCard
          compact
          title="NDR Shipments"
          value={ndrActiveCount.toLocaleString()}
          subtitle={`${metrics?.ndrEvents ?? 0} total NDR events`}
          icon={<WarningAmberIcon />}
          accent="#f59e0b"
        />
        <KpiCard
          compact
          title="Rescued Shipments"
          value={(metrics?.rescuedShipments ?? 0).toLocaleString()}
          subtitle={`${metrics?.rescuePercentage ?? 0}% rescue conversion`}
          icon={<CheckCircleIcon />}
          accent="#10b981"
        />
        <KpiCard
          compact
          title="RTO Confirmed"
          value={(metrics?.rtoConfirmed ?? 0).toLocaleString()}
          subtitle={`₹${(metrics?.estimatedSavingsInr ?? 0).toLocaleString()} est. saved`}
          icon={<AutorenewIcon />}
          accent="#ef4444"
        />
      </Box>

      {/* Advanced Filters Card */}
      <Card className="page-shrink-0" sx={{ borderRadius: 2.5 }}>
        <CardContent sx={{ p: '10px 14px !important' }}>
          <Box display="flex" alignItems="center" gap={0.75} mb={0.9}>
            <FilterAltIcon sx={{ color: '#2563eb', fontSize: 17 }} />
            <Typography variant="subtitle2" fontWeight={700}>
              Advanced Filters
            </Typography>
          </Box>
          <Grid container spacing={1} alignItems="center">
            <Grid size={{ xs: 12, sm: 6, md: 1.65 }}>
              <TextField
                fullWidth
                size="small"
                label="AWB Number"
                placeholder="Enter AWB..."
                InputLabelProps={{ shrink: true }}
                value={draftFilters.awb}
                onChange={(e) => setDraftFilters({ ...draftFilters, awb: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleApplyFilters();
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
            <Grid size={{ xs: 6, sm: 4, md: 1.45 }}>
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
            <Grid size={{ xs: 6, sm: 4, md: 1.65 }}>
              <TextField
                select
                fullWidth
                size="small"
                label="NDR Reason"
                InputLabelProps={{ shrink: true }}
                SelectProps={{ displayEmpty: true }}
                value={draftFilters.reasonCode}
                onChange={(e) => setDraftFilters({ ...draftFilters, reasonCode: e.target.value })}
              >
                <MenuItem value="">All Reasons</MenuItem>
                <MenuItem value="CUSTOMER_NOT_REACHABLE">Customer Not Reachable</MenuItem>
                <MenuItem value="ADDRESS_ISSUE">Address Issue</MenuItem>
                <MenuItem value="FUTURE_DELIVERY_REQUESTED">Future Delivery</MenuItem>
                <MenuItem value="CUSTOMER_REFUSED">Customer Refused</MenuItem>
                <MenuItem value="COD_NOT_READY">COD Not Ready</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 1.5 }}>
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
                <MenuItem value="NDR">NDR</MenuItem>
                <MenuItem value="REATTEMPT_SCHEDULED">Reattempt Scheduled</MenuItem>
                <MenuItem value="RTO_CONFIRMED">RTO Confirmed</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 1.55 }}>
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
                <MenuItem value="en">EN</MenuItem>
                <MenuItem value="hi">HI</MenuItem>
                <MenuItem value="ta">TA</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 1.2 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="From"
                InputLabelProps={{ shrink: true }}
                value={draftFilters.from}
                onChange={(e) => setDraftFilters({ ...draftFilters, from: e.target.value })}
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 4, md: 1.2 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="To"
                InputLabelProps={{ shrink: true }}
                value={draftFilters.to}
                onChange={(e) => setDraftFilters({ ...draftFilters, to: e.target.value })}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 1.8 }}>
              <Box display="flex" gap={0.75}>
                <Button
                  fullWidth
                  size="small"
                  variant="contained"
                  startIcon={<FilterAltIcon fontSize="small" />}
                  onClick={handleApplyFilters}
                  sx={{
                    py: 0.75,
                    background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Apply
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<RefreshIcon fontSize="small" />}
                  onClick={handleResetFilters}
                  sx={{ py: 0.75, borderColor: '#cbd5e1', color: '#0f172a', bgcolor: '#fff' }}
                >
                  Reset
                </Button>
              </Box>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Shipment Records Table Card — strictly fits inside card bounds */}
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
              Shipment Records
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
                <TableCell>Brand</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell>City / PIN</TableCell>
                <TableCell>COD</TableCell>
                <TableCell>NDR Reason</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading && rows.length === 0 ? (
                Array.from({ length: limit }).map((_, idx) => (
                  <TableRow key={`ship-sk-${idx}`}>
                    <TableCell colSpan={8} sx={{ py: 1 }}>
                      <Skeleton variant="rounded" height={24} />
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                rows.map((r) => {
                const displayStatus = r.optedOut
                  ? 'CUSTOMER_OPTED_OUT'
                  : r.recoveryOutcomes[0]?.outcome ?? r.status;
                const hasConv = Boolean(r.conversations[0]?.id);

                return (
                  <TableRow key={r.id} hover>
                    <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>{r.awb}</TableCell>
                    <TableCell>
                      <BrandBadge name={r.brand.name} />
                    </TableCell>
                    <TableCell>{r.customerNameMasked}</TableCell>
                    <TableCell>
                      {r.addressCity} ({r.addressPincode})
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>₹{r.codAmount}</TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.74rem' }}>
                      {r.ndrs[0]?.reasonCode ?? '—'}
                    </TableCell>
                    <TableCell>
                      <StatusChip value={displayStatus} />
                    </TableCell>
                    <TableCell align="right">
                      <Box display="flex" justifyContent="flex-end" gap={0.75}>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<HistoryIcon sx={{ fontSize: '15px !important' }} />}
                          onClick={() => navigate(`/timeline?awb=${encodeURIComponent(r.awb)}`)}
                          sx={{
                            borderColor: '#cbd5e1',
                            color: '#0f172a',
                            bgcolor: '#fff',
                            py: 0.2,
                            px: 1,
                            fontSize: '0.74rem',
                          }}
                        >
                          Timeline
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={
                            hasConv ? (
                              <ChatBubbleOutlineIcon sx={{ fontSize: '14px !important' }} />
                            ) : (
                              <AutoAwesomeIcon sx={{ fontSize: '14px !important' }} />
                            )
                          }
                          onClick={() => void startOrOpenChat(r)}
                          sx={{
                            py: 0.2,
                            px: 1.2,
                            fontSize: '0.74rem',
                            background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)',
                          }}
                        >
                          {hasConv ? 'Open Chat' : 'Start AI Chat'}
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

        <Box
          px={2}
          py={0.8}
          display="flex"
          justifyContent="space-between"
          alignItems="center"
          flexWrap="wrap"
          gap={1}
          borderTop="1px solid #f1f5f9"
          flexShrink={0}
        >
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
