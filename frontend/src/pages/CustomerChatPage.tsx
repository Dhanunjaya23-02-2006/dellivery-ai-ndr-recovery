import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { api } from '../api/endpoints';
import { WhatsAppChatWidget, type ChatMessageItem } from '../components/WhatsAppChatWidget';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';

interface ShipmentOption {
  awb: string;
  brand: { name: string };
  ndrs: Array<{ reasonCode: string }>;
}

interface ActiveConv {
  id: string;
  status: string;
  detectedLanguage: string | null;
  humanTakeoverActive: boolean;
  brand: { name: string };
  shipment: { awb: string; optedOut: boolean };
  ndr: { reasonCode: string };
  messages: ChatMessageItem[];
}

export function CustomerChatPage() {
  const cachedList = api.peekShipments<{ data: ShipmentOption[] }>({ limit: 25 });
  const [shipments, setShipments] = useState<ShipmentOption[]>(() => cachedList?.data ?? []);
  const [selectedAwb, setSelectedAwb] = useState(() => cachedList?.data?.[0]?.awb ?? '');
  const [activeConv, setActiveConv] = useState<ActiveConv | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadConv = useCallback(async (convId: string) => {
    const detail = await api.getConversationDetail(convId);
    setActiveConv(detail);
  }, []);

  useEffect(() => {
    void api.getShipments({ limit: 25 }).then((res) => {
      const list = (res.data ?? []) as ShipmentOption[];
      setShipments(list);
      setSelectedAwb((prev) => prev || list[0]?.awb || '');
    });
  }, []);

  useRealtimeSocket(activeConv?.id, () => {
    if (activeConv?.id) {
      void loadConv(activeConv.id);
    }
  });

  const handleStart = async () => {
    if (!selectedAwb) return;
    setError(null);
    try {
      const res = await api.startConversation(selectedAwb);
      await loadConv(res.conversation.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start chat');
    }
  };

  const handleSend = async (text: string) => {
    if (!activeConv) return;
    setSending(true);
    try {
      await api.sendMessage(activeConv.id, text, 'CUSTOMER');
      await loadConv(activeConv.id);
    } finally {
      setSending(false);
    }
  };

  const handleReminder = async () => {
    if (!activeConv) return;
    await api.sendReminder(activeConv.id);
    await loadConv(activeConv.id);
  };

  return (
    <Box className="page-viewport-shell">
      <Box display="flex" alignItems="center" gap={1.25} className="page-shrink-0">
        <Box sx={{ width: 38, height: 38, borderRadius: 2, bgcolor: '#d1fae5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <WhatsAppIcon fontSize="small" />
        </Box>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 800, fontSize: { xs: '1.2rem', md: '1.4rem' }, lineHeight: 1.15 }}>
            WhatsApp-Style Customer Chat Simulator
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Test multilingual AI NDR recovery flows across English, Hindi, Hinglish, Tamil, STOP opt-out, abuse, and pincode checks
          </Typography>
        </Box>
      </Box>

      {error && <Alert severity="warning" className="page-shrink-0">{error}</Alert>}

      <Box className="page-split-row" sx={{ gridTemplateColumns: { xs: '1fr', md: '320px 1fr' } }}>
        <Card className="page-shrink-0" sx={{ borderRadius: 2.5, alignSelf: 'start' }}>
          <CardContent sx={{ p: '16px 18px !important' }}>
            <Typography variant="subtitle1" fontWeight={700} mb={1.5}>
              Select Shipment AWB
            </Typography>
            <TextField
              select
              fullWidth
              size="small"
              label="NDR Shipment"
              value={selectedAwb}
              onChange={(e) => setSelectedAwb(e.target.value)}
              sx={{ mb: 1.75 }}
            >
              {shipments.map((s) => (
                <MenuItem key={s.awb} value={s.awb}>
                  {s.awb} — {s.brand.name} ({s.ndrs[0]?.reasonCode ?? 'NDR'})
                </MenuItem>
              ))}
            </TextField>
            <Button
              fullWidth
              variant="contained"
              startIcon={<PlayArrowIcon />}
              onClick={() => void handleStart()}
              disabled={!selectedAwb}
              sx={{ background: 'linear-gradient(90deg, #059669 0%, #10b981 100%)' }}
            >
              Start Customer Chat
            </Button>
          </CardContent>
        </Card>

        <Box sx={{ minHeight: { xs: 440, md: 0 }, height: '100%' }}>
          {activeConv ? (
            <WhatsAppChatWidget
              awb={activeConv.shipment.awb}
              brandName={activeConv.brand.name}
              reasonCode={activeConv.ndr.reasonCode}
              status={activeConv.status}
              language={activeConv.detectedLanguage}
              optedOut={activeConv.shipment.optedOut}
              humanTakeoverActive={activeConv.humanTakeoverActive}
              messages={activeConv.messages}
              sending={sending}
              onSendMessage={handleSend}
              onTriggerReminder={handleReminder}
              height="100%"
            />
          ) : (
            <Card className="page-fill-card" sx={{ height: '100%', alignItems: 'center', justifyContent: 'center', borderRadius: 2.5 }}>
              <Typography color="text.secondary" px={3} textAlign="center">
                Select a shipment AWB and click "Start Customer Chat" to open the live WhatsApp interface.
              </Typography>
            </Card>
          )}
        </Box>
      </Box>
    </Box>
  );
}
