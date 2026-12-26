import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Chip,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import PersonIcon from '@mui/icons-material/Person';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import BlockIcon from '@mui/icons-material/Block';

export interface ChatMessageItem {
  id: string;
  senderType: 'CUSTOMER' | 'AI' | 'HUMAN_AGENT' | 'SYSTEM';
  rawText: string;
  language?: string | null;
  intent?: string | null;
  createdAt: string;
}

interface WhatsAppChatWidgetProps {
  awb: string;
  brandName: string;
  reasonCode: string;
  status: string;
  language?: string | null;
  optedOut?: boolean;
  humanTakeoverActive?: boolean;
  messages: ChatMessageItem[];
  sending: boolean;
  onSendMessage: (text: string) => Promise<void>;
  onTriggerReminder?: () => Promise<void>;
  height?: number | string;
  quickReplies?: Array<{ label: string; text: string }>;
}

const DEFAULT_QUICK_REPLIES = [
  { label: 'Reschedule (Hinglish)', text: 'Main ghar pe nahi tha, parso subah theek hai' },
  { label: 'Invalid Pin (3-turn)', text: 'Address galat hai. Flat 302, Shanti Apartments, Sector 21, SBI ATM ke paas, pincode 41102' },
  { label: 'Fix Pin', text: 'Sorry, 411021 hai' },
  { label: 'Prepaid UPI (HI)', text: 'नकद नहीं था। क्या मैं ऑनलाइन भुगतान कर सकता हूँ?' },
  { label: 'Confirm (EN)', text: 'Yes, correct' },
  { label: 'Confirm (Hinglish)', text: 'Haan sahi hai' },
  { label: 'STOP Opt-out', text: 'STOP' },
];

export function WhatsAppChatWidget({
  awb,
  brandName,
  reasonCode,
  status,
  language,
  optedOut,
  humanTakeoverActive,
  messages,
  sending,
  onSendMessage,
  onTriggerReminder,
  height = 560,
  quickReplies = DEFAULT_QUICK_REPLIES,
}: WhatsAppChatWidgetProps) {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const submit = async (textToSend?: string) => {
    const val = (textToSend ?? input).trim();
    if (!val || sending) return;
    if (!textToSend) setInput('');
    await onSendMessage(val);
  };

  return (
    <Box className="wa-chat-shell" sx={{ height }}>
      <Box className="wa-chat-header" display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
        <Box>
          <Box display="flex" alignItems="center" gap={1}>
            <Typography variant="subtitle1" fontWeight={700}>
              {brandName} • {awb}
            </Typography>
            {optedOut && (
              <Chip
                size="small"
                icon={<BlockIcon sx={{ fontSize: '14px !important' }} />}
                label="OPTED OUT"
                color="error"
                sx={{ height: 22, fontSize: '0.7rem' }}
              />
            )}
          </Box>
          <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.84)' }}>
            Reason: {reasonCode.replace(/_/g, ' ')} • Status: {status}
            {language ? ` • Lang: ${language}` : ''}
            {humanTakeoverActive ? ' • Human Takeover Active' : ''}
          </Typography>
        </Box>
        {onTriggerReminder && !optedOut && (
          <Tooltip title="Send allowed single reminder (or escalate after 1st reminder)">
            <IconButton
              size="small"
              onClick={onTriggerReminder}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.14)' }}
            >
              <NotificationsActiveIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      <Box className="wa-chat-messages">
        {messages.map((m) => {
          if (m.senderType === 'SYSTEM') {
            return (
              <Box key={m.id} className="wa-bubble-system">
                {m.rawText}
              </Box>
            );
          }
          const isCust = m.senderType === 'CUSTOMER';
          const isHuman = m.senderType === 'HUMAN_AGENT';
          const cls = isCust ? 'wa-bubble-customer' : isHuman ? 'wa-bubble-human' : 'wa-bubble-ai';
          return (
            <Box key={m.id} className={`wa-bubble ${cls}`}>
              <Box display="flex" alignItems="center" gap={0.6} mb={0.3}>
                {isCust ? (
                  <PersonIcon sx={{ fontSize: 13, color: '#15803d' }} />
                ) : isHuman ? (
                  <SupportAgentIcon sx={{ fontSize: 13, color: '#b45309' }} />
                ) : (
                  <SmartToyIcon sx={{ fontSize: 13, color: '#0f766e' }} />
                )}
                <Typography variant="caption" fontWeight={700} color="text.secondary">
                  {isCust ? 'Customer' : isHuman ? 'Ops Agent' : 'Dellivery AI'}
                </Typography>
                {m.language && (
                  <Chip
                    size="small"
                    label={m.language}
                    sx={{ height: 16, fontSize: '0.62rem', ml: 'auto' }}
                  />
                )}
              </Box>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                {m.rawText}
              </Typography>
              <Typography
                variant="caption"
                sx={{ display: 'block', textAlign: 'right', color: '#64748b', fontSize: '0.67rem', mt: 0.4 }}
              >
                {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Typography>
            </Box>
          );
        })}

        {sending && (
          <Box className="wa-bubble wa-bubble-ai">
            <Box className="wa-typing-dots">
              <span />
              <span />
              <span />
            </Box>
          </Box>
        )}
        <div ref={bottomRef} />
      </Box>

      {quickReplies.length > 0 && (
        <Box sx={{ px: 1.5, py: 0.8, bgcolor: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
          <Stack direction="row" spacing={0.75} sx={{ overflowX: 'auto', pb: 0.25 }}>
            {quickReplies.map((qr) => (
              <Chip
                key={qr.label}
                size="small"
                label={qr.label}
                onClick={() => submit(qr.text)}
                clickable
                variant="outlined"
                sx={{ bgcolor: '#fff', flexShrink: 0 }}
              />
            ))}
          </Stack>
        </Box>
      )}

      <Paper
        elevation={0}
        sx={{
          p: 1.2,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          borderTop: '1px solid #e2e8f0',
          borderRadius: 0,
        }}
      >
        <TextField
          fullWidth
          size="small"
          placeholder={
            optedOut
              ? 'Customer opted out (automated outreach blocked)'
              : 'Type customer reply in English, Hindi, Hinglish, or Tamil...'
          }
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          disabled={sending}
        />
        <IconButton
          color="primary"
          onClick={() => void submit()}
          disabled={sending || !input.trim()}
          sx={{ bgcolor: '#075e54', color: '#fff', '&:hover': { bgcolor: '#064e46' } }}
        >
          <SendIcon fontSize="small" />
        </IconButton>
      </Paper>
    </Box>
  );
}
