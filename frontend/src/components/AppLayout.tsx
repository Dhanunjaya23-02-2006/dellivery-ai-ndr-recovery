import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AppBar,
  Box,
  Button,
  Chip,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import DashboardIcon from '@mui/icons-material/Dashboard';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import ReportProblemIcon from '@mui/icons-material/ReportProblem';
import ForumIcon from '@mui/icons-material/Forum';
import TimelineIcon from '@mui/icons-material/Timeline';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import BarChartIcon from '@mui/icons-material/BarChart';
import StorefrontIcon from '@mui/icons-material/Storefront';
import ScienceIcon from '@mui/icons-material/Science';
import SettingsIcon from '@mui/icons-material/Settings';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';
import { prefetchRoute } from '../routes/routeLoaders';

const DRAWER_WIDTH = 240;
const TOPBAR_HEIGHT = 54;

const NAV_ITEMS = [
  { label: 'Overview Dashboard', path: '/', icon: <DashboardIcon fontSize="small" /> },
  { label: 'Shipment Management', path: '/shipments', icon: <LocalShippingIcon fontSize="small" /> },
  { label: 'NDR Management', path: '/ndrs', icon: <ReportProblemIcon fontSize="small" /> },
  { label: 'Conversations', path: '/conversations', icon: <ForumIcon fontSize="small" /> },
  { label: 'Shipment Timeline', path: '/timeline', icon: <TimelineIcon fontSize="small" /> },
  { label: 'Human Takeover', path: '/takeover', icon: <SupportAgentIcon fontSize="small" /> },
  { label: 'Recovery Analytics', path: '/analytics', icon: <BarChartIcon fontSize="small" /> },
  { label: 'Brand Configuration', path: '/brands', icon: <StorefrontIcon fontSize="small" /> },
  { label: 'AI Evaluation', path: '/evaluation', icon: <ScienceIcon fontSize="small" /> },
  { label: 'System Settings', path: '/settings', icon: <SettingsIcon fontSize="small" /> },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { connected } = useRealtimeSocket();

  const drawerContent = (
    <Box
      sx={{
        height: '100%',
        background: 'linear-gradient(180deg, #0b162c 0%, #0f1f3d 65%, #112448 100%)',
        color: '#e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <Box sx={{ px: 2, py: 1.4, display: 'flex', alignItems: 'center', gap: 1.3, flexShrink: 0 }}>
        <Box
          sx={{
            width: 32,
            height: 32,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            color: '#fff',
            boxShadow: '0 4px 12px rgba(37, 99, 235, 0.4)',
          }}
        >
          D
        </Box>
        <Box>
          <Typography variant="subtitle1" fontWeight={800} color="#ffffff" lineHeight={1.1}>
            Dellivery AI
          </Typography>
          <Typography variant="caption" color="#94a3b8" fontSize="0.7rem">
            NDR Recovery Ops
          </Typography>
        </Box>
      </Box>

      <List sx={{ px: 1.15, py: 0.25, flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-evenly' }}>
        {NAV_ITEMS.map((item) => {
          const active =
            item.path === '/'
              ? location.pathname === '/'
              : location.pathname.startsWith(item.path);
          return (
            <ListItemButton
              key={item.path}
              selected={active}
              onMouseEnter={() => prefetchRoute(item.path)}
              onFocus={() => prefetchRoute(item.path)}
              onClick={() => {
                navigate(item.path);
                setMobileOpen(false);
              }}
              sx={{
                borderRadius: 2,
                py: 0.65,
                minHeight: 36,
                color: active ? '#ffffff' : '#cbd5e1',
                background: active
                  ? 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)'
                  : 'transparent',
                boxShadow: active ? '0 4px 12px rgba(37, 99, 235, 0.35)' : 'none',
                '&:hover': {
                  bgcolor: active ? '#2563eb' : 'rgba(255, 255, 255, 0.07)',
                  color: '#ffffff',
                },
              }}
            >
              <ListItemIcon sx={{ minWidth: 30, color: active ? '#ffffff' : '#94a3b8' }}>
                {item.icon}
              </ListItemIcon>
              <ListItemText
                primary={item.label}
                primaryTypographyProps={{
                  fontSize: '0.82rem',
                  fontWeight: active ? 600 : 500,
                }}
              />
            </ListItemButton>
          );
        })}
      </List>

      <Box sx={{ p: 1.4, flexShrink: 0 }}>
        <Button
          fullWidth
          variant="contained"
          startIcon={<WhatsAppIcon />}
          onMouseEnter={() => prefetchRoute('/chat')}
          onClick={() => {
            navigate('/chat');
            setMobileOpen(false);
          }}
          sx={{
            py: 0.85,
            borderRadius: 2.5,
            bgcolor: '#10b981',
            boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
            '&:hover': { bgcolor: '#059669' },
          }}
        >
          Customer Chat UI
        </Button>
      </Box>
    </Box>
  );

  return (
    <Box
      sx={{
        display: 'flex',
        minHeight: '100vh',
        height: { md: '100vh' },
        overflow: { xs: 'visible', md: 'hidden' },
        bgcolor: '#f1f5f9',
      }}
    >
      <AppBar
        position="fixed"
        elevation={0}
        sx={{
          height: TOPBAR_HEIGHT,
          width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
          ml: { md: `${DRAWER_WIDTH}px` },
          bgcolor: '#ffffff',
          color: '#0f172a',
          borderBottom: '1px solid #e2e8f0',
          justifyContent: 'center',
        }}
      >
        <Toolbar sx={{ minHeight: `${TOPBAR_HEIGHT}px !important`, justifyContent: 'space-between', px: { xs: 1.5, md: 2.25 } }}>
          <Box display="flex" alignItems="center" gap={1}>
            <IconButton
              edge="start"
              onClick={() => setMobileOpen(!mobileOpen)}
              sx={{ display: { md: 'none' } }}
            >
              <MenuIcon />
            </IconButton>
            <Typography variant="subtitle1" fontWeight={700} noWrap sx={{ fontSize: { xs: '0.9rem', sm: '0.98rem' } }}>
              Multilingual NDR Recovery Control Tower
            </Typography>
          </Box>
          <Box display="flex" alignItems="center" gap={1.25}>
            <Chip
              size="small"
              icon={
                <FiberManualRecordIcon
                  sx={{
                    fontSize: '10px !important',
                    color: connected ? '#10b981 !important' : '#f59e0b !important',
                  }}
                />
              }
              label={connected ? 'Live Socket Connected' : 'Realtime Reconnecting'}
              variant="outlined"
              sx={{
                bgcolor: connected ? '#ecfdf5' : '#fffbeb',
                borderColor: connected ? '#a7f3d0' : '#fde68a',
                color: connected ? '#065f46' : '#92400e',
                display: { xs: 'none', sm: 'inline-flex' },
              }}
            />
            <Button
              size="small"
              variant="outlined"
              startIcon={<WhatsAppIcon sx={{ color: '#10b981' }} />}
              onMouseEnter={() => prefetchRoute('/chat')}
              onClick={() => navigate('/chat')}
              sx={{
                borderColor: '#cbd5e1',
                color: '#0f172a',
                display: { xs: 'none', sm: 'inline-flex' },
              }}
            >
              Open WhatsApp Chat
            </Button>
          </Box>
        </Toolbar>
      </AppBar>

      <Box component="nav" sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}>
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{
            display: { xs: 'block', md: 'none' },
            '& .MuiDrawer-paper': { width: DRAWER_WIDTH, border: 'none' },
          }}
        >
          {drawerContent}
        </Drawer>
        <Drawer
          variant="permanent"
          sx={{
            display: { xs: 'none', md: 'block' },
            '& .MuiDrawer-paper': { width: DRAWER_WIDTH, border: 'none', height: '100vh', overflow: 'hidden' },
          }}
          open
        >
          {drawerContent}
        </Drawer>
      </Box>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          p: { xs: 1.5, md: '12px 18px' },
          mt: `${TOPBAR_HEIGHT}px`,
          width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
          height: { md: `calc(100vh - ${TOPBAR_HEIGHT}px)` },
          overflow: { xs: 'visible', md: 'hidden' },
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
