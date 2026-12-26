import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
  FormControlLabel,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  Radio,
  RadioGroup,
  Snackbar,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import StorefrontIcon from '@mui/icons-material/Storefront';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import SearchIcon from '@mui/icons-material/Search';
import AddIcon from '@mui/icons-material/Add';
import HistoryIcon from '@mui/icons-material/History';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import LocationOnOutlinedIcon from '@mui/icons-material/LocationOnOutlined';
import QrCode2OutlinedIcon from '@mui/icons-material/QrCode2Outlined';
import UndoOutlinedIcon from '@mui/icons-material/UndoOutlined';
import HeadsetMicOutlinedIcon from '@mui/icons-material/HeadsetMicOutlined';
import MailOutlineIcon from '@mui/icons-material/MailOutline';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined';
import ForumIcon from '@mui/icons-material/Forum';
import RefreshIcon from '@mui/icons-material/Refresh';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SaveIcon from '@mui/icons-material/Save';
import CloseIcon from '@mui/icons-material/Close';
import { api } from '../api/endpoints';

interface BrandConfig {
  brandId: string;
  allowReattempt: boolean;
  allowAddressUpdate: boolean;
  allowPrepaidConversion: boolean;
  allowRto: boolean;
  maxAttempts?: number;
  maxReminders?: number;
  reminderDelayMinutes: number;
  opsContactInfo: string;
  allowedSlotsJson?: string[];
  defaultLanguage?: string;
  toneGuidelines: string;
  updatedAt?: string;
}

interface BrandItem {
  id: string;
  name: string;
  slug?: string;
  active?: boolean;
  _count: { shipments: number; conversations: number };
  config: BrandConfig | null;
}

const BRAND_TILE_THEME: Record<
  string,
  { bg: string; color: string; border: string; badge: string; fontSize: string }
> = {
  Bewakoof: { bg: '#facc15', color: '#0f172a', border: '#eab308', badge: 'Bwkf', fontSize: '0.68rem' },
  'Bombay Shaving Co': { bg: '#f0fdfa', color: '#0f766e', border: '#99f6e4', badge: 'BSC', fontSize: '0.72rem' },
  'Lenskart Lite': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', badge: 'LK', fontSize: '0.74rem' },
  Mamaearth: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', badge: 'mama', fontSize: '0.62rem' },
  Plum: { bg: '#faf5ff', color: '#7e22ce', border: '#e9d5ff', badge: 'plum', fontSize: '0.72rem' },
  Snitch: { bg: '#0f172a', color: '#ffffff', border: '#334155', badge: 'SNTCH', fontSize: '0.56rem' },
  'Sugar Cosmetics': { bg: '#18181b', color: '#ffffff', border: '#27272a', badge: 'SUGAR', fontSize: '0.56rem' },
  'The Souled Store': { bg: '#fff1f2', color: '#be123c', border: '#fecdd3', badge: 'TSS', fontSize: '0.72rem' },
  Wakefit: { bg: '#4f46e5', color: '#ffffff', border: '#4338ca', badge: 'wakefit', fontSize: '0.6rem' },
  boAt: { bg: '#ffffff', color: '#dc2626', border: '#e2e8f0', badge: 'boAt', fontSize: '0.7rem' },
};

function BrandLogoTile({ name, size = 28 }: { name: string; size?: number }) {
  const t = BRAND_TILE_THEME[name] ?? {
    bg: '#eff6ff',
    color: '#1d4ed8',
    border: '#bfdbfe',
    badge: name.slice(0, 4),
    fontSize: '0.65rem',
  };
  const scale = size >= 40 ? 1.2 : 1;
  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: size >= 40 ? '10px' : '7px',
        bgcolor: t.bg,
        color: t.color,
        border: `1px solid ${t.border}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 800,
        fontSize: `calc(${t.fontSize} * ${scale})`,
        letterSpacing: '-0.02em',
        flexShrink: 0,
        userSelect: 'none',
      }}
    >
      {t.badge}
    </Box>
  );
}

function splitOpsContact(raw: string): { email: string; phone: string } {
  const parts = raw.split('|').map((s) => s.trim());
  if (parts.length >= 2) {
    return { email: parts[0], phone: parts[1] };
  }
  if (raw.includes('@')) return { email: raw.trim(), phone: '+91-124-400-0100' };
  return { email: 'ops@dellivery.example', phone: raw.trim() };
}

function detectTone(guidelines: string): 'Friendly' | 'Professional' | 'Casual' {
  const lower = guidelines.toLowerCase();
  if (lower.includes('professional')) return 'Professional';
  if (lower.includes('casual')) return 'Casual';
  return 'Friendly';
}

function applyTonePrefix(guidelines: string, tone: 'Friendly' | 'Professional' | 'Casual'): string {
  const trimmed = guidelines.trim();
  if (/^(be\s+)?(friendly|professional|casual)/i.test(trimmed)) {
    return trimmed.replace(/^(be\s+)?(friendly|professional|casual)/i, `Be ${tone.toLowerCase()}`);
  }
  return `Be ${tone.toLowerCase()}, ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`;
}

function SummaryStripCard({
  value,
  subtitle,
  iconBg,
  icon,
  waveColor,
  greenTheme,
}: {
  value: string;
  subtitle: string;
  iconBg: string;
  icon: ReactNode;
  waveColor: string;
  greenTheme?: boolean;
}) {
  return (
    <Card
      className="kpi-card-hover"
      sx={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '13px',
        border: `1px solid ${greenTheme ? '#d1fae5' : '#e2e8f0'}`,
        bgcolor: greenTheme ? '#f6fef9' : '#ffffff',
        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
      }}
    >
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          width: '44%',
          height: '82%',
          pointerEvents: 'none',
          opacity: 0.7,
        }}
      >
        <svg viewBox="0 0 180 70" width="100%" height="100%" preserveAspectRatio="none">
          <path
            d="M0,70 C48,66 78,22 180,6 L180,70 Z"
            fill={waveColor}
            fillOpacity="0.1"
          />
          <path
            d="M0,66 C50,58 84,22 180,10"
            fill="none"
            stroke={waveColor}
            strokeOpacity="0.22"
            strokeWidth="2"
          />
        </svg>
      </Box>

      <CardContent
        sx={{
          p: '10px 18px !important',
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 1.65,
        }}
      >
        <Box
          sx={{
            width: 38,
            height: 38,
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
          <Typography
            sx={{
              fontWeight: 800,
              fontSize: { xs: '1.15rem', md: '1.35rem' },
              lineHeight: 1.1,
              color: '#0f172a',
            }}
          >
            {value}
          </Typography>
          <Typography fontSize="0.76rem" color="#475569" fontWeight={500} noWrap>
            {subtitle}
          </Typography>
        </Box>
      </CardContent>
    </Card>
  );
}

export function BrandConfigPage() {
  const cachedBrands = api.peekBrands<{ data: BrandItem[] }>();
  const initialBrands = cachedBrands?.data ?? [];

  const [savedBrands, setSavedBrands] = useState<BrandItem[]>(initialBrands);
  const [brands, setBrands] = useState<BrandItem[]>(initialBrands);
  const [selectedId, setSelectedId] = useState<string>(() => initialBrands[0]?.id ?? '');
  const [searchTerm, setSearchTerm] = useState('');
  const [saving, setSaving] = useState(false);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [newBrandEmail, setNewBrandEmail] = useState('');
  const [newBrandPhone, setNewBrandPhone] = useState('+91-124-400-0100');

  const [snack, setSnack] = useState<{ severity: 'success' | 'info' | 'warning'; message: string } | null>(null);

  const loadBrands = async (force = false) => {
    const res = (await api.getBrands(force)) as { data?: BrandItem[] };
    const list = res.data ?? [];
    setSavedBrands(list);
    setBrands(list);
    setSelectedId((prev) => prev || list[0]?.id || '');
  };

  useEffect(() => {
    void loadBrands(false);
  }, []);

  const filteredBrands = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return brands;
    return brands.filter((b) => b.name.toLowerCase().includes(q));
  }, [brands, searchTerm]);

  const selected = brands.find((b) => b.id === selectedId) ?? brands[0] ?? null;
  const totalShipments = useMemo(
    () => brands.reduce((sum, b) => sum + (b._count?.shipments ?? 0), 0),
    [brands]
  );

  const updateLocal = (brandId: string, patch: Partial<BrandConfig>) => {
    setBrands((prev) =>
      prev.map((b) =>
        b.id === brandId && b.config ? { ...b, config: { ...b.config, ...patch } } : b
      )
    );
  };

  const handleSave = async (brand: BrandItem) => {
    if (!brand.config) return;
    setSaving(true);
    try {
      const updated = await api.updateBrandConfig(brand.id, {
        allowReattempt: brand.config.allowReattempt,
        allowAddressUpdate: brand.config.allowAddressUpdate,
        allowPrepaidConversion: brand.config.allowPrepaidConversion,
        allowRto: brand.config.allowRto,
        reminderDelayMinutes: brand.config.reminderDelayMinutes,
        opsContactInfo: brand.config.opsContactInfo,
        toneGuidelines: brand.config.toneGuidelines,
      });
      setBrands((prev) =>
        prev.map((b) => (b.id === brand.id ? { ...b, config: { ...b.config!, ...updated } } : b))
      );
      setSavedBrands((prev) =>
        prev.map((b) => (b.id === brand.id ? { ...b, config: { ...b.config!, ...updated } } : b))
      );
      setSnack({ severity: 'success', message: `Saved recovery policy for ${brand.name}` });
    } catch (err) {
      setSnack({
        severity: 'warning',
        message: err instanceof Error ? err.message : 'Failed to save brand policy',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    if (!selected) return;
    const orig = savedBrands.find((b) => b.id === selected.id);
    if (!orig) return;
    setBrands((prev) => prev.map((b) => (b.id === selected.id ? orig : b)));
    setSnack({ severity: 'info', message: `Discarded unsaved edits for ${selected.name}` });
  };

  const handleResetDefaults = () => {
    if (!selected || !selected.config) return;
    const slug = selected.slug || selected.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    updateLocal(selected.id, {
      allowReattempt: true,
      allowAddressUpdate: true,
      allowPrepaidConversion: true,
      allowRto: true,
      reminderDelayMinutes: 30,
      opsContactInfo: `ops-${slug}@dellivery.example | +91-124-400-0100`,
      toneGuidelines:
        'Be friendly, concise and helpful. Never promise discounts, refunds, or delivery guarantees.',
    });
    setSnack({ severity: 'info', message: `Reset ${selected.name} form to default policy (click Save to persist)` });
  };

  const handleCreateBrand = async () => {
    const name = newBrandName.trim();
    if (name.length < 2) return;
    setSaving(true);
    try {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const email = newBrandEmail.trim() || `ops-${slug}@dellivery.example`;
      const created = (await api.createBrand({
        name,
        opsContactInfo: `${email} | ${newBrandPhone.trim() || '+91-124-400-0100'}`,
      })) as BrandItem;
      setAddModalOpen(false);
      setNewBrandName('');
      setNewBrandEmail('');
      await loadBrands(true);
      if (created?.id) setSelectedId(created.id);
      setSnack({ severity: 'success', message: `Created D2C brand "${name}"` });
    } catch (err) {
      setSnack({
        severity: 'warning',
        message: err instanceof Error ? err.message : 'Unable to add brand',
      });
    } finally {
      setSaving(false);
    }
  };

  const contact = selected?.config
    ? splitOpsContact(selected.config.opsContactInfo)
    : { email: '', phone: '' };
  const currentTone = selected?.config ? detectTone(selected.config.toneGuidelines) : 'Friendly';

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
            <StorefrontIcon sx={{ fontSize: 22 }} />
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
              Brand Recovery Policies
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.79rem', display: 'block' }}>
              Configure allowed recovery actions, reminder delays, and ops escalation contacts per D2C brand.
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* Row 1: 3 Summary Cards */}
      <Box
        className="page-shrink-0"
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
          gap: 1.25,
        }}
      >
        <SummaryStripCard
          value={String(brands.length)}
          subtitle="Total Brands"
          iconBg="#eff6ff"
          waveColor="#1d63f0"
          icon={<StorefrontIcon sx={{ color: '#1d63f0', fontSize: 20 }} />}
        />
        <SummaryStripCard
          value={totalShipments.toLocaleString()}
          subtitle="Total Shipments"
          iconBg="#eff6ff"
          waveColor="#1d63f0"
          icon={<Inventory2Icon sx={{ color: '#1d63f0', fontSize: 20 }} />}
        />
        <SummaryStripCard
          value="System Active"
          subtitle="Brand policies are live"
          iconBg="#10b981"
          waveColor="#10b981"
          greenTheme
          icon={<CheckCircleIcon sx={{ color: '#ffffff', fontSize: 21 }} />}
        />
      </Box>

      {/* Row 2: Brands List + Policy Config Card */}
      <Box
        className="page-split-row"
        sx={{
          gridTemplateColumns: { xs: '1fr', md: '300px minmax(0, 1fr)' },
          gap: '12px !important',
        }}
      >
        {/* Left: D2C Pilot Brands */}
        <Card
          className="page-fill-card"
          sx={{
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          }}
        >
          <Box sx={{ px: 1.75, pt: 1.4, pb: 1, flexShrink: 0 }}>
            <Typography fontWeight={700} fontSize="0.93rem" color="#0f172a" mb={0.9}>
              D2C Pilot Brands ({brands.length})
            </Typography>
            <TextField
              fullWidth
              size="small"
              placeholder="Search brands..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon sx={{ fontSize: 17, color: '#64748b' }} />
                  </InputAdornment>
                ),
              }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  height: 34,
                  borderRadius: '9px',
                  bgcolor: '#f8fafc',
                  fontSize: '0.8rem',
                },
              }}
            />
          </Box>

          <List
            sx={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              px: 1,
              py: 0.25,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: filteredBrands.length <= 10 ? 'space-between' : 'flex-start',
              gap: 0.2,
            }}
          >
            {filteredBrands.map((b) => {
              const active = selected?.id === b.id;
              return (
                <ListItemButton
                  key={b.id}
                  selected={active}
                  onClick={() => setSelectedId(b.id)}
                  sx={{
                    borderRadius: '9px',
                    py: 0.48,
                    px: 1.1,
                    minHeight: 34,
                    borderLeft: active ? '3px solid #1d63f0' : '3px solid transparent',
                    bgcolor: active ? '#eff6ff !important' : 'transparent',
                    '&:hover': { bgcolor: active ? '#eff6ff' : '#f8fafc' },
                  }}
                >
                  <Box display="flex" alignItems="center" gap={1.1} flex={1} minWidth={0}>
                    <BrandLogoTile name={b.name} size={26} />
                    <Typography
                      noWrap
                      sx={{
                        fontSize: '0.8rem',
                        fontWeight: active ? 700 : 600,
                        color: active ? '#0f172a' : '#334155',
                      }}
                    >
                      {b.name}
                    </Typography>
                  </Box>

                  <Box display="flex" alignItems="center" gap={1} flexShrink={0}>
                    <Chip
                      size="small"
                      label={b._count.shipments}
                      sx={{
                        height: 20,
                        minWidth: 34,
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        bgcolor: active ? '#dbeafe' : '#f1f5f9',
                        color: active ? '#1d4ed8' : '#334155',
                      }}
                    />
                    <Box display="flex" alignItems="center" gap={0.45}>
                      <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#10b981' }} />
                      <Typography fontSize="0.72rem" fontWeight={600} color="#059669">
                        Active
                      </Typography>
                    </Box>
                  </Box>
                </ListItemButton>
              );
            })}
          </List>

          <Box sx={{ p: 1.25, borderTop: '1px solid #f1f5f9', flexShrink: 0 }}>
            <Button
              fullWidth
              size="small"
              variant="outlined"
              startIcon={<AddIcon sx={{ fontSize: 17 }} />}
              onClick={() => setAddModalOpen(true)}
              sx={{
                height: 34,
                borderRadius: '9px',
                borderColor: '#cbd5e1',
                color: '#0f172a',
                fontWeight: 600,
                fontSize: '0.8rem',
                textTransform: 'none',
                '&:hover': { bgcolor: '#f8fafc', borderColor: '#94a3b8' },
              }}
            >
              Add New Brand
            </Button>
          </Box>
        </Card>

        {/* Right: Selected Brand Recovery Policy */}
        {selected && selected.config && (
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
                p: '14px 18px !important',
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 1.25,
              }}
            >
              {/* Brand Policy Header */}
              <Box
                display="flex"
                justifyContent="space-between"
                alignItems="center"
                flexWrap="wrap"
                gap={1}
                pb={1.1}
                borderBottom="1px solid #f1f5f9"
                flexShrink={0}
              >
                <Box display="flex" alignItems="center" gap={1.35}>
                  <BrandLogoTile name={selected.name} size={46} />
                  <Box>
                    <Typography fontWeight={800} fontSize="1.05rem" color="#0f172a" lineHeight={1.2}>
                      {selected.name} – Recovery Policy
                    </Typography>
                    <Typography fontSize="0.76rem" color="#64748b">
                      {selected._count.shipments.toLocaleString()} shipments • Policy configuration
                    </Typography>
                  </Box>
                </Box>

                <Box display="flex" alignItems="center" gap={1}>
                  <Chip
                    size="small"
                    label="● Active"
                    sx={{
                      height: 24,
                      fontSize: '0.73rem',
                      fontWeight: 700,
                      bgcolor: '#ecfdf5',
                      color: '#047857',
                      border: '1px solid #a7f3d0',
                    }}
                  />
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<HistoryIcon sx={{ fontSize: 16, color: '#1d63f0' }} />}
                    onClick={() => setHistoryOpen(true)}
                    sx={{
                      height: 30,
                      px: 1.4,
                      borderRadius: '8px',
                      borderColor: '#cbd5e1',
                      color: '#0f172a',
                      fontWeight: 600,
                      fontSize: '0.77rem',
                      textTransform: 'none',
                    }}
                  >
                    View History
                  </Button>
                </Box>
              </Box>

              {/* Recovery Permissions Section */}
              <Box flexShrink={0}>
                <Box display="flex" alignItems="center" gap={0.8} mb={0.2}>
                  <VerifiedUserIcon sx={{ fontSize: 17, color: '#1d63f0' }} />
                  <Typography fontWeight={700} fontSize="0.9rem" color="#0f172a">
                    Recovery Permissions
                  </Typography>
                </Box>
                <Typography fontSize="0.74rem" color="#64748b" mb={1}>
                  Choose which recovery actions the AI agent can offer.
                </Typography>

                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr 1fr', lg: 'repeat(4, minmax(0, 1fr))' },
                    gap: 1,
                  }}
                >
                  {[
                    {
                      key: 'allowReattempt' as const,
                      title: 'Allow Reattempt',
                      desc: 'Permit another delivery attempt.',
                      icon: <AutorenewIcon sx={{ fontSize: 17, color: '#1d63f0' }} />,
                      checked: selected.config.allowReattempt,
                    },
                    {
                      key: 'allowAddressUpdate' as const,
                      title: 'Allow Address Update',
                      desc: 'Allow customers to correct address.',
                      icon: <LocationOnOutlinedIcon sx={{ fontSize: 17, color: '#1d63f0' }} />,
                      checked: selected.config.allowAddressUpdate,
                    },
                    {
                      key: 'allowPrepaidConversion' as const,
                      title: 'Allow Prepaid UPI',
                      desc: 'Enable prepaid UPI payments.',
                      icon: <QrCode2OutlinedIcon sx={{ fontSize: 17, color: '#1d63f0' }} />,
                      checked: selected.config.allowPrepaidConversion,
                    },
                    {
                      key: 'allowRto' as const,
                      title: 'Allow RTO',
                      desc: 'Allow return-to-origin workflows.',
                      icon: <UndoOutlinedIcon sx={{ fontSize: 17, color: '#475569' }} />,
                      checked: selected.config.allowRto,
                    },
                  ].map((perm) => (
                    <Box
                      key={perm.key}
                      sx={{
                        borderRadius: '11px',
                        border: `1px solid ${perm.checked ? '#bfdbfe' : '#e2e8f0'}`,
                        bgcolor: perm.checked ? '#f8fbff' : '#f8fafc',
                        p: '9px 11px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 0.4,
                      }}
                    >
                      <Box display="flex" justifyContent="space-between" alignItems="center">
                        <Box
                          sx={{
                            width: 28,
                            height: 28,
                            borderRadius: '8px',
                            bgcolor: '#ffffff',
                            border: '1px solid #e2e8f0',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {perm.icon}
                        </Box>
                        <Switch
                          size="small"
                          checked={perm.checked}
                          onChange={(e) => updateLocal(selected.id, { [perm.key]: e.target.checked })}
                        />
                      </Box>
                      <Box>
                        <Typography fontWeight={700} fontSize="0.79rem" color="#0f172a" lineHeight={1.2}>
                          {perm.title}
                        </Typography>
                        <Typography fontSize="0.69rem" color="#64748b" lineHeight={1.3} mt={0.2}>
                          {perm.desc}
                        </Typography>
                      </Box>
                    </Box>
                  ))}
                </Box>
              </Box>

              {/* Operations Contact + AI Communication Guidelines */}
              <Box
                sx={{
                  flex: 1,
                  minHeight: 0,
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', md: '1fr 1.25fr' },
                  gap: 1.25,
                }}
              >
                {/* Operations Contact Information */}
                <Box
                  sx={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    p: '11px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 0.85,
                  }}
                >
                  <Box display="flex" alignItems="center" gap={0.8}>
                    <HeadsetMicOutlinedIcon sx={{ fontSize: 17, color: '#1d63f0' }} />
                    <Typography fontWeight={700} fontSize="0.88rem" color="#0f172a">
                      Operations Contact Information
                    </Typography>
                  </Box>

                  <Box>
                    <Typography fontSize="0.72rem" fontWeight={600} color="#475569" mb={0.35}>
                      Contact Email
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      value={contact.email}
                      onChange={(e) =>
                        updateLocal(selected.id, {
                          opsContactInfo: `${e.target.value} | ${contact.phone}`,
                        })
                      }
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <MailOutlineIcon sx={{ fontSize: 16, color: '#64748b' }} />
                          </InputAdornment>
                        ),
                      }}
                      sx={{ '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.8rem', borderRadius: '8px' } }}
                    />
                  </Box>

                  <Box>
                    <Typography fontSize="0.72rem" fontWeight={600} color="#475569" mb={0.35}>
                      Contact Phone
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      value={contact.phone}
                      onChange={(e) =>
                        updateLocal(selected.id, {
                          opsContactInfo: `${contact.email} | ${e.target.value}`,
                        })
                      }
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <PhoneOutlinedIcon sx={{ fontSize: 16, color: '#64748b' }} />
                          </InputAdornment>
                        ),
                      }}
                      sx={{ '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.8rem', borderRadius: '8px' } }}
                    />
                  </Box>

                  <Box>
                    <Typography fontSize="0.72rem" fontWeight={600} color="#475569" mb={0.35}>
                      Reminder Delay (minutes)
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      value={selected.config.reminderDelayMinutes}
                      onChange={(e) =>
                        updateLocal(selected.id, {
                          reminderDelayMinutes: Math.max(5, Math.min(180, Number(e.target.value) || 30)),
                        })
                      }
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <AccessTimeOutlinedIcon sx={{ fontSize: 16, color: '#64748b' }} />
                          </InputAdornment>
                        ),
                      }}
                      sx={{ '& .MuiOutlinedInput-root': { height: 34, fontSize: '0.8rem', borderRadius: '8px' } }}
                    />
                  </Box>
                </Box>

                {/* AI Communication Guidelines */}
                <Box
                  sx={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    p: '11px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 0.75,
                    minHeight: 0,
                  }}
                >
                  <Box>
                    <Box display="flex" alignItems="center" gap={0.8}>
                      <ForumIcon sx={{ fontSize: 17, color: '#1d63f0' }} />
                      <Typography fontWeight={700} fontSize="0.88rem" color="#0f172a">
                        AI Communication Guidelines
                      </Typography>
                    </Box>
                    <Typography fontSize="0.72rem" color="#64748b" mt={0.15}>
                      Define how the AI agent should communicate with customers.
                    </Typography>
                  </Box>

                  <Box display="flex" alignItems="center" gap={1.5} flexWrap="wrap">
                    <Typography fontSize="0.76rem" fontWeight={700} color="#0f172a">
                      Communication Tone
                    </Typography>
                    <RadioGroup
                      row
                      value={currentTone}
                      onChange={(e) =>
                        updateLocal(selected.id, {
                          toneGuidelines: applyTonePrefix(
                            selected.config!.toneGuidelines,
                            e.target.value as 'Friendly' | 'Professional' | 'Casual'
                          ),
                        })
                      }
                    >
                      {(['Friendly', 'Professional', 'Casual'] as const).map((t) => (
                        <FormControlLabel
                          key={t}
                          value={t}
                          control={<Radio size="small" sx={{ py: 0.25 }} />}
                          label={<Typography fontSize="0.77rem" fontWeight={500}>{t}</Typography>}
                          sx={{ mr: 1.5 }}
                        />
                      ))}
                    </RadioGroup>
                  </Box>

                  <Box flex={1} display="flex" flexDirection="column" minHeight={0}>
                    <Typography fontSize="0.73rem" fontWeight={700} color="#0f172a" mb={0.4}>
                      Custom Guidelines
                    </Typography>
                    <Box position="relative" flex={1} display="flex" flexDirection="column" minHeight={0}>
                      <TextField
                        fullWidth
                        multiline
                        minRows={3}
                        maxRows={5}
                        inputProps={{ maxLength: 500 }}
                        value={selected.config.toneGuidelines}
                        onChange={(e) =>
                          updateLocal(selected.id, { toneGuidelines: e.target.value })
                        }
                        sx={{
                          flex: 1,
                          '& .MuiOutlinedInput-root': {
                            fontSize: '0.8rem',
                            borderRadius: '9px',
                            bgcolor: '#fcfdff',
                            height: '100%',
                            alignItems: 'flex-start',
                          },
                        }}
                      />
                      <Typography
                        fontSize="0.68rem"
                        color="#64748b"
                        sx={{ position: 'absolute', right: 10, bottom: 6, pointerEvents: 'none' }}
                      >
                        {selected.config.toneGuidelines.length}/500
                      </Typography>
                    </Box>
                  </Box>
                </Box>
              </Box>

              {/* Footer Actions */}
              <Box
                display="grid"
                gridTemplateColumns={{ xs: '1fr', md: '1fr 1.25fr' }}
                gap={1.25}
                flexShrink={0}
              >
                <Box display="grid" gridTemplateColumns="1fr 1fr" gap={1}>
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<RefreshIcon sx={{ fontSize: 16 }} />}
                    onClick={handleResetDefaults}
                    sx={{
                      height: 38,
                      borderRadius: '9px',
                      borderColor: '#cbd5e1',
                      color: '#0f172a',
                      fontWeight: 600,
                      fontSize: '0.8rem',
                      textTransform: 'none',
                    }}
                  >
                    Reset Changes
                  </Button>
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<DeleteOutlineIcon sx={{ fontSize: 16 }} />}
                    onClick={handleDiscard}
                    sx={{
                      height: 38,
                      borderRadius: '9px',
                      borderColor: '#cbd5e1',
                      color: '#0f172a',
                      fontWeight: 600,
                      fontSize: '0.8rem',
                      textTransform: 'none',
                    }}
                  >
                    Discard Changes
                  </Button>
                </Box>

                <Button
                  fullWidth
                  variant="contained"
                  size="small"
                  disabled={saving}
                  startIcon={<SaveIcon sx={{ fontSize: 17 }} />}
                  onClick={() => void handleSave(selected)}
                  sx={{
                    height: 38,
                    borderRadius: '9px',
                    bgcolor: '#1d63f0',
                    fontWeight: 600,
                    fontSize: '0.84rem',
                    textTransform: 'none',
                    boxShadow: '0 2px 6px rgba(29, 99, 240, 0.24)',
                    '&:hover': { bgcolor: '#1557d0' },
                  }}
                >
                  {saving ? 'Saving Policy...' : 'Save Brand Policy'}
                </Button>
              </Box>
            </CardContent>
          </Card>
        )}
      </Box>

      {/* Policy Details / History Modal */}
      <Dialog open={historyOpen} onClose={() => setHistoryOpen(false)} maxWidth="sm" fullWidth slotProps={{ paper: { sx: { borderRadius: 3 } } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography fontWeight={700}>{selected?.name} — Policy Metadata</Typography>
          <IconButton size="small" onClick={() => setHistoryOpen(false)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {selected?.config && (
            <Box display="flex" flexDirection="column" gap={1.1}>
              <Typography variant="body2">
                <strong>Max Delivery Attempts:</strong> {selected.config.maxAttempts ?? 3}
              </Typography>
              <Typography variant="body2">
                <strong>Max Allowed Reminders:</strong> {selected.config.maxReminders ?? 1} (strictly capped)
              </Typography>
              <Typography variant="body2">
                <strong>Allowed Slots:</strong>{' '}
                {Array.isArray(selected.config.allowedSlotsJson)
                  ? selected.config.allowedSlotsJson.join(', ')
                  : 'morning, afternoon, evening'}
              </Typography>
              <Typography variant="body2">
                <strong>Default Fallback Language:</strong> {selected.config.defaultLanguage ?? 'EN'}
              </Typography>
              <Divider sx={{ my: 0.5 }} />
              <Typography variant="caption" color="text.secondary">
                Last Updated:{' '}
                {selected.config.updatedAt
                  ? new Date(selected.config.updatedAt).toLocaleString()
                  : 'Seeded default'}
              </Typography>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setHistoryOpen(false)} sx={{ textTransform: 'none' }}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Add New Brand Modal */}
      <Dialog open={addModalOpen} onClose={() => setAddModalOpen(false)} maxWidth="xs" fullWidth slotProps={{ paper: { sx: { borderRadius: 3 } } }}>
        <DialogTitle fontWeight={700}>Add New D2C Brand</DialogTitle>
        <DialogContent sx={{ pt: '12px !important', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <TextField
            fullWidth
            size="small"
            label="Brand Name"
            placeholder="e.g. Nykaa Cosmetics"
            value={newBrandName}
            onChange={(e) => setNewBrandName(e.target.value)}
          />
          <TextField
            fullWidth
            size="small"
            label="Ops Contact Email"
            placeholder="ops-brand@dellivery.example"
            value={newBrandEmail}
            onChange={(e) => setNewBrandEmail(e.target.value)}
          />
          <TextField
            fullWidth
            size="small"
            label="Ops Contact Phone"
            value={newBrandPhone}
            onChange={(e) => setNewBrandPhone(e.target.value)}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setAddModalOpen(false)} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button
            variant="contained"
            disabled={saving || newBrandName.trim().length < 2}
            onClick={() => void handleCreateBrand()}
            sx={{ bgcolor: '#1d63f0', textTransform: 'none', fontWeight: 600 }}
          >
            Create Brand
          </Button>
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
