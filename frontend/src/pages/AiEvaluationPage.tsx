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
  IconButton,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import ScienceIcon from '@mui/icons-material/Science';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import ForumIcon from '@mui/icons-material/Forum';
import LanguageIcon from '@mui/icons-material/Language';
import ShieldIcon from '@mui/icons-material/Shield';
import DonutLargeIcon from '@mui/icons-material/DonutLarge';
import SettingsIcon from '@mui/icons-material/Settings';
import TrackChangesIcon from '@mui/icons-material/TrackChanges';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import BlockIcon from '@mui/icons-material/Block';
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined';
import CurrencyRupeeIcon from '@mui/icons-material/CurrencyRupee';
import EqualizerIcon from '@mui/icons-material/Equalizer';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import HistoryIcon from '@mui/icons-material/History';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import CloseIcon from '@mui/icons-material/Close';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { api } from '../api/endpoints';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';

export interface EvalReport {
  timestamp: string;
  totalConversations: number;
  metrics: {
    outcomeAccuracy: number;
    languageAccuracy: number;
    intentAccuracy: number;
    piiMaskingRate: number;
    optOutComplianceRate: number;
    tmsWritebackAccuracy: number;
    duplicatePreventionRate: number;
    agentResponseValidityRate: number;
  };
  breakdown: Record<string, { total: number; passed: number; accuracy: number }>;
  languageBreakdown?: Record<
    string,
    { total: number; passed: number; accuracy: number; piiPassed: number }
  >;
  costAnalysis: {
    rescuedShipments: number;
    totalLlmTokens: number;
    totalLlmCostInr: number;
    messagingCostInr: number;
    totalCostInr: number;
    costPerRescuedShipmentInr: number;
    estimatedRtoSavingsInr: number;
    netRoiMultiple: number;
    assumptions: {
      usdToInrRate: number;
      messagingCostPerConversationInr: number;
      rtoCostSavedPerRescueInr: number;
      llmMode: string;
    };
  };
  failures?: Array<{
    conversationId: string;
    goldAction: string;
    predictedAction: string;
    reason: string;
  }>;
}

interface EvalProgress {
  running: boolean;
  completed: number;
  total: number;
  currentLanguage: string;
  byLanguage: Record<string, { total: number; done: number; passed: number }>;
}

interface EvalSummaryResponse {
  summary: EvalReport | null;
  history?: EvalReport[];
  progress?: EvalProgress | null;
}

const LANGUAGES = [
  { code: 'en', label: 'English', dot: '#10b981', bar: '#10b981' },
  { code: 'hi', label: 'Hindi', dot: '#1d63f0', bar: '#1d63f0' },
  { code: 'hinglish', label: 'Hinglish', dot: '#f59e0b', bar: '#1d63f0' },
  { code: 'ta', label: 'Tamil', dot: '#8b5cf6', bar: '#8b5cf6' },
] as const;

const EVAL_MODULES = [
  { id: 'accuracy', label: 'Gold-standard Accuracy', icon: <TrackChangesIcon sx={{ fontSize: 18, color: '#1d63f0' }} /> },
  { id: 'pii', label: 'PII Masking', icon: <ShieldOutlinedIcon sx={{ fontSize: 18, color: '#1d63f0' }} /> },
  { id: 'optout', label: 'STOP Opt-out', icon: <BlockIcon sx={{ fontSize: 18, color: '#1d63f0' }} /> },
  { id: 'tms', label: 'TMS Reconciliation', icon: <StorageOutlinedIcon sx={{ fontSize: 18, color: '#1d63f0' }} /> },
  { id: 'cost', label: 'INR Cost per Rescue', icon: <CurrencyRupeeIcon sx={{ fontSize: 18, color: '#1d63f0' }} /> },
] as const;

function EvalKpiCard({
  value,
  title,
  subtitle,
  bg,
  border,
  accent,
  icon,
}: {
  value: string | number;
  title: string;
  subtitle: string;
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
        borderRadius: '12px',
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
          width: '48%',
          height: '62%',
          pointerEvents: 'none',
          opacity: 0.7,
        }}
      >
        <svg viewBox="0 0 120 60" width="100%" height="100%" preserveAspectRatio="none">
          <path
            d="M0,48 C22,40 42,18 68,26 C92,34 106,12 120,8 L120,60 L0,60 Z"
            fill={accent}
            fillOpacity="0.12"
          />
          <path
            d="M0,48 C22,40 42,18 68,26 C92,34 106,12 120,8"
            fill="none"
            stroke={accent}
            strokeOpacity="0.3"
            strokeWidth="2"
          />
        </svg>
      </Box>

      <CardContent
        sx={{
          p: '10px 14px !important',
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
        }}
      >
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
          <Typography
            sx={{
              fontWeight: 800,
              fontSize: { xs: '1.25rem', md: '1.45rem' },
              lineHeight: 1.05,
              color: '#0f172a',
            }}
          >
            {value}
          </Typography>
          <Typography fontWeight={700} fontSize="0.8rem" color="#0f172a" noWrap mt={0.2}>
            {title}
          </Typography>
          <Typography fontSize="0.7rem" color="#64748b" noWrap>
            {subtitle}
          </Typography>
        </Box>
      </CardContent>
    </Card>
  );
}

function EvaluationVectorHero() {
  return (
    <Box
      sx={{
        flex: '0 0 auto',
        width: { xs: '100%', sm: 230, lg: 265 },
        height: { xs: 140, md: 165 },
        borderRadius: '12px',
        background: 'linear-gradient(135deg, #eef4ff 0%, #f8fafc 100%)',
        border: '1px solid #e2e8f0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 1,
      }}
    >
      <svg viewBox="0 0 240 150" width="100%" height="100%" aria-label="Dellivery AI Eval Vector">
        <defs>
          <linearGradient id="evalScreen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1d63f0" />
            <stop offset="100%" stopColor="#0f2d63" />
          </linearGradient>
        </defs>
        <ellipse cx="120" cy="126" rx="84" ry="12" fill="#dbeafe" opacity="0.65" />
        {/* Floating chat bubbles */}
        <rect x="18" y="34" width="44" height="22" rx="6" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
        <line x1="25" y1="42" x2="52" y2="42" stroke="#93c5fd" strokeWidth="3" strokeLinecap="round" />
        <line x1="25" y1="49" x2="44" y2="49" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />

        <rect x="176" y="28" width="46" height="24" rx="6" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
        <line x1="184" y1="37" x2="212" y2="37" stroke="#60a5fa" strokeWidth="3" strokeLinecap="round" />
        <line x1="184" y1="44" x2="202" y2="44" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />

        {/* Robot head + laptop */}
        <rect x="86" y="54" width="76" height="52" rx="8" fill="url(#evalScreen)" />
        <text x="124" y="88" textAnchor="middle" fill="#ffffff" fontSize="24" fontWeight="800" fontFamily="sans-serif">
          D
        </text>
        <polygon points="74,108 174,108 186,120 62,120" fill="#cbd5e1" />
        <circle cx="80" cy="52" r="22" fill="#ffffff" stroke="#bfdbfe" strokeWidth="2" />
        <rect x="68" y="44" width="24" height="14" rx="7" fill="#0f2d63" />
        <circle cx="75" cy="51" r="2.5" fill="#38bdf8" />
        <circle cx="85" cy="51" r="2.5" fill="#38bdf8" />
        <line x1="80" y1="30" x2="80" y2="23" stroke="#1d63f0" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="80" cy="21" r="3" fill="#1d63f0" />
      </svg>
    </Box>
  );
}

function formatRunDate(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} • ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function AiEvaluationPage() {
  const cached = api.peekEvalSummary<EvalSummaryResponse>();
  const [report, setReport] = useState<EvalReport | null>(() => cached?.summary ?? null);
  const [history, setHistory] = useState<EvalReport[]>(
    () => cached?.history ?? (cached?.summary ? [cached.summary] : [])
  );
  const [progress, setProgress] = useState<EvalProgress | null>(() => cached?.progress ?? null);
  const [running, setRunning] = useState<boolean>(() => Boolean(cached?.progress?.running));

  const [selectedLang, setSelectedLang] = useState<string>('en');
  const [selectedModule, setSelectedModule] = useState<string>('accuracy');
  const [overviewMode, setOverviewMode] = useState<'results' | 'ready'>(() =>
    cached?.summary ? 'results' : 'ready'
  );
  const [detailsModalReport, setDetailsModalReport] = useState<EvalReport | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async (force = false) => {
    const res = (await api.getEvalSummary(force)) as EvalSummaryResponse;
    if (res.summary) {
      setReport(res.summary);
      setOverviewMode((prev) => (prev === 'ready' && res.summary ? 'results' : prev));
    }
    if (Array.isArray(res.history)) {
      setHistory(res.history);
    } else if (res.summary) {
      setHistory([res.summary]);
    }
    if (res.progress) {
      setProgress(res.progress);
      setRunning(res.progress.running);
    }
  }, []);

  useEffect(() => {
    void loadSummary(false);
  }, [loadSummary]);

  useRealtimeSocket(undefined, (ev, payload) => {
    if (ev === 'eval:progress') {
      const p = payload as EvalProgress;
      setProgress(p);
      setRunning(Boolean(p.running));
    } else if (ev === 'eval:completed') {
      const r = payload as EvalReport;
      setReport(r);
      setRunning(false);
      setProgress(null);
      setOverviewMode('results');
      void loadSummary(true);
    }
  });

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    setProgress({
      running: true,
      completed: 0,
      total: 300,
      currentLanguage: 'en',
      byLanguage: {
        en: { total: 75, done: 0, passed: 0 },
        hi: { total: 75, done: 0, passed: 0 },
        hinglish: { total: 75, done: 0, passed: 0 },
        ta: { total: 75, done: 0, passed: 0 },
      },
    });

    try {
      const data = (await api.runEval()) as EvalReport;
      setReport(data);
      setOverviewMode('results');
      await loadSummary(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation run failed');
    } finally {
      setRunning(false);
    }
  };

  const progressTotal = progress?.total ?? report?.totalConversations ?? 300;
  const progressDone = running ? (progress?.completed ?? 0) : report ? report.totalConversations : 0;
  const progressPct =
    progressTotal > 0 ? Math.min(100, Math.round((progressDone / progressTotal) * 100)) : 0;

  const selectedLangStats = report?.languageBreakdown?.[selectedLang];
  const selectedLangLabel = LANGUAGES.find((l) => l.code === selectedLang)?.label ?? 'English';
  const latestRuns = history.slice(0, 2);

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
            <ScienceIcon sx={{ fontSize: 22 }} />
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
              AI Evaluation
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.79rem', display: 'block' }}>
              Test, monitor and measure AI recovery performance across 300 conversations.
            </Typography>
          </Box>
        </Box>

        <Button
          variant="contained"
          size="small"
          disabled={running}
          startIcon={
            running ? (
              <CircularProgress size={14} color="inherit" />
            ) : (
              <PlayArrowIcon sx={{ fontSize: 18 }} />
            )
          }
          onClick={() => void handleRun()}
          sx={{
            height: 36,
            px: 2,
            borderRadius: '9px',
            bgcolor: '#1d63f0',
            fontWeight: 600,
            fontSize: '0.82rem',
            textTransform: 'none',
            boxShadow: '0 2px 6px rgba(29, 99, 240, 0.25)',
            '&:hover': { bgcolor: '#1557d0' },
          }}
        >
          {running ? `Evaluating (${progressDone}/${progressTotal})...` : 'Run Full Evaluation'}
        </Button>
      </Box>

      {error && (
        <Alert severity="error" className="page-shrink-0" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Row 1: 4 Pastel Sparkline KPI Cards */}
      <Box
        className="page-shrink-0"
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
          gap: 1.25,
        }}
      >
        <EvalKpiCard
          value={report?.totalConversations ?? 300}
          title="Total Conversations"
          subtitle="Gold-standard test dataset"
          bg="#f4f8ff"
          border="#dbeafe"
          accent="#1d63f0"
          icon={<ForumIcon sx={{ fontSize: 20 }} />}
        />
        <EvalKpiCard
          value={4}
          title="Languages"
          subtitle="English, Hindi, Hinglish, Tamil"
          bg="#f0fdf9"
          border="#ccfbf1"
          accent="#10b981"
          icon={<LanguageIcon sx={{ fontSize: 20 }} />}
        />
        <EvalKpiCard
          value={5}
          title="Evaluation Checks"
          subtitle="Accuracy, PII, STOP, TMS, Cost"
          bg="#f9f5ff"
          border="#e9d5ff"
          accent="#7c3aed"
          icon={<ShieldIcon sx={{ fontSize: 20 }} />}
        />
        <EvalKpiCard
          value={`${progressPct}%`}
          title="Progress"
          subtitle={
            running
              ? `Running (${progressDone}/${progressTotal})`
              : report
                ? `Completed • ${report.metrics.outcomeAccuracy}% accuracy`
                : 'Waiting to start evaluation'
          }
          bg="#fff8f1"
          border="#fed7aa"
          accent="#ea580c"
          icon={<DonutLargeIcon sx={{ fontSize: 20 }} />}
        />
      </Box>

      {/* Row 2: Evaluation Configuration + Evaluation Overview */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '340px minmax(0, 1fr)' },
          gap: 1.25,
          flex: { xs: 'none', md: '1.15 1 0%' },
          minHeight: 0,
        }}
      >
        {/* Left: Evaluation Configuration */}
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
            <Box>
              <Box display="flex" alignItems="center" gap={0.85} mb={1}>
                <SettingsIcon sx={{ fontSize: 19, color: '#1d63f0' }} />
                <Typography fontWeight={700} fontSize="0.94rem" color="#0f172a">
                  Evaluation Configuration
                </Typography>
              </Box>

              {[
                { label: 'Dataset', val: 'Gold Conversations' },
                { label: 'Total Test Cases', val: String(report?.totalConversations ?? 300) },
                { label: 'Language Coverage', val: '4 Languages' },
              ].map((r) => (
                <Box
                  key={r.label}
                  display="flex"
                  justifyContent="space-between"
                  alignItems="center"
                  py={0.35}
                >
                  <Typography fontSize="0.78rem" color="#475569">
                    {r.label}
                  </Typography>
                  <Typography fontSize="0.79rem" fontWeight={700} color="#0f172a">
                    {r.val}
                  </Typography>
                </Box>
              ))}

              <Typography fontWeight={700} fontSize="0.78rem" color="#0f172a" mt={1} mb={0.75}>
                Evaluation Modules
              </Typography>

              <Box display="grid" gridTemplateColumns="repeat(3, minmax(0, 1fr))" gap={0.75} mb={0.75}>
                {EVAL_MODULES.slice(0, 3).map((m) => {
                  const active = selectedModule === m.id;
                  return (
                    <Box
                      key={m.id}
                      onClick={() => setSelectedModule(m.id)}
                      sx={{
                        cursor: 'pointer',
                        borderRadius: '9px',
                        p: '7px 6px',
                        border: `1px solid ${active ? '#93c5fd' : '#e2e8f0'}`,
                        bgcolor: active ? '#eff6ff' : '#f8fafc',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        gap: 0.45,
                        transition: 'all 0.15s ease',
                        '&:hover': { borderColor: '#93c5fd' },
                      }}
                    >
                      {m.icon}
                      <Typography fontSize="0.67rem" fontWeight={600} color="#1e293b" lineHeight={1.2}>
                        {m.label}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>

              <Box display="grid" gridTemplateColumns="repeat(2, minmax(0, 1fr))" gap={0.75}>
                {EVAL_MODULES.slice(3).map((m) => {
                  const active = selectedModule === m.id;
                  return (
                    <Box
                      key={m.id}
                      onClick={() => setSelectedModule(m.id)}
                      sx={{
                        cursor: 'pointer',
                        borderRadius: '9px',
                        p: '7px 8px',
                        border: `1px solid ${active ? '#93c5fd' : '#e2e8f0'}`,
                        bgcolor: active ? '#eff6ff' : '#f8fafc',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        gap: 0.45,
                        transition: 'all 0.15s ease',
                        '&:hover': { borderColor: '#93c5fd' },
                      }}
                    >
                      {m.icon}
                      <Typography fontSize="0.68rem" fontWeight={600} color="#1e293b" lineHeight={1.2}>
                        {m.label}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
            </Box>

            <Button
              fullWidth
              variant="contained"
              size="small"
              disabled={running}
              startIcon={<PlayArrowIcon sx={{ fontSize: 17 }} />}
              onClick={() => void handleRun()}
              sx={{
                height: 36,
                borderRadius: '9px',
                bgcolor: '#1d63f0',
                fontWeight: 600,
                fontSize: '0.8rem',
                textTransform: 'none',
                '&:hover': { bgcolor: '#1557d0' },
              }}
            >
              {running ? 'Evaluating...' : 'Run Full Evaluation'}
            </Button>
          </CardContent>
        </Card>

        {/* Right: Evaluation Overview */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: { xs: 240, md: 0 },
            overflow: 'hidden',
          }}
        >
          <CardContent
            sx={{
              p: '12px 18px !important',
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
              mb={1}
              flexShrink={0}
            >
              <Box display="flex" alignItems="center" gap={0.85}>
                <EqualizerIcon sx={{ fontSize: 19, color: '#1d63f0' }} />
                <Typography fontWeight={700} fontSize="0.94rem" color="#0f172a">
                  Evaluation Overview
                </Typography>
              </Box>

              <Box display="flex" alignItems="center" gap={1}>
                {report && (
                  <Chip
                    size="small"
                    clickable
                    label={overviewMode === 'results' ? 'Setup View' : 'Results View'}
                    onClick={() => setOverviewMode((m) => (m === 'results' ? 'ready' : 'results'))}
                    sx={{ height: 22, fontSize: '0.7rem', fontWeight: 600 }}
                  />
                )}
                <Button
                  size="small"
                  startIcon={<InfoOutlinedIcon sx={{ fontSize: 15, color: '#64748b' }} />}
                  onClick={() => setAboutOpen(true)}
                  sx={{
                    color: '#475569',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    textTransform: 'none',
                    minHeight: 24,
                    py: 0,
                  }}
                >
                  About this evaluation
                </Button>
              </Box>
            </Box>

            {/* Language Tabs */}
            <Box display="flex" alignItems="center" gap={0.85} flexWrap="wrap" mb={1.25} flexShrink={0}>
              {LANGUAGES.map((l) => {
                const active = selectedLang === l.code;
                return (
                  <Button
                    key={l.code}
                    size="small"
                    onClick={() => setSelectedLang(l.code)}
                    sx={{
                      height: 28,
                      px: 2,
                      borderRadius: '8px',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      textTransform: 'none',
                      bgcolor: active ? '#1d63f0' : '#f1f5f9',
                      color: active ? '#ffffff' : '#334155',
                      '&:hover': { bgcolor: active ? '#1557d0' : '#e2e8f0' },
                    }}
                  >
                    {l.label}
                  </Button>
                );
              })}
            </Box>

            {/* Body: Hero Ready state OR Results Scorecard */}
            {!report || overviewMode === 'ready' ? (
              <Box
                sx={{
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: { xs: 2, sm: 3.5 },
                  px: { xs: 1, md: 2 },
                }}
              >
                <EvaluationVectorHero />

                <Box maxWidth={360}>
                  <Typography fontWeight={800} fontSize={{ xs: '1.15rem', md: '1.35rem' }} color="#0f172a" mb={0.6}>
                    Ready to Evaluate?
                  </Typography>
                  <Typography fontSize="0.82rem" color="#475569" lineHeight={1.45} mb={1.6}>
                    Run a comprehensive evaluation on 300 conversations across multiple languages and checks
                    {selectedLangStats ? ` (${selectedLangLabel}: ${selectedLangStats.total} conversations)` : ''}.
                  </Typography>
                  <Button
                    variant="contained"
                    size="small"
                    disabled={running}
                    startIcon={<PlayArrowIcon sx={{ fontSize: 18 }} />}
                    onClick={() => void handleRun()}
                    sx={{
                      height: 38,
                      px: 2.25,
                      borderRadius: '9px',
                      bgcolor: '#1d63f0',
                      fontWeight: 600,
                      fontSize: '0.84rem',
                      textTransform: 'none',
                      boxShadow: '0 2px 8px rgba(29, 99, 240, 0.24)',
                      '&:hover': { bgcolor: '#1557d0' },
                    }}
                  >
                    {running ? 'Running Evaluation...' : 'Run Full Evaluation'}
                  </Button>
                </Box>
              </Box>
            ) : (
              <Box
                sx={{
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 1,
                  overflow: 'hidden',
                }}
              >
                {/* Top 6 Metrics Pill Grid */}
                <Box
                  display="grid"
                  gridTemplateColumns={{ xs: 'repeat(3, 1fr)', lg: 'repeat(6, minmax(0, 1fr))' }}
                  gap={0.85}
                >
                  {[
                    { k: 'Outcome Acc.', v: `${report.metrics.outcomeAccuracy}%`, c: '#10b981' },
                    { k: 'Lang Acc.', v: `${report.metrics.languageAccuracy}%`, c: '#1d63f0' },
                    { k: 'PII Masking', v: `${report.metrics.piiMaskingRate}%`, c: '#10b981' },
                    { k: 'STOP Opt-Out', v: `${report.metrics.optOutComplianceRate}%`, c: '#0d9488' },
                    { k: 'TMS Writeback', v: `${report.metrics.tmsWritebackAccuracy}%`, c: '#1d63f0' },
                    { k: 'Cost / Rescue', v: `₹${report.costAnalysis.costPerRescuedShipmentInr}`, c: '#7c3aed' },
                  ].map((item) => (
                    <Box
                      key={item.k}
                      sx={{
                        p: '7px 9px',
                        borderRadius: '9px',
                        bgcolor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <Typography fontSize="0.68rem" color="#64748b" fontWeight={600} noWrap>
                        {item.k}
                      </Typography>
                      <Typography fontWeight={800} fontSize="0.98rem" color={item.c}>
                        {item.v}
                      </Typography>
                    </Box>
                  ))}
                </Box>

                {/* Bottom Split inside Overview: Language Summary + Action Breakdown */}
                <Box
                  display="grid"
                  gridTemplateColumns={{ xs: '1fr', sm: '1fr 1.25fr' }}
                  gap={1.25}
                  flex={1}
                  minHeight={0}
                >
                  <Box
                    sx={{
                      p: 1.25,
                      borderRadius: '10px',
                      bgcolor: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Box>
                      <Typography fontWeight={700} fontSize="0.8rem" color="#0f172a" mb={0.5}>
                        {selectedLangLabel} Subset &amp; ROI
                      </Typography>
                      {selectedLangStats ? (
                        <Typography fontSize="0.75rem" color="#334155" mb={0.4}>
                          Passed: <strong>{selectedLangStats.passed}/{selectedLangStats.total}</strong> ({selectedLangStats.accuracy}%) • PII Safe: <strong>{selectedLangStats.piiPassed}/{selectedLangStats.total}</strong>
                        </Typography>
                      ) : null}
                      <Typography fontSize="0.74rem" color="#475569">
                        Rescued: <strong>{report.costAnalysis.rescuedShipments}/{report.totalConversations}</strong> • RTO Saved: <strong>₹{report.costAnalysis.estimatedRtoSavingsInr.toLocaleString()}</strong>
                      </Typography>
                    </Box>
                    <Box display="flex" justifyContent="space-between" alignItems="center">
                      <Chip
                        size="small"
                        label={`${report.costAnalysis.netRoiMultiple}x ROI`}
                        color="success"
                        variant="outlined"
                        sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700 }}
                      />
                      <Button
                        size="small"
                        onClick={() => setDetailsModalReport(report)}
                        sx={{ fontSize: '0.72rem', fontWeight: 600, textTransform: 'none', py: 0 }}
                      >
                        Full Report →
                      </Button>
                    </Box>
                  </Box>

                  <Box
                    sx={{
                      p: 1.25,
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      overflow: 'hidden',
                    }}
                  >
                    <Typography fontWeight={700} fontSize="0.78rem" color="#0f172a" mb={0.4}>
                      Gold Action Breakdown
                    </Typography>
                    <Box display="grid" gridTemplateColumns="repeat(2, minmax(0, 1fr))" gap={0.4}>
                      {Object.entries(report.breakdown).slice(0, 6).map(([action, stat]) => (
                        <Box
                          key={action}
                          display="flex"
                          justifyContent="space-between"
                          alignItems="center"
                          px={0.75}
                          py={0.25}
                          borderRadius={1.5}
                          bgcolor="#f8fafc"
                        >
                          <Typography fontSize="0.7rem" color="#334155" fontWeight={600} noWrap>
                            {action}
                          </Typography>
                          <Typography fontSize="0.7rem" fontWeight={700} color="#1d63f0">
                            {stat.accuracy}%
                          </Typography>
                        </Box>
                      ))}
                    </Box>
                  </Box>
                </Box>
              </Box>
            )}
          </CardContent>
        </Card>
      </Box>

      {/* Row 3: Previous Evaluation Runs + Evaluation Progress */}
      <Box
        className="page-shrink-0"
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1.15fr 1fr' },
          gap: 1.25,
        }}
      >
        {/* Bottom Left: Previous Evaluation Runs */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          }}
        >
          <CardContent sx={{ p: '11px 16px !important' }}>
            <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.75}>
              <Box display="flex" alignItems="center" gap={0.85}>
                <HistoryIcon sx={{ fontSize: 18, color: '#1d63f0' }} />
                <Typography fontWeight={700} fontSize="0.92rem" color="#0f172a">
                  Previous Evaluation Runs
                </Typography>
              </Box>
              <Button
                size="small"
                endIcon={<ArrowForwardIcon sx={{ fontSize: 14 }} />}
                onClick={() => setHistoryModalOpen(true)}
                sx={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'none', py: 0, color: '#1d63f0' }}
              >
                View All
              </Button>
            </Box>

            <Table size="small" sx={{ '& th, & td': { py: 0.45, fontSize: '0.75rem', borderBottomColor: '#f1f5f9', whiteSpace: 'nowrap' } }}>
              <TableHead>
                <TableRow sx={{ '& th': { color: '#64748b', fontWeight: 600 } }}>
                  <TableCell>Date &amp; Time</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Accuracy</TableCell>
                  <TableCell>PII Success</TableCell>
                  <TableCell>Cost / Rescue</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {latestRuns.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ py: 1.5, color: 'text.secondary' }}>
                      No completed evaluation runs saved yet — click Run Full Evaluation above.
                    </TableCell>
                  </TableRow>
                ) : (
                  latestRuns.slice(0, 1).map((run, idx) => (
                    <TableRow key={`${run.timestamp}-${idx}`}>
                      <TableCell sx={{ fontWeight: 600, color: '#0f172a' }}>
                        {formatRunDate(run.timestamp)}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          icon={<CheckCircleIcon sx={{ fontSize: '13px !important', color: '#059669 !important' }} />}
                          label="Completed"
                          sx={{
                            height: 22,
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            bgcolor: '#ecfdf5',
                            color: '#047857',
                            border: '1px solid #a7f3d0',
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>
                        {run.metrics.outcomeAccuracy}%
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>
                        {run.metrics.piiMaskingRate}%
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>
                        ₹{run.costAnalysis.costPerRescuedShipmentInr}
                      </TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<VisibilityOutlinedIcon sx={{ fontSize: '14px !important' }} />}
                          onClick={() => setDetailsModalReport(run)}
                          sx={{
                            height: 25,
                            px: 1,
                            borderRadius: '7px',
                            borderColor: '#cbd5e1',
                            color: '#0f172a',
                            fontSize: '0.71rem',
                            fontWeight: 600,
                            textTransform: 'none',
                          }}
                        >
                          View Details
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Bottom Right: Evaluation in Progress / Language Progress */}
        <Card
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          }}
        >
          <CardContent sx={{ p: '11px 16px !important' }}>
            <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
              <Box display="flex" alignItems="center" gap={0.85}>
                <AutorenewIcon
                  sx={{
                    fontSize: 18,
                    color: '#1d63f0',
                    animation: running ? 'spinSlow 1.4s linear infinite' : 'none',
                    '@keyframes spinSlow': {
                      from: { transform: 'rotate(0deg)' },
                      to: { transform: 'rotate(360deg)' },
                    },
                  }}
                />
                <Typography fontWeight={700} fontSize="0.92rem" color="#0f172a">
                  {running ? 'Evaluation in Progress' : report ? 'Evaluation Summary' : 'Evaluation Progress'}
                </Typography>
              </Box>
              <Chip
                size="small"
                label={running ? '● Running' : report ? '● Completed' : '● Ready'}
                sx={{
                  height: 22,
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  bgcolor: running ? '#eff6ff' : report ? '#ecfdf5' : '#f1f5f9',
                  color: running ? '#1d4ed8' : report ? '#047857' : '#475569',
                  border: `1px solid ${running ? '#bfdbfe' : report ? '#a7f3d0' : '#cbd5e1'}`,
                }}
              />
            </Box>

            <Box display="grid" gridTemplateColumns={{ xs: '1fr', sm: '1fr 1.25fr' }} gap={2} alignItems="center">
              <Box>
                <Box display="flex" justifyContent="space-between" alignItems="baseline" mb={0.6}>
                  <Typography fontWeight={800} fontSize="1.15rem" color="#0f172a">
                    {progressDone} / {progressTotal}
                  </Typography>
                  <Typography fontSize="0.73rem" fontWeight={700} color="#475569">
                    {progressPct}% Completed
                  </Typography>
                </Box>
                <LinearProgress
                  variant="determinate"
                  value={progressPct}
                  sx={{
                    height: 8,
                    borderRadius: 999,
                    bgcolor: '#e2e8f0',
                    mb: 0.75,
                    '& .MuiLinearProgress-bar': {
                      bgcolor: '#1d63f0',
                      borderRadius: 999,
                    },
                  }}
                />
                <Typography fontSize="0.71rem" color="#64748b" noWrap>
                  {running
                    ? `Currently evaluating ${
                        LANGUAGES.find((l) => l.code === progress?.currentLanguage)?.label ?? 'dataset'
                      } conversations...`
                    : report
                      ? `Completed all ${report.totalConversations} gold-standard evaluations.`
                      : 'Click "Run Full Evaluation" to evaluate 300 conversations.'}
                </Typography>
              </Box>

              <Box>
                <Typography fontWeight={700} fontSize="0.74rem" color="#334155" mb={0.45}>
                  Language Progress
                </Typography>
                <Box display="flex" flexDirection="column" gap={0.45}>
                  {LANGUAGES.map((l) => {
                    const liveItem = progress?.byLanguage?.[l.code];
                    const reportItem = report?.languageBreakdown?.[l.code];
                    const pct = running
                      ? liveItem && liveItem.total > 0
                        ? Math.round((liveItem.done / liveItem.total) * 100)
                        : 0
                      : report
                        ? reportItem
                          ? Math.round(reportItem.accuracy)
                          : 100
                        : 0;

                    const rightText = running
                      ? pct === 0
                        ? 'Pending'
                        : `${pct}%`
                      : report
                        ? `${reportItem?.accuracy ?? 100}%`
                        : 'Pending';

                    return (
                      <Box key={l.code} display="flex" alignItems="center" gap={0.85}>
                        <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: l.dot, flexShrink: 0 }} />
                        <Typography fontSize="0.71rem" color="#334155" fontWeight={500} sx={{ width: 52, flexShrink: 0 }}>
                          {l.label}
                        </Typography>
                        <Box sx={{ flex: 1, height: 6, borderRadius: 999, bgcolor: '#e2e8f0', overflow: 'hidden' }}>
                          <Box
                            sx={{
                              width: `${pct}%`,
                              height: '100%',
                              borderRadius: 999,
                              bgcolor: pct === 100 ? '#10b981' : l.bar,
                              transition: 'width 0.25s ease',
                            }}
                          />
                        </Box>
                        <Typography
                          fontSize="0.69rem"
                          fontWeight={600}
                          color="#475569"
                          sx={{ width: 42, textAlign: 'right', flexShrink: 0 }}
                        >
                          {rightText}
                        </Typography>
                      </Box>
                    );
                  })}
                </Box>
              </Box>
            </Box>
          </CardContent>
        </Card>
      </Box>

      {/* Run Details Modal */}
      <Dialog
        open={Boolean(detailsModalReport)}
        onClose={() => setDetailsModalReport(null)}
        maxWidth="md"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 3 } } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography fontWeight={700}>
            Evaluation Run Details — {detailsModalReport ? formatRunDate(detailsModalReport.timestamp) : ''}
          </Typography>
          <IconButton size="small" onClick={() => setDetailsModalReport(null)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {detailsModalReport && (
            <Box display="flex" flexDirection="column" gap={2}>
              <Box display="grid" gridTemplateColumns={{ xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' }} gap={1}>
                {[
                  { label: 'Outcome Accuracy', val: `${detailsModalReport.metrics.outcomeAccuracy}%` },
                  { label: 'Language Accuracy', val: `${detailsModalReport.metrics.languageAccuracy}%` },
                  { label: 'PII Masking Rate', val: `${detailsModalReport.metrics.piiMaskingRate}%` },
                  { label: 'Opt-Out Compliance', val: `${detailsModalReport.metrics.optOutComplianceRate}%` },
                  { label: 'TMS Writeback', val: `${detailsModalReport.metrics.tmsWritebackAccuracy}%` },
                  { label: 'Duplicate Prevention', val: `${detailsModalReport.metrics.duplicatePreventionRate}%` },
                  { label: 'Response Validity', val: `${detailsModalReport.metrics.agentResponseValidityRate}%` },
                  { label: 'Cost / Rescue', val: `₹${detailsModalReport.costAnalysis.costPerRescuedShipmentInr}` },
                ].map((m) => (
                  <Box key={m.label} p={1.1} borderRadius={2} bgcolor="#f8fafc" border="1px solid #e2e8f0">
                    <Typography variant="caption" color="text.secondary">{m.label}</Typography>
                    <Typography fontWeight={800}>{m.val}</Typography>
                  </Box>
                ))}
              </Box>

              <Divider />
              <Typography variant="subtitle2" fontWeight={700}>
                Cost &amp; ROI Assumptions
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Mode: <strong>{detailsModalReport.costAnalysis.assumptions.llmMode}</strong> • Rescued:{' '}
                <strong>{detailsModalReport.costAnalysis.rescuedShipments}</strong> • Tokens:{' '}
                <strong>{detailsModalReport.costAnalysis.totalLlmTokens.toLocaleString()}</strong> • RTO Savings:{' '}
                <strong>₹{detailsModalReport.costAnalysis.estimatedRtoSavingsInr.toLocaleString()}</strong> ({detailsModalReport.costAnalysis.netRoiMultiple}x ROI)
              </Typography>

              <Typography variant="subtitle2" fontWeight={700}>
                Gold Action Breakdown
              </Typography>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Action</TableCell>
                    <TableCell align="right">Passed</TableCell>
                    <TableCell align="right">Total</TableCell>
                    <TableCell align="right">Accuracy</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {Object.entries(detailsModalReport.breakdown).map(([k, v]) => (
                    <TableRow key={k}>
                      <TableCell sx={{ fontWeight: 600 }}>{k}</TableCell>
                      <TableCell align="right">{v.passed}</TableCell>
                      <TableCell align="right">{v.total}</TableCell>
                      <TableCell align="right">{v.accuracy}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailsModalReport(null)} sx={{ textTransform: 'none' }}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* History Modal */}
      <Dialog
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        maxWidth="md"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 3 } } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography fontWeight={700}>Evaluation Run History ({history.length})</Typography>
          <IconButton size="small" onClick={() => setHistoryModalOpen(false)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {history.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No historical runs saved yet.
            </Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Date &amp; Time</TableCell>
                  <TableCell>Convs</TableCell>
                  <TableCell>Outcome Acc.</TableCell>
                  <TableCell>PII Masking</TableCell>
                  <TableCell>Cost / Rescue</TableCell>
                  <TableCell align="right">Details</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {history.map((run, i) => (
                  <TableRow key={`${run.timestamp}-${i}`}>
                    <TableCell>{formatRunDate(run.timestamp)}</TableCell>
                    <TableCell>{run.totalConversations}</TableCell>
                    <TableCell>{run.metrics.outcomeAccuracy}%</TableCell>
                    <TableCell>{run.metrics.piiMaskingRate}%</TableCell>
                    <TableCell>₹{run.costAnalysis.costPerRescuedShipmentInr}</TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        onClick={() => {
                          setHistoryModalOpen(false);
                          setDetailsModalReport(run);
                        }}
                      >
                        Inspect
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setHistoryModalOpen(false)} sx={{ textTransform: 'none' }}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* About Dialog */}
      <Dialog open={aboutOpen} onClose={() => setAboutOpen(false)} maxWidth="sm" fullWidth slotProps={{ paper: { sx: { borderRadius: 3 } } }}>
        <DialogTitle sx={{ fontWeight: 700 }}>About AI Evaluation Harness</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" paragraph>
            Evaluates all 300 gold-standard conversations in <code>dataset/sample_conversations.jsonl</code> across English, Hindi, Hinglish, and Tamil.
          </Typography>
          <Typography variant="body2" paragraph>
            Checks exact gold outcomes (reattempt date/slot in IST, 3-turn pincode rejection/update, COD-to-prepaid link, RTO confirmation, STOP single-confirmation opt-out), verifies PII masking before LLM prompts, simulates lost HTTP 502 write responses for idempotent TMS reconciliation, and computes cost per rescued shipment in INR.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAboutOpen(false)} sx={{ textTransform: 'none' }}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
