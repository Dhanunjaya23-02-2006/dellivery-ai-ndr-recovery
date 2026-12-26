import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  InputBase,
  ListItemText,
  Menu,
  MenuItem,
  Popover,
  Snackbar,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ForumIcon from '@mui/icons-material/Forum';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import SendIcon from '@mui/icons-material/Send';
import VerifiedIcon from '@mui/icons-material/Verified';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import PersonIcon from '@mui/icons-material/Person';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import BoltIcon from '@mui/icons-material/Bolt';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import SyncIcon from '@mui/icons-material/Sync';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import CloseIcon from '@mui/icons-material/Close';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import BlockIcon from '@mui/icons-material/Block';
import { api } from '../api/endpoints';
import { StatusChip } from '../components/StatusChip';
import type { ChatMessageItem } from '../components/WhatsAppChatWidget';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';

interface ConversationDetail {
  id: string;
  status: string;
  detectedLanguage: string | null;
  humanTakeoverActive: boolean;
  startedAt: string;
  resolvedAt: string | null;
  brand: { name: string };
  shipment: {
    awb: string;
    status: string;
    paymentMode: string;
    paymentLink: string | null;
    codAmount: number;
    addressCity: string;
    addressPincode: string;
    customerNameMasked: string;
    optedOut: boolean;
    writebacks: Array<{
      id: string;
      operationId: string;
      actionType: string;
      status: string;
      reconciledAt: string | null;
    }>;
  };
  ndr: {
    ndrId: string;
    reasonCode: string;
    courierRemark: string;
    attemptNo: number;
    resolutionStatus: string;
  };
  messages: ChatMessageItem[];
  recoveryOutcome: {
    outcome: string;
    estimatedSavingsInr: number;
    confirmedAt?: string;
  } | null;
  executions: Array<{
    id: string;
    provider: string;
    model: string;
    promptMasked: string;
    intent: string | null;
    costInr: number;
    piiMaskingApplied: boolean;
  }>;
}

const BRAND_SQUARE_THEME: Record<
  string,
  { bg: string; color: string; border: string; shortLabel: string; fontSize: string }
> = {
  Plum: { bg: '#faf5ff', color: '#7e22ce', border: '#e9d5ff', shortLabel: 'plum', fontSize: '0.78rem' },
  boAt: { bg: '#0f172a', color: '#ffffff', border: '#0f172a', shortLabel: 'boAt', fontSize: '0.72rem' },
  'Sugar Cosmetics': { bg: '#fdf4ff', color: '#86198f', border: '#f5d0fe', shortLabel: 'SUGAR', fontSize: '0.62rem' },
  Mamaearth: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', shortLabel: 'mama', fontSize: '0.64rem' },
  Bewakoof: { bg: '#fefce8', color: '#a16207', border: '#fef08a', shortLabel: 'Bwkf', fontSize: '0.68rem' },
  'Lenskart Lite': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', shortLabel: 'LK', fontSize: '0.76rem' },
  Wakefit: { bg: '#eef2ff', color: '#3730a3', border: '#c7d2fe', shortLabel: 'Wake', fontSize: '0.68rem' },
  Snitch: { bg: '#0f172a', color: '#f8fafc', border: '#334155', shortLabel: 'SNTCH', fontSize: '0.58rem' },
  'Bombay Shaving Co': { bg: '#f0fdfa', color: '#0f766e', border: '#99f6e4', shortLabel: 'BSC', fontSize: '0.74rem' },
  'The Souled Store': { bg: '#fff1f2', color: '#be123c', border: '#fecdd3', shortLabel: 'TSS', fontSize: '0.74rem' },
};

const QUICK_TEST_REPLIES = [
  { label: 'Reschedule (Hinglish)', text: 'Main ghar pe nahi tha, parso subah theek hai' },
  { label: 'Invalid Pin (3-turn)', text: 'Address galat hai. Flat 302, Shanti Apartments, Sector 21, SBI ATM ke paas, pincode 41102' },
  { label: 'Fix Pin', text: 'Sorry, 411021 hai' },
  { label: 'Prepaid UPI (HI)', text: 'नकद नहीं था। क्या मैं ऑनलाइन भुगतान कर सकता हूँ?' },
  { label: 'Confirm (EN)', text: 'Yes, correct' },
  { label: 'Confirm (Hinglish)', text: 'Haan sahi hai' },
  { label: 'STOP Opt-out', text: 'STOP' },
];

const OUTCOME_OPTIONS = [
  { value: 'REATTEMPT_SCHEDULED', label: 'Reattempt Scheduled' },
  { value: 'ADDRESS_UPDATED', label: 'Address Updated' },
  { value: 'PREPAID_CONVERSION', label: 'Prepaid Conversion' },
  { value: 'RTO_CONFIRMED', label: 'RTO Confirmed' },
  { value: 'REDIRECT_REQUESTED', label: 'Redirect Requested' },
  { value: 'HUMAN_HANDOFF', label: 'Human Handoff' },
  { value: 'POLITELY_CLOSED', label: 'Politely Closed' },
];

function BrandSquareLogo({ name, size = 42 }: { name: string; size?: number }) {
  const theme = BRAND_SQUARE_THEME[name] ?? {
    bg: '#f8fafc',
    color: '#1e293b',
    border: '#e2e8f0',
    shortLabel: name.slice(0, 4).toUpperCase(),
    fontSize: '0.72rem',
  };

  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: '10px',
        bgcolor: theme.bg,
        color: theme.color,
        border: `1px solid ${theme.border}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 800,
        fontSize: theme.fontSize,
        letterSpacing: '-0.02em',
        flexShrink: 0,
        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
        userSelect: 'none',
      }}
    >
      {theme.shortLabel}
    </Box>
  );
}

function formatDateChip(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTimeOnly(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ConversationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<ConversationDetail | null>(() =>
    id ? api.peekConversationDetail<ConversationDetail>(id) ?? null : null
  );
  const [composerText, setComposerText] = useState('');
  const [senderMode, setSenderMode] = useState<'CUSTOMER' | 'HUMAN_AGENT'>('CUSTOMER');
  const [sending, setSending] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [presetAnchor, setPresetAnchor] = useState<HTMLElement | null>(null);
  const [aiMenuAnchor, setAiMenuAnchor] = useState<HTMLElement | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState(0);
  const [resolveOutcome, setResolveOutcome] = useState('REATTEMPT_SCHEDULED');
  const [resolveNotes, setResolveNotes] = useState('');
  const [snack, setSnack] = useState<{ severity: 'info' | 'success' | 'warning'; message: string } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async (force = false) => {
    if (!id) return;
    const data = (await api.getConversationDetail(id, force)) as ConversationDetail;
    setDetail(data);
  }, [id]);

  useEffect(() => {
    if (id) {
      const cached = api.peekConversationDetail<ConversationDetail>(id);
      if (cached) setDetail(cached);
    }
    void load(false);
  }, [id, load]);

  useEffect(() => {
    if (detail?.humanTakeoverActive) {
      setSenderMode('HUMAN_AGENT');
    } else {
      setSenderMode('CUSTOMER');
    }
  }, [detail?.humanTakeoverActive]);

  useRealtimeSocket(id, () => {
    void load(true);
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [detail?.messages.length, sending]);

  const groupedMessages = useMemo(() => {
    if (!detail) return [];
    const items: Array<{ type: 'date'; label: string } | { type: 'msg'; msg: ChatMessageItem }> = [];
    let lastDate = '';
    for (const m of detail.messages) {
      const dateStr = formatDateChip(m.createdAt);
      if (dateStr !== lastDate) {
        items.push({ type: 'date', label: dateStr });
        lastDate = dateStr;
      }
      items.push({ type: 'msg', msg: m });
    }
    if (items.length === 0) {
      items.push({ type: 'date', label: formatDateChip(detail.startedAt) });
    }
    return items;
  }, [detail]);

  if (!detail) {
    return (
      <Box className="page-viewport-shell" justifyContent="center" alignItems="center">
        <Typography color="text.secondary" fontWeight={600}>
          Loading conversation...
        </Typography>
      </Box>
    );
  }

  const submitMessage = async (textOverride?: string, modeOverride?: 'CUSTOMER' | 'HUMAN_AGENT') => {
    const val = (textOverride ?? composerText).trim();
    const targetMode = modeOverride ?? senderMode;
    if (!val || sending) return;
    if (!textOverride) setComposerText('');
    setSending(true);
    try {
      await api.sendMessage(detail.id, val, targetMode);
      await load();
    } catch (err) {
      setSnack({
        severity: 'warning',
        message: err instanceof Error ? err.message : 'Unable to send message',
      });
    } finally {
      setSending(false);
    }
  };

  const handleTakeoverToggle = async () => {
    if (detail.humanTakeoverActive) {
      setModalTab(0);
      setModalOpen(true);
      return;
    }
    setActionBusy(true);
    try {
      await api.takeoverConversation(detail.id, 'Gurugram Ops Lead', 'Manual console takeover');
      setSnack({ severity: 'info', message: 'Human takeover activated — AI responses paused.' });
      await load();
    } finally {
      setActionBusy(false);
    }
  };

  const handleReconcileTms = async () => {
    setActionBusy(true);
    try {
      await api.reconcileShipment(detail.shipment.awb);
      setSnack({ severity: 'success', message: `TMS state reconciled for ${detail.shipment.awb}.` });
      await load();
    } catch (err) {
      setSnack({
        severity: 'warning',
        message: err instanceof Error ? err.message : 'TMS reconciliation unavailable',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleContactCustomer = async () => {
    if (detail.humanTakeoverActive) {
      setSenderMode('HUMAN_AGENT');
      inputRef.current?.focus();
      setSnack({ severity: 'info', message: 'Composer ready — type an Ops Agent reply to customer.' });
      return;
    }
    setActionBusy(true);
    try {
      const res = await api.sendReminder(detail.id);
      if (res.sent) {
        setSnack({ severity: 'success', message: 'Polite single WhatsApp reminder dispatched to customer.' });
      } else if (res.handedOffToOps) {
        setSnack({ severity: 'warning', message: 'Max 1 reminder reached — escalated to Human Takeover.' });
      } else {
        setSnack({ severity: 'info', message: res.reason ?? 'Reminder check completed.' });
      }
      await load();
    } catch (err) {
      setSnack({
        severity: 'warning',
        message: err instanceof Error ? err.message : 'Unable to send customer reminder',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleResolveTakeover = async () => {
    setActionBusy(true);
    try {
      await api.resolveTakeover(
        detail.id,
        resolveNotes.trim() || `Resolution updated to ${resolveOutcome}`,
        resolveOutcome
      );
      setModalOpen(false);
      setResolveNotes('');
      setSnack({ severity: 'success', message: `Resolution status updated to ${resolveOutcome.replace(/_/g, ' ')}.` });
      await load();
    } catch (err) {
      setSnack({
        severity: 'warning',
        message: err instanceof Error ? err.message : 'Failed to update resolution status',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const headerStatusValue =
    detail.recoveryOutcome?.outcome ??
    (detail.shipment.status === 'NDR' ? 'NDR' : detail.status);

  const resolutionDisplay = detail.recoveryOutcome
    ? detail.recoveryOutcome.outcome.replace(/_/g, ' ')
    : detail.ndr.resolutionStatus === 'OPEN'
      ? 'Pending'
      : detail.ndr.resolutionStatus.replace(/_/g, ' ');

  const resolutionTone = detail.recoveryOutcome
    ? ['RTO_CONFIRMED', 'HUMAN_HANDOFF', 'CUSTOMER_OPTED_OUT'].includes(detail.recoveryOutcome.outcome)
      ? { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' }
      : { bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' }
    : detail.ndr.resolutionStatus === 'ESCALATED'
      ? { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' }
      : { bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' };

  const infoAlertText = detail.shipment.optedOut
    ? 'Customer opted out via STOP. Automated WhatsApp outreach is blocked.'
    : detail.humanTakeoverActive
      ? 'Human takeover is active. AI replies are paused for ops agent handling.'
      : detail.recoveryOutcome
        ? `Resolved (${detail.recoveryOutcome.outcome.replace(/_/g, ' ')}). TMS state and timeline recorded.`
        : 'Customer is waiting for a response. Please take action soon.';

  return (
    <Box className="page-viewport-shell" sx={{ gap: 1.5 }}>
      {/* Top Page Header */}
      <Box
        display="flex"
        justifyContent="space-between"
        alignItems="center"
        flexWrap="wrap"
        gap={1.5}
        className="page-shrink-0"
      >
        <Box display="flex" alignItems="center" gap={1.4}>
          <Box
            sx={{
              width: 44,
              height: 44,
              borderRadius: '11px',
              bgcolor: '#EFF6FF',
              border: '1px solid #DBEAFE',
              color: '#1D63F0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ForumIcon sx={{ fontSize: 22 }} />
          </Box>
          <Box>
            <Typography
              variant="h5"
              sx={{
                fontWeight: 800,
                fontSize: { xs: '1.18rem', md: '1.45rem' },
                color: '#0F172A',
                lineHeight: 1.15,
                letterSpacing: '-0.02em',
              }}
            >
              Conversation – NDR Recovery
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748B', fontSize: '0.8rem', display: 'block', mt: 0.2 }}>
              Chat with customer regarding NDR issues and take action instantly.
            </Typography>
          </Box>
        </Box>

        <Box display="flex" alignItems="center" gap={1.25}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<AccessTimeIcon sx={{ color: '#1D63F0', fontSize: 17 }} />}
            onClick={() => navigate(`/timeline/${detail.shipment.awb}`)}
            sx={{
              height: 36,
              px: 1.75,
              borderRadius: '9px',
              bgcolor: '#FFFFFF',
              borderColor: '#CBD5E1',
              color: '#0F172A',
              fontWeight: 600,
              fontSize: '0.82rem',
              textTransform: 'none',
              boxShadow: '0 1px 2px rgba(15,23,42,0.03)',
              '&:hover': { bgcolor: '#F8FAFC', borderColor: '#94A3B8' },
            }}
          >
            View Timeline
          </Button>
          <Button
            variant="contained"
            size="small"
            disabled={actionBusy}
            startIcon={
              detail.humanTakeoverActive ? (
                <SupportAgentIcon sx={{ fontSize: 17 }} />
              ) : (
                <SendIcon sx={{ fontSize: 15, transform: 'rotate(-20deg)', mt: '-2px' }} />
              )
            }
            onClick={() => void handleTakeoverToggle()}
            sx={{
              height: 36,
              px: 2,
              borderRadius: '9px',
              bgcolor: detail.humanTakeoverActive ? '#0F766E' : '#1D63F0',
              color: '#FFFFFF',
              fontWeight: 600,
              fontSize: '0.82rem',
              textTransform: 'none',
              boxShadow: '0 2px 8px rgba(29, 99, 240, 0.24)',
              '&:hover': { bgcolor: detail.humanTakeoverActive ? '#0D9488' : '#1557D0' },
            }}
          >
            {detail.humanTakeoverActive ? 'Resolve Takeover' : 'Take Over Chat'}
          </Button>
        </Box>
      </Box>

      {/* Main Split Workspace */}
      <Box
        className="page-split-row"
        sx={{
          gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 316px', lg: 'minmax(0, 1fr) 340px' },
          gap: '14px !important',
        }}
      >
        {/* Left: Chat Card */}
        <Card
          sx={{
            height: { xs: 520, md: '100%' },
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            borderRadius: '14px',
            border: '1px solid #E2E8F0',
            bgcolor: '#FFFFFF',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            overflow: 'hidden',
          }}
        >
          {/* Chat Card Sub-header */}
          <Box
            sx={{
              px: 2.25,
              py: 1.35,
              borderBottom: '1px solid #EEF2F6',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 1.5,
              flexShrink: 0,
              bgcolor: '#FFFFFF',
            }}
          >
            <Box display="flex" alignItems="center" gap={1.5} minWidth={0}>
              <BrandSquareLogo name={detail.brand.name} size={42} />
              <Box minWidth={0}>
                <Box display="flex" alignItems="center" gap={0.65}>
                  <Typography fontWeight={700} fontSize="0.98rem" color="#0F172A" noWrap>
                    {detail.brand.name}
                  </Typography>
                  <VerifiedIcon sx={{ fontSize: 16, color: '#10B981', flexShrink: 0 }} />
                  {detail.detectedLanguage && (
                    <Chip
                      size="small"
                      label={detail.detectedLanguage}
                      sx={{
                        height: 18,
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        bgcolor: '#EFF6FF',
                        color: '#1D4ED8',
                        border: '1px solid #DBEAFE',
                        ml: 0.4,
                      }}
                    />
                  )}
                </Box>
                <Typography
                  variant="caption"
                  sx={{ color: '#475569', fontSize: '0.78rem', display: 'block', mt: 0.1 }}
                  noWrap
                >
                  AWB: <strong>{detail.shipment.awb}</strong> &nbsp;|&nbsp; NDR ID:{' '}
                  <strong>{detail.ndr.ndrId}</strong>
                </Typography>
              </Box>
            </Box>

            <Box display="flex" alignItems="center" gap={0.85} flexShrink={0}>
              {detail.shipment.optedOut && (
                <Chip
                  size="small"
                  icon={<BlockIcon sx={{ fontSize: '13px !important' }} />}
                  label="OPTED OUT"
                  color="error"
                  sx={{ height: 24, fontSize: '0.7rem', fontWeight: 700 }}
                />
              )}
              <StatusChip value={headerStatusValue} />
            </Box>
          </Box>

          {/* Messages Scroll Area */}
          <Box
            sx={{
              flex: '1 1 0%',
              minHeight: 0,
              overflowY: 'auto',
              px: { xs: 1.75, md: 2.75 },
              py: 2,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.75,
              bgcolor: '#FFFFFF',
            }}
          >
            {groupedMessages.map((item, idx) => {
              if (item.type === 'date') {
                return (
                  <Box
                    key={`date-${item.label}-${idx}`}
                    sx={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      my: 0.25,
                    }}
                  >
                    <Divider sx={{ position: 'absolute', left: 0, right: 0, borderColor: '#EEF2F6' }} />
                    <Box
                      sx={{
                        position: 'relative',
                        zIndex: 1,
                        bgcolor: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        borderRadius: '999px',
                        px: 1.4,
                        py: 0.35,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.6,
                      }}
                    >
                      <CalendarTodayOutlinedIcon sx={{ fontSize: 12, color: '#64748B' }} />
                      <Typography sx={{ fontSize: '0.73rem', fontWeight: 600, color: '#475569' }}>
                        {item.label}
                      </Typography>
                    </Box>
                  </Box>
                );
              }

              const m = item.msg;

              if (m.senderType === 'SYSTEM') {
                return (
                  <Box
                    key={m.id}
                    sx={{
                      alignSelf: 'center',
                      bgcolor: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      color: '#475569',
                      fontSize: '0.74rem',
                      fontWeight: 500,
                      px: 1.75,
                      py: 0.5,
                      borderRadius: '999px',
                      textAlign: 'center',
                    }}
                  >
                    {m.rawText}
                  </Box>
                );
              }

              const isCustomer = m.senderType === 'CUSTOMER';
              const isHumanAgent = m.senderType === 'HUMAN_AGENT';

              if (isCustomer) {
                return (
                  <Box
                    key={m.id}
                    sx={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'flex-end',
                      gap: 1.2,
                      alignSelf: 'flex-end',
                      maxWidth: { xs: '90%', md: '76%' },
                    }}
                  >
                    <Box
                      sx={{
                        bgcolor: '#EEF4FF',
                        border: '1px solid #DBEAFE',
                        borderRadius: '14px',
                        borderTopRightRadius: '4px',
                        px: 1.85,
                        py: 1.15,
                        boxShadow: '0 1px 2px rgba(29, 99, 240, 0.04)',
                      }}
                    >
                      <Typography
                        sx={{
                          fontSize: '0.875rem',
                          lineHeight: 1.48,
                          color: '#0F172A',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {m.rawText}
                      </Typography>
                      <Box
                        sx={{
                          display: 'flex',
                          justifyContent: 'flex-end',
                          alignItems: 'center',
                          gap: 0.45,
                          mt: 0.45,
                        }}
                      >
                        <Typography sx={{ fontSize: '0.7rem', color: '#64748B', fontWeight: 500 }}>
                          {formatTimeOnly(m.createdAt)}
                        </Typography>
                        <DoneAllIcon sx={{ fontSize: 14, color: '#1D63F0' }} />
                      </Box>
                    </Box>

                    <Box
                      sx={{
                        width: 36,
                        height: 36,
                        borderRadius: '50%',
                        bgcolor: '#1D63F0',
                        color: '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        mt: 0.25,
                      }}
                    >
                      <PersonIcon sx={{ fontSize: 19 }} />
                    </Box>
                  </Box>
                );
              }

              return (
                <Box
                  key={m.id}
                  sx={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 1.2,
                    alignSelf: 'flex-start',
                    maxWidth: { xs: '90%', md: '78%' },
                  }}
                >
                  <Box
                    sx={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      bgcolor: isHumanAgent ? '#0F766E' : '#1D63F0',
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      mt: 0.25,
                    }}
                  >
                    {isHumanAgent ? (
                      <SupportAgentIcon sx={{ fontSize: 19 }} />
                    ) : (
                      <SmartToyIcon sx={{ fontSize: 19 }} />
                    )}
                  </Box>

                  <Box
                    sx={{
                      bgcolor: isHumanAgent ? '#F0FDFA' : '#F8FAFC',
                      border: `1px solid ${isHumanAgent ? '#CCFBF1' : '#E2E8F0'}`,
                      borderRadius: '14px',
                      borderTopLeftRadius: '4px',
                      px: 1.85,
                      py: 1.2,
                      boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
                    }}
                  >
                    {isHumanAgent && (
                      <Typography
                        sx={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          color: '#0F766E',
                          mb: 0.25,
                          textTransform: 'uppercase',
                          letterSpacing: '0.03em',
                        }}
                      >
                        Ops Agent
                      </Typography>
                    )}
                    <Typography
                      sx={{
                        fontSize: '0.875rem',
                        lineHeight: 1.48,
                        color: '#0F172A',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {m.rawText}
                    </Typography>
                    <Box
                      sx={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        alignItems: 'center',
                        gap: 0.75,
                        mt: 0.5,
                      }}
                    >
                      <Typography sx={{ fontSize: '0.7rem', color: '#64748B', fontWeight: 500 }}>
                        {formatTimeOnly(m.createdAt)}
                      </Typography>
                    </Box>
                  </Box>
                </Box>
              );
            })}

            {sending && (
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.2, alignSelf: 'flex-start' }}>
                <Box
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    bgcolor: '#1D63F0',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <SmartToyIcon sx={{ fontSize: 19 }} />
                </Box>
                <Box
                  sx={{
                    bgcolor: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: '14px',
                    borderTopLeftRadius: '4px',
                    px: 1.85,
                    py: 1.2,
                  }}
                >
                  <Box className="wa-typing-dots">
                    <span />
                    <span />
                    <span />
                  </Box>
                </Box>
              </Box>
            )}
            <div ref={bottomRef} />
          </Box>

          {/* Composer Bar */}
          <Box
            sx={{
              px: 2,
              py: 1.25,
              borderTop: '1px solid #EEF2F6',
              bgcolor: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              gap: 1.15,
              flexShrink: 0,
            }}
          >
            <Box
              sx={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                bgcolor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '10px',
                px: 1,
                height: 42,
                transition: 'border-color 0.15s ease',
                '&:focus-within': {
                  borderColor: '#1D63F0',
                  bgcolor: '#FFFFFF',
                },
              }}
            >
              <Tooltip title="Quick test prompts & reply mode">
                <IconButton
                  size="small"
                  onClick={(e) => setPresetAnchor(e.currentTarget)}
                  sx={{ color: '#64748B', mr: 0.5 }}
                >
                  <AttachFileIcon sx={{ fontSize: 19, transform: 'rotate(35deg)' }} />
                </IconButton>
              </Tooltip>

              {detail.humanTakeoverActive && (
                <Chip
                  size="small"
                  label={senderMode === 'HUMAN_AGENT' ? 'Ops Agent' : 'Customer'}
                  onClick={() => setSenderMode((m) => (m === 'HUMAN_AGENT' ? 'CUSTOMER' : 'HUMAN_AGENT'))}
                  sx={{
                    height: 22,
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    bgcolor: senderMode === 'HUMAN_AGENT' ? '#CCFBF1' : '#DBEAFE',
                    color: senderMode === 'HUMAN_AGENT' ? '#0F766E' : '#1D4ED8',
                    mr: 0.75,
                    cursor: 'pointer',
                  }}
                />
              )}

              <InputBase
                inputRef={inputRef}
                fullWidth
                disabled={sending}
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void submitMessage();
                  }
                }}
                placeholder={
                  detail.shipment.optedOut
                    ? 'Customer opted out (automated outreach blocked)'
                    : senderMode === 'HUMAN_AGENT'
                      ? 'Reply as Ops Agent...'
                      : 'Type a message...'
                }
                sx={{ fontSize: '0.88rem', color: '#0F172A' }}
              />
            </Box>

            <IconButton
              disabled={sending || !composerText.trim()}
              onClick={() => void submitMessage()}
              sx={{
                width: 42,
                height: 42,
                borderRadius: '10px',
                bgcolor: '#1D63F0',
                color: '#FFFFFF',
                flexShrink: 0,
                '&:hover': { bgcolor: '#1557D0' },
                '&.Mui-disabled': { bgcolor: '#93C5FD', color: '#FFFFFF' },
              }}
            >
              <SendIcon sx={{ fontSize: 18, transform: 'rotate(-20deg)', ml: '2px', mt: '-2px' }} />
            </IconButton>
          </Box>
        </Card>

        {/* Right Sidebar: Shipment Details + Quick Actions */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
            minHeight: 0,
            height: { xs: 'auto', md: '100%' },
            overflow: 'hidden',
          }}
        >
          {/* Card 1: Shipment Details */}
          <Card
            sx={{
              borderRadius: '14px',
              border: '1px solid #E2E8F0',
              bgcolor: '#FFFFFF',
              overflow: 'hidden',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              flexShrink: 0,
            }}
          >
            {/* Dark Navy Header */}
            <Box
              sx={{
                background: 'linear-gradient(90deg, #0B2149 0%, #0F2D63 100%)',
                color: '#FFFFFF',
                px: 2,
                py: 1.2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Box display="flex" alignItems="center" gap={1}>
                <Inventory2OutlinedIcon sx={{ fontSize: 18, color: '#93C5FD' }} />
                <Typography fontWeight={700} fontSize="0.94rem">
                  Shipment Details
                </Typography>
              </Box>
              <Tooltip title="View AI PII Masking & TMS Writeback Audit">
                <IconButton
                  size="small"
                  onClick={() => {
                    setModalTab(1);
                    setModalOpen(true);
                  }}
                  sx={{ color: '#CBD5E1', p: 0.4, '&:hover': { color: '#FFFFFF' } }}
                >
                  <ShieldOutlinedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            </Box>

            {/* Brand Info Strip */}
            <Box
              sx={{
                px: 2,
                py: 1.35,
                borderBottom: '1px solid #EEF2F6',
                display: 'flex',
                alignItems: 'center',
                gap: 1.4,
              }}
            >
              <BrandSquareLogo name={detail.brand.name} size={46} />
              <Box minWidth={0}>
                <Box display="flex" alignItems="center" gap={0.55}>
                  <Typography fontWeight={700} fontSize="0.94rem" color="#0F172A" noWrap>
                    {detail.brand.name}
                  </Typography>
                  <VerifiedIcon sx={{ fontSize: 15, color: '#10B981', flexShrink: 0 }} />
                </Box>
                <Typography fontSize="0.79rem" fontWeight={600} color="#334155" noWrap>
                  AWB: {detail.shipment.awb}
                </Typography>
                <Typography fontSize="0.77rem" color="#64748B" noWrap>
                  {detail.shipment.paymentMode === 'PREPAID'
                    ? 'Prepaid'
                    : `₹${detail.shipment.codAmount}`}{' '}
                  • {detail.shipment.addressCity} – {detail.shipment.addressPincode}
                </Typography>
              </Box>
            </Box>

            {/* Key-Value Rows */}
            <Box sx={{ px: 2, py: 0.75 }}>
              {[
                {
                  label: 'Status',
                  node: <StatusChip value={detail.shipment.status} />,
                },
                {
                  label: 'NDR Reason',
                  node: (
                    <Typography fontFamily="monospace" fontWeight={700} fontSize="0.79rem" color="#0F172A">
                      {detail.ndr.reasonCode}
                    </Typography>
                  ),
                },
                {
                  label: 'Attempt',
                  node: (
                    <Typography fontWeight={700} fontSize="0.84rem" color="#0F172A">
                      #{detail.ndr.attemptNo ?? 1}
                    </Typography>
                  ),
                },
                {
                  label: 'Resolution',
                  node: (
                    <Box
                      component="span"
                      sx={{
                        px: 1.35,
                        py: 0.3,
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        bgcolor: resolutionTone.bg,
                        color: resolutionTone.color,
                        border: `1px solid ${resolutionTone.border}`,
                        display: 'inline-block',
                        lineHeight: 1.3,
                      }}
                    >
                      {resolutionDisplay}
                    </Box>
                  ),
                },
              ].map((row, index, arr) => (
                <Box
                  key={row.label}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    py: 0.9,
                    borderBottom: index < arr.length - 1 ? '1px solid #F1F5F9' : 'none',
                  }}
                >
                  <Typography fontSize="0.81rem" fontWeight={500} color="#475569">
                    {row.label}
                  </Typography>
                  {row.node}
                </Box>
              ))}
            </Box>
          </Card>

          {/* Card 2: Quick Actions */}
          <Card
            sx={{
              borderRadius: '14px',
              border: '1px solid #E2E8F0',
              bgcolor: '#FFFFFF',
              p: 2,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 1.25,
              flex: { xs: 'none', md: '1 1 0%' },
              minHeight: 0,
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            }}
          >
            <Box>
              <Box display="flex" alignItems="center" gap={0.85} mb={1.4}>
                <BoltIcon sx={{ fontSize: 19, color: '#1D63F0' }} />
                <Typography fontWeight={700} fontSize="0.95rem" color="#0F172A">
                  Quick Actions
                </Typography>
              </Box>

              <Box display="flex" flexDirection="column" gap={1}>
                <Button
                  fullWidth
                  variant="contained"
                  disabled={actionBusy || sending}
                  startIcon={<AutoAwesomeIcon sx={{ fontSize: 17 }} />}
                  onClick={(e) => setAiMenuAnchor(e.currentTarget)}
                  sx={{
                    height: 38,
                    borderRadius: '9px',
                    bgcolor: '#1D63F0',
                    color: '#FFFFFF',
                    fontWeight: 600,
                    fontSize: '0.83rem',
                    textTransform: 'none',
                    boxShadow: '0 2px 6px rgba(29, 99, 240, 0.24)',
                    '&:hover': { bgcolor: '#1557D0' },
                  }}
                >
                  Initiate AI Resolution
                </Button>

                <Button
                  fullWidth
                  variant="outlined"
                  disabled={actionBusy}
                  startIcon={<SyncIcon sx={{ fontSize: 17, color: '#1D63F0' }} />}
                  onClick={() => {
                    setModalTab(0);
                    setModalOpen(true);
                  }}
                  sx={{
                    height: 38,
                    borderRadius: '9px',
                    bgcolor: '#FFFFFF',
                    borderColor: '#CBD5E1',
                    color: '#0F172A',
                    fontWeight: 600,
                    fontSize: '0.83rem',
                    textTransform: 'none',
                    '&:hover': { bgcolor: '#F8FAFC', borderColor: '#94A3B8' },
                  }}
                >
                  Update Resolution Status
                </Button>

                <Button
                  fullWidth
                  variant="outlined"
                  disabled={actionBusy}
                  startIcon={<PhoneOutlinedIcon sx={{ fontSize: 17, color: '#1D63F0' }} />}
                  onClick={() => void handleContactCustomer()}
                  sx={{
                    height: 38,
                    borderRadius: '9px',
                    bgcolor: '#FFFFFF',
                    borderColor: '#CBD5E1',
                    color: '#0F172A',
                    fontWeight: 600,
                    fontSize: '0.83rem',
                    textTransform: 'none',
                    '&:hover': { bgcolor: '#F8FAFC', borderColor: '#94A3B8' },
                  }}
                >
                  Contact Customer
                </Button>
              </Box>
            </Box>

            {/* Bottom Callout Banner */}
            <Box
              sx={{
                bgcolor: '#F0F6FF',
                border: '1px solid #DBEAFE',
                borderRadius: '10px',
                p: 1.3,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 1,
                flexShrink: 0,
              }}
            >
              <InfoOutlinedIcon sx={{ fontSize: 18, color: '#1D63F0', mt: '1px', flexShrink: 0 }} />
              <Typography sx={{ fontSize: '0.78rem', color: '#1E3A8A', lineHeight: 1.4, fontWeight: 500 }}>
                {infoAlertText}
              </Typography>
            </Box>
          </Card>
        </Box>
      </Box>

      {/* Quick Prompts Popover (from Paperclip) */}
      <Popover
        open={Boolean(presetAnchor)}
        anchorEl={presetAnchor}
        onClose={() => setPresetAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { borderRadius: 2.5, p: 1.25, maxWidth: 340 } } }}
      >
        <Typography variant="caption" fontWeight={700} color="text.secondary" px={0.75} display="block" mb={0.75}>
          Quick Customer Test Prompts
        </Typography>
        <Box display="flex" flexWrap="wrap" gap={0.65}>
          {QUICK_TEST_REPLIES.map((qr) => (
            <Chip
              key={qr.label}
              size="small"
              label={qr.label}
              clickable
              variant="outlined"
              onClick={() => {
                setPresetAnchor(null);
                void submitMessage(qr.text, 'CUSTOMER');
              }}
              sx={{ fontSize: '0.72rem' }}
            />
          ))}
        </Box>
      </Popover>

      {/* Initiate AI Resolution Menu */}
      <Menu
        anchorEl={aiMenuAnchor}
        open={Boolean(aiMenuAnchor)}
        onClose={() => setAiMenuAnchor(null)}
        slotProps={{ paper: { sx: { borderRadius: 2.5, minWidth: 270 } } }}
      >
        <MenuItem
          onClick={() => {
            setAiMenuAnchor(null);
            void handleContactCustomer();
          }}
        >
          <ListItemText
            primary="Send Single AI Reminder"
            secondary="Dispatches max 1 polite recovery nudge"
          />
        </MenuItem>
        <MenuItem
          onClick={() => {
            setAiMenuAnchor(null);
            void handleReconcileTms();
          }}
        >
          <ListItemText
            primary="Reconcile Live TMS Status"
            secondary="Sync read-after-write state from sandbox"
          />
        </MenuItem>
        <Divider />
        {QUICK_TEST_REPLIES.slice(0, 4).map((qr) => (
          <MenuItem
            key={qr.label}
            onClick={() => {
              setAiMenuAnchor(null);
              void submitMessage(qr.text, 'CUSTOMER');
            }}
          >
            <ListItemText primary={`Simulate: ${qr.label}`} secondary={qr.text.slice(0, 42)} />
          </MenuItem>
        ))}
      </Menu>

      {/* Update Resolution Status & Audit Modal */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        maxWidth="sm"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 3 } } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1 }}>
          <Typography fontWeight={700} fontSize="1.05rem">
            Resolution Status &amp; Audit — {detail.shipment.awb}
          </Typography>
          <IconButton size="small" onClick={() => setModalOpen(false)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <Tabs
          value={modalTab}
          onChange={(_, v) => setModalTab(v)}
          sx={{ px: 3, borderBottom: '1px solid #E2E8F0' }}
        >
          <Tab label="Update Resolution" sx={{ textTransform: 'none', fontWeight: 600 }} />
          <Tab
            label={`TMS Writebacks (${detail.shipment.writebacks.length}) & AI Audit (${detail.executions.length})`}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          />
        </Tabs>

        <DialogContent sx={{ pt: 2.25 }}>
          {modalTab === 0 ? (
            <Box display="flex" flexDirection="column" gap={2}>
              <TextField
                select
                fullWidth
                size="small"
                label="Final Recovery Outcome"
                value={resolveOutcome}
                onChange={(e) => setResolveOutcome(e.target.value)}
              >
                {OUTCOME_OPTIONS.map((opt) => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                fullWidth
                multiline
                rows={2}
                size="small"
                label="Operator Resolution Notes"
                placeholder="e.g. Verified landmark and scheduled morning reattempt"
                value={resolveNotes}
                onChange={(e) => setResolveNotes(e.target.value)}
              />
              <Button
                variant="outlined"
                startIcon={<SyncIcon />}
                disabled={actionBusy}
                onClick={() => void handleReconcileTms()}
                sx={{ alignSelf: 'flex-start', textTransform: 'none' }}
              >
                Reconcile Read-After-Write from Live TMS
              </Button>
            </Box>
          ) : (
            <Box display="flex" flexDirection="column" gap={1.5}>
              <Typography variant="subtitle2" fontWeight={700}>
                TMS Writeback Operations
              </Typography>
              {detail.shipment.writebacks.length === 0 ? (
                <Typography variant="caption" color="text.secondary">
                  No TMS writebacks executed yet.
                </Typography>
              ) : (
                detail.shipment.writebacks.map((wb) => (
                  <Box
                    key={wb.id}
                    display="flex"
                    justifyContent="space-between"
                    alignItems="center"
                    p={1.1}
                    border="1px solid #E2E8F0"
                    borderRadius={2}
                  >
                    <Typography variant="caption" fontFamily="monospace">
                      {wb.actionType} • {wb.operationId}
                    </Typography>
                    <StatusChip value={wb.status} />
                  </Box>
                ))
              )}

              <Divider sx={{ my: 0.5 }} />
              <Typography variant="subtitle2" fontWeight={700}>
                Recent AI Executions &amp; PII Masking Audit
              </Typography>
              {detail.executions.length === 0 ? (
                <Typography variant="caption" color="text.secondary">
                  Awaiting first customer turn.
                </Typography>
              ) : (
                detail.executions.slice(-4).map((ex) => (
                  <Box key={ex.id} p={1.1} bgcolor="#F8FAFC" border="1px solid #E2E8F0" borderRadius={2}>
                    <Box display="flex" justifyContent="space-between" mb={0.4}>
                      <Chip size="small" label={`${ex.provider} • ${ex.intent ?? 'N/A'}`} sx={{ height: 20, fontSize: '0.68rem' }} />
                      <Chip
                        size="small"
                        color={ex.piiMaskingApplied ? 'success' : 'error'}
                        label={ex.piiMaskingApplied ? 'PII Masked' : 'Unmasked'}
                        sx={{ height: 20, fontSize: '0.68rem' }}
                      />
                    </Box>
                    <Typography variant="caption" fontFamily="monospace" color="text.secondary" noWrap display="block">
                      {ex.promptMasked}
                    </Typography>
                  </Box>
                ))
              )}
            </Box>
          )}
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setModalOpen(false)} sx={{ textTransform: 'none' }}>
            Close
          </Button>
          {modalTab === 0 && (
            <Button
              variant="contained"
              disabled={actionBusy}
              onClick={() => void handleResolveTakeover()}
              sx={{ bgcolor: '#1D63F0', textTransform: 'none', fontWeight: 600 }}
            >
              Save Resolution Status
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(snack)}
        autoHideDuration={4000}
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
