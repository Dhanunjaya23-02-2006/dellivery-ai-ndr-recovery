import { Box, Card, CardContent, Typography } from '@mui/material';
import type { ReactNode } from 'react';

interface KpiCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: ReactNode;
  accent?: string;
  compact?: boolean;
}

export function KpiCard({
  title,
  value,
  subtitle,
  icon,
  accent = '#2563eb',
  compact = false,
}: KpiCardProps) {
  const gradId = `kpi-wave-${title.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}`;

  return (
    <Card
      className="kpi-card-hover"
      sx={{
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 2.5,
        borderColor: '#e2e8f0',
        background: 'linear-gradient(180deg, #ffffff 0%, #fcfdff 100%)',
      }}
    >
      {/* Subtle decorative wave sparkline matching reference card aesthetic */}
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          width: '54%',
          height: compact ? '52%' : '56%',
          pointerEvents: 'none',
          opacity: 0.72,
        }}
      >
        <svg viewBox="0 0 140 60" preserveAspectRatio="none" width="100%" height="100%">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accent} stopOpacity="0.22" />
              <stop offset="100%" stopColor={accent} stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <path
            d="M0,48 C22,42 36,24 58,34 C80,44 96,14 140,22 L140,60 L0,60 Z"
            fill={`url(#${gradId})`}
          />
          <path
            d="M0,48 C22,42 36,24 58,34 C80,44 96,14 140,22"
            fill="none"
            stroke={accent}
            strokeOpacity="0.28"
            strokeWidth="2.2"
          />
        </svg>
      </Box>

      <CardContent
        sx={{
          p: compact ? '10px 14px !important' : 2.25,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          position: 'relative',
          zIndex: 1,
        }}
      >
        <Box display="flex" alignItems="center" gap={1.1}>
          {icon && (
            <Box
              sx={{
                width: compact ? 30 : 36,
                height: compact ? 30 : 36,
                borderRadius: 2,
                bgcolor: `${accent}16`,
                color: accent,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                '& svg': { fontSize: compact ? 17 : 20 },
              }}
            >
              {icon}
            </Box>
          )}
          <Typography
            variant="body2"
            color="text.secondary"
            fontWeight={600}
            noWrap
            sx={{ fontSize: compact ? '0.8rem' : '0.875rem' }}
          >
            {title}
          </Typography>
        </Box>

        <Box sx={{ mt: compact ? 0.5 : 1 }}>
          <Typography
            variant="h4"
            sx={{
              fontWeight: 800,
              color: '#0f172a',
              fontSize: compact ? 'clamp(1.3rem, 2.2vh, 1.8rem)' : undefined,
              lineHeight: 1.12,
            }}
          >
            {value}
          </Typography>
          {subtitle && (
            <Typography
              variant="caption"
              color="text.secondary"
              noWrap
              sx={{ display: 'block', mt: 0.35, fontSize: compact ? '0.71rem' : '0.75rem', fontWeight: 500 }}
            >
              {subtitle}
            </Typography>
          )}
        </Box>
      </CardContent>
    </Card>
  );
}
