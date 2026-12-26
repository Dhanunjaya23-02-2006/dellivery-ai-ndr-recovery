import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Snackbar,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import SettingsIcon from '@mui/icons-material/Settings';
import StorageRoundedIcon from '@mui/icons-material/StorageRounded';
import LayersIcon from '@mui/icons-material/Layers';
import PsychologyIcon from '@mui/icons-material/Psychology';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import DnsOutlinedIcon from '@mui/icons-material/DnsOutlined';
import SpeedIcon from '@mui/icons-material/Speed';
import CableIcon from '@mui/icons-material/Cable';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import BoltIcon from '@mui/icons-material/Bolt';
import CloudSyncOutlinedIcon from '@mui/icons-material/CloudSyncOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import SyncIcon from '@mui/icons-material/Sync';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import SecurityIcon from '@mui/icons-material/Security';
import SmartToyOutlinedIcon from '@mui/icons-material/SmartToyOutlined';
import CloseIcon from '@mui/icons-material/Close';
import { api } from '../api/endpoints';

interface SystemSettingsData {
  tmsBaseUrl: string;
  tmsKeyConfigured: boolean;
  tmsRateLimitPerMin: number;
  tmsTimeoutMs: number;
  aiProvider: string;
  aiModel?: string;
  redisMode: string;
  evalEndpointsEnabled: boolean;
  piiSaltConfigured?: boolean;
  costModel: {
    usdToInr?: number;
    groqInputPer1MUsd?: number;
    groqOutputPer1MUsd?: number;
    rtoSavingsPerShipmentInr?: number;
    messagingCostPerConversationInr?: number;
  };
  runtimePreferences: {
    autoPollEnabled?: boolean;
    pollIntervalMs?: number;
  };
}

interface HealthData {
  ok?: boolean;
  timestamp?: string;
  database?: { ok: boolean; error?: string };
  redis?: { ok: boolean; mode: string; error?: string };
  aiProvider?: string;
  evalEndpointsEnabled?: boolean;
}

interface ActivityEntry {
  service: string;
  status: 'Healthy' | 'Pending' | 'Enabled' | 'Synced' | 'Error';
  lastUpdated: string;
  details: string;
}

type ModalKey = 'db' | 'redis' | 'ai' | 'security' | 'rate' | 'logs' | null;

function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: 'green' | 'amber' | 'blue' | 'slate';
}) {
  const palette = {
    green: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', dot: '#10b981' },
    amber: { bg: '#fffbeb', color: '#b45309', border: '#fde68a', dot: '#f59e0b' },
    blue: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', dot: '#3b82f6' },
    slate: { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1', dot: '#64748b' },
  }[tone];

  return (
    <Chip
      size="small"
      icon={
        <Box
          component="span"
          sx={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            bgcolor: palette.dot,
            ml: '7px !important',
            mr: '-2px !important',
            flexShrink: 0,
          }}
        />
      }
      label={label}
      sx={{
        height: 23,
        bgcolor: palette.bg,
        color: palette.color,
        border: `1px solid ${palette.border}`,
        fontWeight: 700,
        fontSize: '0.71rem',
      }}
    />
  );
}

function TopServiceStripCard({
  title,
  subtitle,
  pillLabel,
  pillTone,
  iconBg,
  icon,
  onClick,
}: {
  title: string;
  subtitle: string;
  pillLabel: string;
  pillTone: 'green' | 'amber' | 'blue';
  iconBg: string;
  icon: ReactNode;
  onClick: () => void;
}) {
  return (
    <Card
      onClick={onClick}
      className="kpi-card-hover"
      sx={{
        cursor: 'pointer',
        borderRadius: '13px',
        border: '1px solid #e2e8f0',
        bgcolor: '#ffffff',
        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
      }}
    >
      <CardContent
        sx={{
          p: '10px 14px !important',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Box display="flex" alignItems="center" gap={1.2} minWidth={0}>
          <Box
            sx={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              bgcolor: iconBg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {icon}
          </Box>
          <Box minWidth={0}>
            <Box display="flex" alignItems="center" gap={0.75}>
              <Typography fontWeight={700} fontSize="0.88rem" color="#0f172a" noWrap>
                {title}
              </Typography>
              <StatusPill label={pillLabel} tone={pillTone} />
            </Box>
            <Typography fontSize="0.72rem" color="#64748b" noWrap mt={0.15}>
              {subtitle}
            </Typography>
          </Box>
        </Box>
        <ChevronRightIcon sx={{ fontSize: 18, color: '#94a3b8', flexShrink: 0 }} />
      </CardContent>
    </Card>
  );
}

function TmsCloudVector() {
  return (
    <Box
      sx={{
        width: { xs: 110, lg: 132 },
        height: { xs: 96, lg: 112 },
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg viewBox="0 0 140 120" width="100%" height="100%" aria-label="TMS Cloud Sync">
        <defs>
          <linearGradient id="cloudGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#1d63f0" />
          </linearGradient>
        </defs>
        <circle cx="70" cy="54" r="46" fill="#eff6ff" />
        <path
          d="M42 74h56a16 16 0 0 0 2-31.8A24 24 0 0 0 53.5 34a19 19 0 0 0-17.2 13.8A14 14 0 0 0 42 74Z"
          fill="url(#cloudGrad)"
        />
        <circle cx="70" cy="54" r="14" fill="#ffffff" fillOpacity="0.22" />
        <path
          d="M63 52a8 8 0 0 1 13.4-3.5M77 56a8 8 0 0 1-13.4 3.5"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <polygon points="75,45 78,51 72,50" fill="#ffffff" />
        <polygon points="65,63 62,57 68,58" fill="#ffffff" />
        {/* Server stack below */}
        <rect x="48" y="80" width="44" height="10" rx="3" fill="#0f2d63" />
        <circle cx="55" cy="85" r="1.7" fill="#38bdf8" />
        <rect x="48" y="93" width="44" height="10" rx="3" fill="#1e3a8a" />
        <circle cx="55" cy="98" r="1.7" fill="#34d399" />
      </svg>
    </Box>
  );
}

function formatTs(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} • ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function SystemSettingsPage() {
  const [settings, setSettings] = useState<SystemSettingsData | null>(
    () => api.peekSettings<SystemSettingsData>() ?? null
  );
  const [health, setHealth] = useState<HealthData | null>(null);
  const [tenantApiKey, setTenantApiKey] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncCount, setSyncCount] = useState<number | null>(null);
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<ModalKey>(null);

  // Editable config fields inside Quick Settings modals
  const [usdToInr, setUsdToInr] = useState(85);
  const [rtoSavingsUnit, setRtoSavingsUnit] = useState(175);
  const [msgCostUnit, setMsgCostUnit] = useState(0.25);
  const [autoPollEnabled, setAutoPollEnabled] = useState(false);
  const [pollIntervalMs, setPollIntervalMs] = useState(60000);
  const [savingSettings, setSavingSettings] = useState(false);

  const [activityLogs, setActivityLogs] = useState<ActivityEntry[]>([]);
  const [snack, setSnack] = useState<{ severity: 'success' | 'info' | 'warning'; message: string } | null>(null);

  const buildInitialLogs = useCallback((h: HealthData, s: SystemSettingsData): ActivityEntry[] => {
    const ts = formatTs(h.timestamp);
    return [
      {
        service: 'Database',
        status: h.database?.ok ? 'Healthy' : 'Pending',
        lastUpdated: ts,
        details: h.database?.ok ? 'Neon PostgreSQL active' : h.database?.error || 'Connection not verified',
      },
      {
        service: 'Redis',
        status: h.redis?.ok ? 'Healthy' : 'Pending',
        lastUpdated: ts,
        details: h.redis?.ok ? `Upstash ${h.redis.mode} active` : 'Memory fallback active',
      },
      {
        service: 'AI Provider',
        status: 'Healthy',
        lastUpdated: ts,
        details:
          s.aiProvider === 'groq'
            ? `Groq (${s.aiModel ?? 'openai/gpt-oss-120b'}) ready`
            : 'Deterministic rule-NLU active',
      },
      {
        service: 'Evaluation API',
        status: s.evalEndpointsEnabled ? 'Enabled' : 'Pending',
        lastUpdated: ts,
        details: s.evalEndpointsEnabled ? 'Automated eval routes active' : 'Disabled by flag',
      },
    ];
  }, []);

  const load = useCallback(async (force = false) => {
    const [s, h] = await Promise.all([api.getSettings(force), api.getHealth()]);
    setSettings(s);
    setHealth(h);
    setUsdToInr(Number(s?.costModel?.usdToInr ?? 85));
    setRtoSavingsUnit(Number(s?.costModel?.rtoSavingsPerShipmentInr ?? 175));
    setMsgCostUnit(Number(s?.costModel?.messagingCostPerConversationInr ?? 0.25));
    setAutoPollEnabled(Boolean(s?.runtimePreferences?.autoPollEnabled));
    setPollIntervalMs(Number(s?.runtimePreferences?.pollIntervalMs ?? 60000));
    setActivityLogs((prev) => (prev.length === 0 ? buildInitialLogs(h, s) : prev));
  }, [buildInitialLogs]);

  useEffect(() => {
    void load(false);
  }, [load]);

  const prependLog = (entry: ActivityEntry) => {
    setActivityLogs((prev) => [entry, ...prev].slice(0, 20));
  };

  const handleTest = async (service: 'db' | 'redis' | 'ai' | 'all') => {
    setTestingKey(service);
    try {
      const res = await api.testInfrastructure(service);
      const r = res.results as {
        db?: { ok: boolean; latencyMs: number; error?: string };
        redis?: { ok: boolean; mode: string; latencyMs: number };
        ai?: { ok: boolean; provider: string; model: string; latencyMs: number; error?: string };
      };
      const ts = formatTs(res.timestamp);

      if (r.db) {
        setHealth((h) => ({ ...h, database: { ok: r.db!.ok, error: r.db!.error } }));
        prependLog({
          service: 'Database',
          status: r.db.ok ? 'Healthy' : 'Error',
          lastUpdated: ts,
          details: r.db.ok ? `Neon check passed (${r.db.latencyMs}ms)` : r.db.error || 'DB error',
        });
      }
      if (r.redis) {
        setHealth((h) => ({ ...h, redis: { ok: r.redis!.ok, mode: r.redis!.mode } }));
        prependLog({
          service: 'Redis',
          status: r.redis.ok ? 'Healthy' : 'Error',
          lastUpdated: ts,
          details: r.redis.ok
            ? `Upstash ${r.redis.mode} PONG (${r.redis.latencyMs}ms)`
            : 'Redis check failed',
        });
      }
      if (r.ai) {
        prependLog({
          service: 'AI Provider',
          status: r.ai.ok ? 'Healthy' : 'Error',
          lastUpdated: ts,
          details: r.ai.ok
            ? `${r.ai.provider} (${r.ai.model}) verified in ${r.ai.latencyMs}ms`
            : r.ai.error || 'AI probe failed',
        });
      }

      setSnack({
        severity: 'success',
        message:
          service === 'all'
            ? 'All infrastructure connections tested successfully.'
            : `${service.toUpperCase()} connection check passed.`,
      });
    } catch (err) {
      setSnack({
        severity: 'warning',
        message: err instanceof Error ? err.message : 'Connection test failed',
      });
    } finally {
      setTestingKey(null);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await api.syncTms({
        tenantApiKey: tenantApiKey.trim() || undefined,
        datasetLimit: 200,
      });
      setSyncCount(res.synced ?? 0);
      prependLog({
        service: 'TMS Sandbox',
        status: 'Synced',
        lastUpdated: formatTs(),
        details: `Synced ${res.synced} NDR records (${res.source})`,
      });
      setSnack({ severity: 'success', message: `Synced ${res.synced} NDR records from ${res.source}` });
    } catch (err) {
      setSnack({
        severity: 'warning',
        message: err instanceof Error ? err.message : 'TMS sync failed',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      await api.updateSettings({
        costModel: {
          ...(settings?.costModel ?? {}),
          usdToInr,
          rtoSavingsPerShipmentInr: rtoSavingsUnit,
          messagingCostPerConversationInr: msgCostUnit,
        },
        runtimePreferences: {
          autoPollEnabled,
          pollIntervalMs,
        },
      });
      await load(true);
      prependLog({
        service: 'Configuration',
        status: 'Healthy',
        lastUpdated: formatTs(),
        details: 'Updated runtime preferences & cost model',
      });
      setActiveModal(null);
      setSnack({ severity: 'success', message: 'System settings saved cleanly.' });
    } catch (err) {
      setSnack({
        severity: 'warning',
        message: err instanceof Error ? err.message : 'Failed to update settings',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const dbOk = Boolean(health?.database?.ok);
  const redisOk = Boolean(health?.redis?.ok);
  const redisLabel =
    (health?.redis?.mode ?? settings?.redisMode) === 'upstash-tls'
      ? 'TLS Mode'
      : health?.redis?.mode ?? settings?.redisMode ?? 'Memory';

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
            <SettingsIcon sx={{ fontSize: 22 }} />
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
              System Settings &amp; Infrastructure
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.79rem', display: 'block' }}>
              Manage services, integrations and system configurations.
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* Row 1: 4 Service Strip Cards */}
      <Box
        className="page-shrink-0"
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
          gap: 1.25,
        }}
      >
        <TopServiceStripCard
          title="Database"
          subtitle="Neon PostgreSQL"
          pillLabel={dbOk ? 'Connected' : 'Pending'}
          pillTone={dbOk ? 'green' : 'amber'}
          iconBg="#eff6ff"
          icon={<StorageRoundedIcon sx={{ fontSize: 19, color: '#1d63f0' }} />}
          onClick={() => setActiveModal('db')}
        />
        <TopServiceStripCard
          title="Redis"
          subtitle="Upstash Redis"
          pillLabel={redisLabel}
          pillTone={redisOk ? 'green' : 'amber'}
          iconBg="#f3e8ff"
          icon={<LayersIcon sx={{ fontSize: 19, color: '#7c3aed' }} />}
          onClick={() => setActiveModal('redis')}
        />
        <TopServiceStripCard
          title="AI Provider"
          subtitle={settings?.aiModel ?? 'Inference Provider'}
          pillLabel={settings?.aiProvider === 'groq' ? 'Groq' : settings?.aiProvider ?? 'Groq'}
          pillTone="blue"
          iconBg="#ecfeff"
          icon={<PsychologyIcon sx={{ fontSize: 19, color: '#0891b2' }} />}
          onClick={() => setActiveModal('ai')}
        />
        <TopServiceStripCard
          title="Evaluation API"
          subtitle="Evaluation Feature"
          pillLabel={settings?.evalEndpointsEnabled ? 'Enabled' : 'Disabled'}
          pillTone={settings?.evalEndpointsEnabled ? 'green' : 'amber'}
          iconBg="#ecfdf5"
          icon={<VerifiedUserIcon sx={{ fontSize: 19, color: '#10b981' }} />}
          onClick={() => setActiveModal('security')}
        />
      </Box>

      {/* Row 2: Runtime Infrastructure + TMS Sandbox Synchronization */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1.08fr' },
          gap: 1.25,
          flex: { xs: 'none', md: '1.15 1 0%' },
          minHeight: 0,
        }}
      >
        {/* Left: Runtime Infrastructure */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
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
              gap: 1,
              minHeight: 0,
            }}
          >
            <Box flexShrink={0}>
              <Box display="flex" alignItems="center" gap={0.85}>
                <DnsOutlinedIcon sx={{ fontSize: 19, color: '#1d63f0' }} />
                <Typography fontWeight={700} fontSize="0.94rem" color="#0f172a">
                  Runtime Infrastructure
                </Typography>
              </Box>
              <Typography fontSize="0.73rem" color="#64748b" mt={0.15}>
                Database, cache and AI provider configuration.
              </Typography>
            </Box>

            <Box flex={1} minHeight={0} display="flex" flexDirection="column" justifyContent="space-evenly">
              {[
                {
                  key: 'db' as const,
                  iconBg: '#eff6ff',
                  icon: <StorageRoundedIcon sx={{ fontSize: 18, color: '#1d4ed8' }} />,
                  name: 'PostgreSQL',
                  sub: 'Database connection status',
                  pill: dbOk ? 'Connected' : 'Pending',
                  tone: (dbOk ? 'green' : 'amber') as 'green' | 'amber',
                  btnLabel: 'Test',
                  btnIcon: <CableIcon sx={{ fontSize: 14, color: '#1d63f0' }} />,
                  onAction: () => void handleTest('db'),
                },
                {
                  key: 'redis' as const,
                  iconBg: '#fef2f2',
                  icon: <LayersIcon sx={{ fontSize: 18, color: '#dc2626' }} />,
                  name: 'Redis',
                  sub: `Cache coordination (${redisLabel})`,
                  pill: redisOk ? 'Connected' : 'Fallback',
                  tone: (redisOk ? 'green' : 'amber') as 'green' | 'amber',
                  btnLabel: 'Test',
                  btnIcon: <CableIcon sx={{ fontSize: 14, color: '#1d63f0' }} />,
                  onAction: () => void handleTest('redis'),
                },
                {
                  key: 'ai' as const,
                  iconBg: '#f8fafc',
                  icon: <SmartToyOutlinedIcon sx={{ fontSize: 18, color: '#0f172a' }} />,
                  name: 'AI Provider',
                  sub: `Model provider: ${settings?.aiProvider === 'groq' ? `Groq (${settings?.aiModel ?? 'gpt-oss-120b'})` : 'Deterministic'}`,
                  pill: 'Configured',
                  tone: 'blue' as const,
                  btnLabel: 'Test',
                  btnIcon: <CableIcon sx={{ fontSize: 14, color: '#1d63f0' }} />,
                  onAction: () => void handleTest('ai'),
                },
                {
                  key: 'rate' as const,
                  iconBg: '#eff6ff',
                  icon: <SpeedIcon sx={{ fontSize: 18, color: '#1d63f0' }} />,
                  name: 'API Rate Limit',
                  sub: `TMS: ${settings?.tmsRateLimitPerMin ?? 30} RPM / Key`,
                  pill: 'Active',
                  tone: 'blue' as const,
                  btnLabel: 'View',
                  btnIcon: <VisibilityOutlinedIcon sx={{ fontSize: 14, color: '#1d63f0' }} />,
                  onAction: () => setActiveModal('rate'),
                },
              ].map((row, idx) => (
                <Box
                  key={row.key}
                  display="flex"
                  alignItems="center"
                  justifyContent="space-between"
                  gap={1}
                  py={0.55}
                  borderBottom={idx < 3 ? '1px solid #f1f5f9' : 'none'}
                >
                  <Box display="flex" alignItems="center" gap={1.15} minWidth={0}>
                    <Box
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: '8px',
                        bgcolor: row.iconBg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {row.icon}
                    </Box>
                    <Box minWidth={0}>
                      <Typography fontWeight={700} fontSize="0.82rem" color="#0f172a" noWrap>
                        {row.name}
                      </Typography>
                      <Typography fontSize="0.7rem" color="#64748b" noWrap>
                        {row.sub}
                      </Typography>
                    </Box>
                  </Box>

                  <Box display="flex" alignItems="center" gap={1} flexShrink={0}>
                    <StatusPill label={row.pill} tone={row.tone} />
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={testingKey !== null}
                      startIcon={
                        testingKey === row.key ? (
                          <CircularProgress size={12} />
                        ) : (
                          row.btnIcon
                        )
                      }
                      onClick={row.onAction}
                      sx={{
                        height: 28,
                        minWidth: 70,
                        px: 1.25,
                        borderRadius: '8px',
                        borderColor: '#cbd5e1',
                        color: '#0f172a',
                        fontWeight: 600,
                        fontSize: '0.74rem',
                        textTransform: 'none',
                      }}
                    >
                      {row.btnLabel}
                    </Button>
                  </Box>
                </Box>
              ))}
            </Box>

            <Button
              fullWidth
              variant="contained"
              size="small"
              disabled={testingKey !== null}
              startIcon={
                testingKey === 'all' ? (
                  <CircularProgress size={14} color="inherit" />
                ) : (
                  <BoltIcon sx={{ fontSize: 17 }} />
                )
              }
              onClick={() => void handleTest('all')}
              sx={{
                height: 36,
                borderRadius: '9px',
                bgcolor: '#1d63f0',
                fontWeight: 600,
                fontSize: '0.82rem',
                textTransform: 'none',
                flexShrink: 0,
                '&:hover': { bgcolor: '#1557d0' },
              }}
            >
              {testingKey === 'all' ? 'Testing Connections...' : 'Test All Connections'}
            </Button>
          </CardContent>
        </Card>

        {/* Right: TMS Sandbox Synchronization */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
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
              gap: 1.15,
              minHeight: 0,
            }}
          >
            <Box display="flex" justifyContent="space-between" alignItems="flex-start" gap={1} flexShrink={0}>
              <Box>
                <Box display="flex" alignItems="center" gap={0.85}>
                  <CloudSyncOutlinedIcon sx={{ fontSize: 19, color: '#1d63f0' }} />
                  <Typography fontWeight={700} fontSize="0.94rem" color="#0f172a">
                    TMS Sandbox Synchronization
                  </Typography>
                </Box>
                <Typography fontSize="0.73rem" color="#64748b" mt={0.15}>
                  Sync with TMS sandbox to receive NDR events.
                </Typography>
              </Box>
              <StatusPill
                label={syncCount !== null ? `Synced (${syncCount})` : settings?.tmsKeyConfigured ? 'Key Ready' : 'Awaiting Sync'}
                tone={syncCount !== null ? 'green' : 'amber'}
              />
            </Box>

            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                bgcolor: '#f8fafc',
                border: '1px solid #eef2f6',
                borderRadius: '12px',
                p: 1.75,
                display: 'flex',
                flexDirection: { xs: 'column', sm: 'row' },
                alignItems: 'center',
                gap: 2,
              }}
            >
              <TmsCloudVector />

              <Box flex={1} minWidth={0} width="100%" display="flex" flexDirection="column" gap={1}>
                <Box>
                  <Typography fontWeight={700} fontSize="0.9rem" color="#0f172a">
                    NDR Events API
                  </Typography>
                  <Typography fontSize="0.72rem" color="#64748b" noWrap>
                    Endpoint: <code>{settings?.tmsBaseUrl ?? 'https://d2fx6o52qv8n2b.cloudfront.net'}</code>
                  </Typography>
                </Box>

                <Box>
                  <Typography fontSize="0.74rem" fontWeight={700} color="#334155" mb={0.4}>
                    Tenant API Key
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type="password"
                    placeholder="Enter tenant API key (optional)"
                    value={tenantApiKey}
                    onChange={(e) => setTenantApiKey(e.target.value)}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <LockOutlinedIcon sx={{ fontSize: 16, color: '#64748b' }} />
                        </InputAdornment>
                      ),
                    }}
                    sx={{
                      bgcolor: '#ffffff',
                      '& .MuiOutlinedInput-root': { height: 36, fontSize: '0.8rem', borderRadius: '9px' },
                    }}
                  />
                </Box>

                <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} mt={0.25}>
                  <Box display="flex" alignItems="center" gap={0.55}>
                    <InfoOutlinedIcon sx={{ fontSize: 15, color: '#1d63f0' }} />
                    <Typography fontSize="0.71rem" color="#475569">
                      Key is securely stored and masked.
                    </Typography>
                  </Box>

                  <Button
                    variant="contained"
                    size="small"
                    disabled={syncing}
                    startIcon={syncing ? <CircularProgress size={14} color="inherit" /> : <SyncIcon sx={{ fontSize: 17 }} />}
                    onClick={() => void handleSync()}
                    sx={{
                      height: 35,
                      px: 1.85,
                      borderRadius: '9px',
                      bgcolor: '#1d63f0',
                      fontWeight: 600,
                      fontSize: '0.8rem',
                      textTransform: 'none',
                      '&:hover': { bgcolor: '#1557d0' },
                    }}
                  >
                    {syncing ? 'Syncing...' : 'Sync NDR Events'}
                  </Button>
                </Box>
              </Box>
            </Box>
          </CardContent>
        </Card>
      </Box>

      {/* Row 3: System Activity + Quick Settings */}
      <Box
        className="page-shrink-0"
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1.12fr 1fr' },
          gap: 1.25,
        }}
      >
        {/* Bottom Left: System Activity */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          }}
        >
          <CardContent sx={{ p: '11px 16px !important' }}>
            <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={0.75}>
              <Box>
                <Box display="flex" alignItems="center" gap={0.8}>
                  <ShowChartIcon sx={{ fontSize: 18, color: '#1d63f0' }} />
                  <Typography fontWeight={700} fontSize="0.92rem" color="#0f172a">
                    System Activity
                  </Typography>
                </Box>
                <Typography fontSize="0.72rem" color="#64748b">
                  Latest system events and status.
                </Typography>
              </Box>
              <Button
                size="small"
                endIcon={<ArrowForwardIcon sx={{ fontSize: 14 }} />}
                onClick={() => setActiveModal('logs')}
                sx={{ fontSize: '0.74rem', fontWeight: 600, textTransform: 'none', py: 0, color: '#1d63f0' }}
              >
                View Logs
              </Button>
            </Box>

            <Table size="small" sx={{ '& th, & td': { py: 0.45, fontSize: '0.74rem', borderBottomColor: '#f1f5f9', whiteSpace: 'nowrap' } }}>
              <TableHead>
                <TableRow sx={{ '& th': { color: '#64748b', fontWeight: 600 } }}>
                  <TableCell>Service</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Last Updated</TableCell>
                  <TableCell>Details</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {activityLogs.slice(0, 4).map((log, i) => (
                  <TableRow key={`${log.service}-${i}`}>
                    <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>{log.service}</TableCell>
                    <TableCell>
                      <StatusPill
                        label={log.status}
                        tone={
                          log.status === 'Healthy' || log.status === 'Enabled' || log.status === 'Synced'
                            ? 'green'
                            : 'amber'
                        }
                      />
                    </TableCell>
                    <TableCell sx={{ color: '#475569' }}>{log.lastUpdated}</TableCell>
                    <TableCell sx={{ color: '#334155', maxWidth: 210, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {log.details}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Bottom Right: Quick Settings */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          }}
        >
          <CardContent sx={{ p: '11px 16px !important', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <Box mb={0.9}>
              <Box display="flex" alignItems="center" gap={0.8}>
                <SettingsIcon sx={{ fontSize: 18, color: '#1d63f0' }} />
                <Typography fontWeight={700} fontSize="0.92rem" color="#0f172a">
                  Quick Settings
                </Typography>
              </Box>
              <Typography fontSize="0.72rem" color="#64748b">
                Common configuration options.
              </Typography>
            </Box>

            <Box display="grid" gridTemplateColumns={{ xs: '1fr', sm: '1fr 1fr' }} gap={1}>
              {[
                {
                  key: 'db' as const,
                  title: 'Database Settings',
                  sub: 'Configure PostgreSQL & cost',
                  iconBg: '#eff6ff',
                  icon: <StorageRoundedIcon sx={{ fontSize: 18, color: '#1d63f0' }} />,
                },
                {
                  key: 'redis' as const,
                  title: 'Redis Settings',
                  sub: 'Manage cache & polling',
                  iconBg: '#f3e8ff',
                  icon: <LayersIcon sx={{ fontSize: 18, color: '#7c3aed' }} />,
                },
                {
                  key: 'ai' as const,
                  title: 'AI Provider Settings',
                  sub: 'Configure Groq inference',
                  iconBg: '#ecfeff',
                  icon: <SmartToyOutlinedIcon sx={{ fontSize: 18, color: '#0891b2' }} />,
                },
                {
                  key: 'security' as const,
                  title: 'Security Settings',
                  sub: 'Manage PII & eval policies',
                  iconBg: '#eff6ff',
                  icon: <SecurityIcon sx={{ fontSize: 18, color: '#1d63f0' }} />,
                },
              ].map((card) => (
                <Box
                  key={card.key}
                  onClick={() => setActiveModal(card.key)}
                  sx={{
                    cursor: 'pointer',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    bgcolor: '#fcfdff',
                    p: '9px 11px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                    transition: 'all 0.15s ease',
                    '&:hover': { borderColor: '#93c5fd', bgcolor: '#f4f8ff' },
                  }}
                >
                  <Box display="flex" alignItems="center" gap={1.1} minWidth={0}>
                    <Box
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: '9px',
                        bgcolor: card.iconBg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {card.icon}
                    </Box>
                    <Box minWidth={0}>
                      <Typography fontWeight={700} fontSize="0.79rem" color="#0f172a" noWrap>
                        {card.title}
                      </Typography>
                      <Typography fontSize="0.69rem" color="#64748b" noWrap>
                        {card.sub}
                      </Typography>
                    </Box>
                  </Box>
                  <ChevronRightIcon sx={{ fontSize: 17, color: '#94a3b8', flexShrink: 0 }} />
                </Box>
              ))}
            </Box>
          </CardContent>
        </Card>
      </Box>

      {/* Modals for Rate Limits, Quick Settings, and Activity Logs */}
      <Dialog
        open={activeModal !== null}
        onClose={() => setActiveModal(null)}
        maxWidth={activeModal === 'logs' ? 'md' : 'sm'}
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 3 } } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography fontWeight={700}>
            {activeModal === 'db' && 'Database & Cost Model Settings'}
            {activeModal === 'redis' && 'Redis Coordination & Polling Settings'}
            {activeModal === 'ai' && 'AI Provider Configuration (Groq)'}
            {activeModal === 'security' && 'Security, PII Masking & Eval Policies'}
            {activeModal === 'rate' && 'TMS API Rate Limit & Timeout Budget'}
            {activeModal === 'logs' && 'Recent System Activity Logs'}
          </Typography>
          <IconButton size="small" onClick={() => setActiveModal(null)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent dividers>
          {activeModal === 'db' && (
            <Box display="flex" flexDirection="column" gap={1.5}>
              <Alert severity={dbOk ? 'success' : 'warning'}>
                Neon PostgreSQL connection: <strong>{dbOk ? 'Healthy & Pooled' : 'Unverified'}</strong>
              </Alert>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="RTO Freight Savings Estimate (INR / rescue)"
                value={rtoSavingsUnit}
                onChange={(e) => setRtoSavingsUnit(Number(e.target.value) || 175)}
              />
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Messaging Cost Assumption (INR / conversation)"
                value={msgCostUnit}
                onChange={(e) => setMsgCostUnit(Number(e.target.value) || 0.25)}
              />
            </Box>
          )}

          {activeModal === 'redis' && (
            <Box display="flex" flexDirection="column" gap={1.5}>
              <Alert severity={redisOk ? 'success' : 'warning'}>
                Upstash Redis Mode: <strong>{redisLabel}</strong> (Distributed Lock + Rate Limiting + L2 Cache)
              </Alert>
              <FormControlLabel
                control={
                  <Switch
                    checked={autoPollEnabled}
                    onChange={(e) => setAutoPollEnabled(e.target.checked)}
                  />
                }
                label="Enable Background TMS Polling Worker"
              />
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Polling Interval (ms)"
                value={pollIntervalMs}
                onChange={(e) => setPollIntervalMs(Number(e.target.value) || 60000)}
              />
            </Box>
          )}

          {activeModal === 'ai' && (
            <Box display="flex" flexDirection="column" gap={1.5}>
              <Typography variant="body2">
                <strong>Provider:</strong> {settings?.aiProvider ?? 'groq'}
              </Typography>
              <Typography variant="body2">
                <strong>Active Model:</strong> <code>{settings?.aiModel ?? 'openai/gpt-oss-120b'}</code>
              </Typography>
              <Divider />
              <TextField
                fullWidth
                size="small"
                type="number"
                label="USD to INR Conversion Rate"
                value={usdToInr}
                onChange={(e) => setUsdToInr(Number(e.target.value) || 85)}
              />
            </Box>
          )}

          {activeModal === 'security' && (
            <Box display="flex" flexDirection="column" gap={1.1}>
              <Typography variant="body2">
                <strong>PII Masking Before LLM:</strong> Enforced (Names, Phones, Addresses redacted)
              </Typography>
              <Typography variant="body2">
                <strong>PII Hash Salt Configured:</strong> {settings?.piiSaltConfigured ? 'Yes (SHA-256 salted)' : 'Default'}
              </Typography>
              <Typography variant="body2">
                <strong>Evaluation Endpoints Flag:</strong> {settings?.evalEndpointsEnabled ? 'Enabled' : 'Disabled'}
              </Typography>
              <Typography variant="body2">
                <strong>API Key Logging Policy:</strong> Never logged in console, DB, or responses
              </Typography>
            </Box>
          )}

          {activeModal === 'rate' && (
            <Box display="flex" flexDirection="column" gap={1.1}>
              <Typography variant="body2">
                <strong>TMS Sandbox Rate Limit:</strong> {settings?.tmsRateLimitPerMin ?? 30} requests / min per API key
              </Typography>
              <Typography variant="body2">
                <strong>HTTP Request Timeout:</strong> {settings?.tmsTimeoutMs ?? 8000} ms with exponential backoff + jitter
              </Typography>
              <Typography variant="body2">
                <strong>Write-back Protection:</strong> Redis distributed lock + Idempotency-Key + read-after-write reconciliation
              </Typography>
            </Box>
          )}

          {activeModal === 'logs' && (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Service</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Timestamp</TableCell>
                  <TableCell>Details</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {activityLogs.map((l, i) => (
                  <TableRow key={`${l.service}-modal-${i}`}>
                    <TableCell sx={{ fontWeight: 700 }}>{l.service}</TableCell>
                    <TableCell>{l.status}</TableCell>
                    <TableCell>{l.lastUpdated}</TableCell>
                    <TableCell>{l.details}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setActiveModal(null)} sx={{ textTransform: 'none' }}>Close</Button>
          {(activeModal === 'db' || activeModal === 'redis' || activeModal === 'ai') && (
            <Button
              variant="contained"
              disabled={savingSettings}
              onClick={() => void handleSaveSettings()}
              sx={{ bgcolor: '#1d63f0', textTransform: 'none', fontWeight: 600 }}
            >
              {savingSettings ? 'Saving...' : 'Save Configuration'}
            </Button>
          )}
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
