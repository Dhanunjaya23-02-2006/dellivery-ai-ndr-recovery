import crypto from 'node:crypto';
import { env } from '../config/env.js';

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hashPhone(phone: string): string {
  const normalized = phone.replace(/\D/g, '').slice(-10);
  return sha256(`${env.PII_HASH_SALT}:phone:${normalized}`);
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return 'XXXXXX';
  return `${digits.slice(0, 2)}XXXXXX${digits.slice(-2)}`;
}

export function maskName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => (part.length <= 1 ? '*' : `${part[0]}${'*'.repeat(Math.min(part.length - 1, 4))}`))
    .join(' ');
}

export function maskAddressLine1(line1: string): string {
  const trimmed = line1.trim();
  if (!trimmed) return '***';
  return `***${trimmed.length > 8 ? ` (${trimmed.length} chars)` : ''}`;
}

export function buildIdempotencyKey(awb: string, actionType: string, payload: unknown): string {
  const digest = sha256(JSON.stringify(payload)).slice(0, 16);
  return `ndr-op:${awb}:${actionType}:${digest}`;
}
