export interface MaskingContext {
  customerName?: string | null;
  customerPhone?: string | null;
  savedAddressLine1?: string | null;
}

export interface MaskingResult {
  maskedText: string;
  piiDetected: boolean;
  redactions: string[];
}

const PHONE_REGEX = /(?:\+?91[\s-]?)?[6-9]\d{9}\b/g;
const EMAIL_REGEX = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const STREET_LINE_REGEX =
  /\b(?:Flat|House|Plot|H\.?\s*No\.?|Door|B-\d+|[A-Z]-\d+)\s*[A-Za-z0-9,\s/-]{4,60}?(?=(?:,?\s*(?:near|landmark|ke paas|के पास|அருகில்|pin|pincode|பின்கோடு|पिनकोड|\b\d{5,6}\b))|$)/gi;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function maskPiiText(text: string, ctx: MaskingContext = {}): MaskingResult {
  let masked = text;
  const redactions: string[] = [];

  if (PHONE_REGEX.test(masked)) {
    masked = masked.replace(PHONE_REGEX, '[PHONE]');
    redactions.push('phone');
  }
  if (EMAIL_REGEX.test(masked)) {
    masked = masked.replace(EMAIL_REGEX, '[EMAIL]');
    redactions.push('email');
  }

  if (ctx.customerPhone) {
    const digits = ctx.customerPhone.replace(/\D/g, '').slice(-10);
    if (digits.length >= 6 && masked.includes(digits)) {
      masked = masked.replace(new RegExp(escapeRegex(digits), 'g'), '[PHONE]');
      redactions.push('context_phone');
    }
  }

  if (ctx.customerName && ctx.customerName.trim().length > 1) {
    const full = ctx.customerName.trim();
    const reFull = new RegExp(escapeRegex(full), 'gi');
    if (reFull.test(masked)) {
      masked = masked.replace(reFull, '[CUSTOMER_NAME]');
      redactions.push('customer_name');
    }
  }

  if (ctx.savedAddressLine1 && ctx.savedAddressLine1.trim().length > 3) {
    const addrRe = new RegExp(escapeRegex(ctx.savedAddressLine1.trim()), 'gi');
    if (addrRe.test(masked)) {
      masked = masked.replace(addrRe, '[SAVED_ADDRESS]');
      redactions.push('saved_address');
    }
  }

  if (STREET_LINE_REGEX.test(masked)) {
    masked = masked.replace(STREET_LINE_REGEX, '[ADDRESS_LINE]');
    redactions.push('street_address');
  }

  return {
    maskedText: masked,
    piiDetected: redactions.length > 0,
    redactions: Array.from(new Set(redactions)),
  };
}

export function containsUnmaskedPii(text: string, ctx: MaskingContext = {}): boolean {
  if (/(?:\+?91[\s-]?)?[6-9]\d{9}\b/.test(text)) return true;
  if (EMAIL_REGEX.test(text)) return true;
  if (ctx.customerPhone) {
    const digits = ctx.customerPhone.replace(/\D/g, '').slice(-10);
    if (digits.length >= 8 && text.includes(digits)) return true;
  }
  if (ctx.customerName && ctx.customerName.trim().length > 2) {
    if (text.toLowerCase().includes(ctx.customerName.trim().toLowerCase())) return true;
  }
  if (ctx.savedAddressLine1 && ctx.savedAddressLine1.trim().length > 4) {
    if (text.toLowerCase().includes(ctx.savedAddressLine1.trim().toLowerCase())) return true;
  }
  return false;
}
