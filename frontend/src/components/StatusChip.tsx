import { Box, Chip } from '@mui/material';

interface PillPalette {
  bg: string;
  text: string;
  dot: string;
  border: string;
}

const PALETTE_MAP: Record<string, PillPalette> = {
  REATTEMPT_SCHEDULED: { bg: '#ecfdf5', text: '#047857', dot: '#10b981', border: '#a7f3d0' },
  ADDRESS_UPDATED: { bg: '#eff6ff', text: '#1d4ed8', dot: '#3b82f6', border: '#bfdbfe' },
  PREPAID_CONVERSION: { bg: '#ecfdf5', text: '#047857', dot: '#10b981', border: '#a7f3d0' },
  PREPAID_PENDING: { bg: '#eff6ff', text: '#1d4ed8', dot: '#3b82f6', border: '#bfdbfe' },
  RESOLVED: { bg: '#ecfdf5', text: '#047857', dot: '#10b981', border: '#a7f3d0' },
  CONFIRMED: { bg: '#ecfdf5', text: '#047857', dot: '#10b981', border: '#a7f3d0' },
  NDR: { bg: '#fffbeb', text: '#b45309', dot: '#f59e0b', border: '#fde68a' },
  OPEN: { bg: '#fffbeb', text: '#b45309', dot: '#f59e0b', border: '#fde68a' },
  AWAITING_CUSTOMER: { bg: '#eff6ff', text: '#1d4ed8', dot: '#3b82f6', border: '#bfdbfe' },
  AWAITING_CONFIRMATION: { bg: '#eef2ff', text: '#4338ca', dot: '#6366f1', border: '#c7d2fe' },
  ACTIVE: { bg: '#eff6ff', text: '#1d4ed8', dot: '#3b82f6', border: '#bfdbfe' },
  HUMAN_HANDOFF: { bg: '#fef2f2', text: '#b91c1c', dot: '#ef4444', border: '#fecaca' },
  ESCALATED: { bg: '#fef2f2', text: '#b91c1c', dot: '#ef4444', border: '#fecaca' },
  PENDING: { bg: '#fffbeb', text: '#b45309', dot: '#f59e0b', border: '#fde68a' },
  RTO_CONFIRMED: { bg: '#fef2f2', text: '#b91c1c', dot: '#ef4444', border: '#fecaca' },
  CUSTOMER_OPTED_OUT: { bg: '#f1f5f9', text: '#475569', dot: '#64748b', border: '#cbd5e1' },
  POLITELY_CLOSED: { bg: '#f1f5f9', text: '#475569', dot: '#64748b', border: '#cbd5e1' },
  NO_RESPONSE: { bg: '#fffbeb', text: '#b45309', dot: '#f59e0b', border: '#fde68a' },
  CLOSED: { bg: '#f1f5f9', text: '#475569', dot: '#64748b', border: '#cbd5e1' },
  FAILED: { bg: '#fef2f2', text: '#b91c1c', dot: '#ef4444', border: '#fecaca' },
  UNCERTAIN: { bg: '#fffbeb', text: '#b45309', dot: '#f59e0b', border: '#fde68a' },
};

const DEFAULT_PALETTE: PillPalette = {
  bg: '#f8fafc',
  text: '#334155',
  dot: '#64748b',
  border: '#cbd5e1',
};

export function StatusChip({ value }: { value: string | null | undefined }) {
  const key = value || 'UNKNOWN';
  const palette = PALETTE_MAP[key] ?? DEFAULT_PALETTE;
  const label = key === 'NDR' ? 'NDR' : key.replace(/_/g, ' ');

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
            ml: '6px !important',
            mr: '-2px !important',
            flexShrink: 0,
          }}
        />
      }
      label={label}
      sx={{
        bgcolor: palette.bg,
        color: palette.text,
        border: `1px solid ${palette.border}`,
        fontWeight: 600,
        fontSize: '0.74rem',
        height: 24,
      }}
    />
  );
}
