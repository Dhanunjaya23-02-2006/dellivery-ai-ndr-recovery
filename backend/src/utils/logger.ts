const SECRET_KEY_PATTERN = /(api[_-]?key|token|authorization|secret|password)/i;
const PHONE_PATTERN = /\b(?:\+?91[-\s]?)?[6-9]\d{9}\b/g;

function sanitizeValue(key: string, value: unknown): unknown {
  if (SECRET_KEY_PATTERN.test(key)) {
    return '[REDACTED_SECRET]';
  }
  if (/^(phone|mobile|customerPhone|rawText)$/i.test(key) && typeof value === 'string') {
    return value.replace(PHONE_PATTERN, '[REDACTED_PHONE]');
  }
  if (/^line1$/i.test(key) && typeof value === 'string') {
    return '[REDACTED_ADDRESS]';
  }
  if (typeof value === 'string') {
    return value
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
      .replace(PHONE_PATTERN, '[REDACTED_PHONE]');
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(key, item));
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      clean[k] = sanitizeValue(k, v);
    }
    return clean;
  }
  return value;
}

function log(level: 'INFO' | 'WARN' | 'ERROR', message: string, meta?: Record<string, unknown>): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    message: sanitizeValue('message', message),
    ...(meta ? (sanitizeValue('meta', meta) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(payload);
  if (level === 'ERROR') {
    console.error(line);
  } else if (level === 'WARN') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => log('INFO', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => log('WARN', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => log('ERROR', message, meta),
};
