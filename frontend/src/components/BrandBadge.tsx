import { Chip } from '@mui/material';

const BRAND_STYLE: Record<string, { bg: string; color: string; border: string }> = {
  Plum: { bg: '#f3e8ff', color: '#6b21a8', border: '#e9d5ff' },
  boAt: { bg: '#0f172a', color: '#ffffff', border: '#0f172a' },
  'Sugar Cosmetics': { bg: '#faf5ff', color: '#7e22ce', border: '#e9d5ff' },
  Mamaearth: { bg: '#ecfdf5', color: '#065f46', border: '#a7f3d0' },
  Bewakoof: { bg: '#fef3c7', color: '#92400e', border: '#fde68a' },
  'Lenskart Lite': { bg: '#eff6ff', color: '#1e40af', border: '#bfdbfe' },
  Wakefit: { bg: '#eef2ff', color: '#3730a3', border: '#c7d2fe' },
  Snitch: { bg: '#0f172a', color: '#f8fafc', border: '#334155' },
  'Bombay Shaving Co': { bg: '#f0fdfa', color: '#115e59', border: '#99f6e4' },
  'The Souled Store': { bg: '#fff1f2', color: '#be123c', border: '#fecdd3' },
};

export function BrandBadge({ name }: { name: string }) {
  const style = BRAND_STYLE[name] ?? {
    bg: '#f1f5f9',
    color: '#334155',
    border: '#cbd5e1',
  };
  return (
    <Chip
      size="small"
      label={name}
      sx={{
        bgcolor: style.bg,
        color: style.color,
        border: `1px solid ${style.border}`,
        fontWeight: 700,
        fontSize: '0.7rem',
        height: 22,
      }}
    />
  );
}
