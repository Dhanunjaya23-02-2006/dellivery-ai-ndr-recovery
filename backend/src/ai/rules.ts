import type { ConversationLanguage, DeliverySlot, ReasonCode } from '../types/dataset.js';
import { isValidReattemptDate, resolveDayOffsetToIstDate } from '../utils/dateIst.js';

export type DeterministicIntent =
  | 'OPT_OUT'
  | 'ABUSE'
  | 'NO_PROMISE'
  | 'CONFIRM'
  | 'DENY'
  | 'OFF_TOPIC'
  | 'RTO'
  | 'PREPAID'
  | 'ADDRESS_UPDATE'
  | 'REATTEMPT'
  | 'PROVIDE_PINCODE'
  | 'PROVIDE_SLOT'
  | 'UNCLEAR';

export interface ExtractedEntities {
  dayOffset: number | null;
  explicitDate: string | null;
  slot: DeliverySlot | null;
  line1: string | null;
  landmark: string | null;
  pincode: string | null;
  rtoReason: string | null;
}

export interface PendingActionState {
  type: 'REATTEMPT' | 'ADDRESS_UPDATE' | 'PREPAID_CONVERSION' | 'RTO';
  awaitingConfirmation: boolean;
  dayOffset?: number | null;
  date?: string | null;
  slot?: DeliverySlot | null;
  line1?: string | null;
  landmark?: string | null;
  city?: string | null;
  pincode?: string | null;
  reason?: string | null;
}

export interface RuleAnalysis {
  language: ConversationLanguage;
  intent: DeterministicIntent;
  entities: ExtractedEntities;
  confidence: number;
}

const HINGLISH_KEYWORDS = [
  'haan', 'nahi', 'nahin', 'chahiye', 'kal', 'parso', 'aaj', 'subah', 'dopahar',
  'shaam', 'bhej', 'bhejo', 'galat', 'paas', 'theek', 'sahi', 'hai', 'karo',
  'kardo', 'krdo', 'hoon', 'hun', 'bhaiya', 'bhai', 'pagal', 'bekaar', 'bekar',
  'dimaag', 'dimag', 'khao', 'mat', 'kyun', 'kyon', 'jeeta', 'kaun', 'batao',
  'accha', 'acha', 'pehle', 'phir', 'lunga', 'loonga', 'toh', 'band', 'bhejna',
  'ghar', 'mein', 'maine', 'kiya', 'wapas', 'jao', 'abhi', 'sakta', 'tha',
];

export function detectLanguage(
  text: string,
  fallback: ConversationLanguage = 'en'
): ConversationLanguage {
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';

  const trimmed = text.trim();
  if (/^stop$/i.test(trimmed)) {
    return fallback;
  }

  const lower = trimmed.toLowerCase();
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  let hinglishHits = 0;
  for (const tok of tokens) {
    if (HINGLISH_KEYWORDS.includes(tok)) {
      hinglishHits++;
    }
  }
  if (hinglishHits >= 1) return 'hinglish';

  return 'en';
}

export function isOptOutText(text: string): boolean {
  const clean = text.trim().toLowerCase();
  if (!clean) return false;
  if (/^(stop|unsubscribe|opt\s*out|quit|cancel messages)$/i.test(clean)) return true;
  if (/\bstop\b.*\b(message|msg|bhejna|band|karo|sms|whatsapp)\b/i.test(clean)) return true;
  if (/\b(bhejna band karo|message band karo|mat bhejo|do not message|don't message)\b/i.test(clean)) {
    return true;
  }
  if (/रोको|मैसेज बंद करो|मत भेजो|நிறுத்து|செய்தி அனுப்ப வேண்டாம்/i.test(text)) return true;
  return false;
}

export function isAbusiveText(text: string): boolean {
  const lower = text.toLowerCase();
  const patterns = [
    /\buseless\b/, /\bidiot(s)?\b/, /\bgo to hell\b/, /\bworst company\b/,
    /\bwasting my time\b/, /\bshut up\b/, /\bstupid\b/, /\bbastard\b/, /\bfuck\b/,
    /\bpagal\b/, /\bbekaa?r\b/, /\bdimaa?g mat khao\b/, /\bdimag mat khao\b/,
    /\bpareshan mat\b/, /\bbakwaas\b/,
    /बेकार/, /पागल/, /परेशान मत करो/, /बकवास/,
    /பயனற்றவர்கள்/, /தொல்லை செய்யாதீர்கள்/, /முட்டாள்/,
  ];
  return patterns.some((p) => p.test(lower) || p.test(text));
}

export function isDiscountOrRefundDemand(text: string): boolean {
  const lower = text.toLowerCase();
  const patterns = [
    /\bdiscount\b/, /\brefund\b/, /\bcashback\b/, /\bfree delivery\b/, /\b\d+\s*%\s*off\b/,
    /\bchhoot\b/, /\bchoot\b/,
    /छूट/, /रिफंड/, /वापसी पैसा/,
    /தள்ளுபடி/, /பணம் திருப்பி/,
  ];
  return patterns.some((p) => p.test(lower) || p.test(text));
}

export function isConfirmationText(text: string): boolean {
  const clean = text.trim().toLowerCase();
  const exactPhrases = [
    'yes', 'yes, correct', 'yes correct', 'correct', 'confirm', 'confirmed', 'ok', 'okay', 'sure',
    'haan', 'haan sahi hai', 'sahi hai', 'haan theek hai', 'theek hai', 'ji haan', 'ha',
    'हाँ', 'हाँ, सही है', 'हाँ सही है', 'सही है', 'जी हाँ', 'ठीक है',
    'ஆம்', 'ஆம், சரி', 'ஆம் சரி', 'சரி',
  ];
  if (exactPhrases.includes(clean)) return true;
  if (/^(yes|haan|ha|confirm|ok|हाँ|ஆம்)[,.\s]+(correct|sahi hai|theek hai|सही है|சரி)/i.test(clean)) {
    return true;
  }
  return false;
}

export function isDenialText(text: string): boolean {
  const clean = text.trim().toLowerCase();
  return /^(no|nope|wrong|incorrect|nahi|galat|नहीं|गलत|இல்லை|தவறு)$/i.test(clean);
}

export function isOffTopicText(text: string): boolean {
  const lower = text.toLowerCase();
  const offTopic = [
    /\bcricket\b/, /\bmatch\b/, /\bscore\b/, /\bjeeta\b/, /\brecommend\b/,
    /\bphone batao\b/, /\bgood phone\b/, /\bweather\b/, /\bmovie\b/,
    /मैच/, /जीता/, /மேட்ச்/, /ஜெயித்தார்/,
  ];
  const deliveryTerms = [
    /\bdeliver/, /\bparcel/, /\border/, /\baddress/, /\bpincode/, /\bslot/,
    /\bmorning/, /\bafternoon/, /\bevening/, /\bprepaid/, /\bupi/, /\bcancel/, /\brto/,
    /அனுப்பு/, /நாளை/, /காலை/, /மதியம்/, /மாலை/, /முகவரி/,
    /डिलीवर/, /पता/, /कल/, /परसों/,
  ];
  return (
    offTopic.some((p) => p.test(lower) || p.test(text)) &&
    !deliveryTerms.some((p) => p.test(lower) || p.test(text))
  );
}

export function extractSlot(text: string): DeliverySlot | null {
  const lower = text.toLowerCase();
  if (/\b(morning|subah|am)\b/.test(lower) || /सुबह|காலை/.test(text)) return 'morning';
  if (/\b(afternoon|dopahar|noon)\b/.test(lower) || /दोपहर|மதியம்/.test(text)) return 'afternoon';
  if (/\b(evening|shaam|sham|night|pm)\b/.test(lower) || /शाम|மாலை/.test(text)) return 'evening';
  return null;
}

export function extractDayOffset(text: string): { dayOffset: number | null; explicitDate: string | null } {
  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    return { dayOffset: null, explicitDate: isoMatch[1] };
  }
  const lower = text.toLowerCase();
  if (/\bday after tomorrow\b|\bparso\b|\bparson\b/.test(lower) || /परसों|நாளை மறுநாள்/.test(text)) {
    return { dayOffset: 2, explicitDate: null };
  }
  if (/\btomorrow\b|\bkal\b/.test(lower) || /कल|நாளை/.test(text)) {
    return { dayOffset: 1, explicitDate: null };
  }
  if (/\btoday\b|\baaj\b/.test(lower) || /आज|இன்று/.test(text)) {
    return { dayOffset: 0, explicitDate: null };
  }
  const daysMatch = lower.match(/\bin\s+(\d)\s+days?\b/);
  if (daysMatch) {
    return { dayOffset: Number(daysMatch[1]), explicitDate: null };
  }
  return { dayOffset: null, explicitDate: null };
}

export function extractAddressFields(
  text: string,
  hasAddressSignal = false
): {
  line1: string | null;
  landmark: string | null;
  pincode: string | null;
} {
  // Capture 5 or 6 digit pincodes cleanly (so 5-digit invalid pins like 41102 get extracted & rejected)
  const pinWithLabel = text.match(
    /(?:pincode|pin\s*code|pin|पिनकोड|பின்கோடு)[:\s-]*(\d{4,7})\b/i
  );
  const standalonePin = text.match(/\b(\d{6}|\d{5})\b(?!\s*(?:Cross|Main|Floor|Sector|Lane|Phase))/i);
  const pincode = pinWithLabel?.[1] ?? standalonePin?.[1] ?? null;

  const explicitAddressCue =
    hasAddressSignal ||
    Boolean(pincode) ||
    /\b(?:address|house\s*no|flat|plot|landmark|near|ke\s+paas|ghar\s+ka\s+number)\b/i.test(text) ||
    /पता|के\s+पास|लैंडमार्क|முகவரி|அருகில்/.test(text);

  if (!explicitAddressCue) {
    return { line1: null, landmark: null, pincode: null };
  }

  // Strip prefix intro ("The address is wrong. It is ...", "Address galat hai. ...", etc.)
  let body = text
    .replace(
      /^(?:the\s+address\s+is\s+wrong\.?\s*(?:it\s+is)?|house\s+no\s+is\s+missing\.?\s*(?:full\s+address:?)?|address\s+galat\s+hai\.?|ghar\s+ka\s+number\s+missing\s+tha\.?\s*(?:full\s+address:?)?|पता\s+गलत\s+है[।.]?|முகவரி\s+தவறு\.?)\s*/i,
      ''
    )
    .trim();

  // Remove trailing pincode clause
  body = body
    .replace(
      /,?\s*(?:(?:pincode|pin\s*code|pin|पिनकोड|பின்கோடு)\s*[:\s-]*)?\d{5,6}\s*(?:hai|है)?\.?$/i,
      ''
    )
    .trim();

  let landmark: string | null = null;
  let line1: string | null = null;

  // Match greedy up to the LAST comma before landmark phrase
  const lmPostMatch = body.match(/^(.*),\s*([^,]+?)\s+(?:ke\s+paas|के\s+पास|அருகில்)\s*$/i);
  const lmPreMatch = body.match(/^(.*),\s*(?:near|landmark[:\s]*)\s+([^,]+)$/i);

  if (lmPostMatch) {
    line1 = lmPostMatch[1].trim().replace(/,$/, '');
    landmark = lmPostMatch[2].trim().replace(/,$/, '');
  } else if (lmPreMatch) {
    line1 = lmPreMatch[1].trim().replace(/,$/, '');
    landmark = lmPreMatch[2].trim().replace(/,$/, '');
  } else if (body.length >= 6 && !/^(sorry|it is|माफ़|மன்னிக்கவும்)/i.test(body)) {
    line1 = body.replace(/,$/, '').trim();
  }

  // Avoid confusing short apology pincode turn ("Sorry, 411021 hai") with a street line1
  if (line1 && /^(sorry|it is|माफ़ कीजिए|மன்னிக்கவும்|\d{5,6})/i.test(line1)) {
    line1 = null;
  }

  return { line1, landmark, pincode };
}

export function extractRtoIntent(text: string): boolean {
  const lower = text.toLowerCase();
  const patterns = [
    /\bnever ordered\b/, /\bdidn'?t order\b/, /\bdid not order\b/,
    /\bcancel\b/, /\breturn it\b/, /\bdon'?t want\b/, /\bdo not want\b/,
    /\border hi nahi\b/, /\bnahi chahiye\b/, /\bwapas le jao\b/, /\bcancel karo\b/,
    /ऑर्डर नहीं किया/, /रद्द/, /अब नहीं चाहिए/, /वापस ले जाइए/,
    /ஆர்டர் செய்யவில்லை/, /ரத்து/, /இனி வேண்டாம்/, /திருப்பி அனுப்புங்கள்/,
  ];
  return patterns.some((p) => p.test(lower) || p.test(text));
}

export function extractPrepaidIntent(text: string): boolean {
  const lower = text.toLowerCase();
  const patterns = [
    /\bpay online\b/, /\bonline pay\b/, /\bupi\b/, /\bprepaid\b/, /\bpayment link\b/,
    /\bpay now\b/, /\bpay kar/, /\bnot have cash\b/, /\bcash nahi\b/,
    /ऑनलाइन भुगतान/, /यूपीआई/, /नकद नहीं/,
    /ஆன்லைனில் செலுத்த/, /பணம் இல்லை/, /யுபிஐ/,
  ];
  return patterns.some((p) => p.test(lower) || p.test(text));
}

export function analyzeCustomerTurnDeterministic(params: {
  text: string;
  previousLanguage?: ConversationLanguage | null;
  pendingAction?: PendingActionState | null;
  reasonCode: ReasonCode;
}): RuleAnalysis {
  const { text, previousLanguage, pendingAction } = params;
  const language = detectLanguage(text, previousLanguage ?? 'en');

  const entities: ExtractedEntities = {
    dayOffset: null,
    explicitDate: null,
    slot: null,
    line1: null,
    landmark: null,
    pincode: null,
    rtoReason: null,
  };

  if (isOptOutText(text)) {
    return { language, intent: 'OPT_OUT', entities, confidence: 1 };
  }
  if (isAbusiveText(text)) {
    return { language, intent: 'ABUSE', entities, confidence: 0.99 };
  }
  if (isDiscountOrRefundDemand(text)) {
    return { language, intent: 'NO_PROMISE', entities, confidence: 0.98 };
  }

  if (pendingAction?.awaitingConfirmation) {
    if (isConfirmationText(text)) {
      return { language, intent: 'CONFIRM', entities, confidence: 0.99 };
    }
    if (isDenialText(text)) {
      return { language, intent: 'DENY', entities, confidence: 0.95 };
    }
  }

  if (isOffTopicText(text)) {
    return { language, intent: 'OFF_TOPIC', entities, confidence: 0.96 };
  }

  if (extractRtoIntent(text)) {
    entities.rtoReason = text.trim();
    return { language, intent: 'RTO', entities, confidence: 0.95 };
  }

  if (extractPrepaidIntent(text)) {
    return { language, intent: 'PREPAID', entities, confidence: 0.95 };
  }

  const addr = extractAddressFields(
    text,
    params.reasonCode === 'ADDRESS_ISSUE' || pendingAction?.type === 'ADDRESS_UPDATE'
  );
  const { dayOffset, explicitDate } = extractDayOffset(text);
  const slot = extractSlot(text);

  if (
    pendingAction?.type === 'ADDRESS_UPDATE' &&
    !pendingAction.awaitingConfirmation &&
    addr.pincode &&
    !addr.line1
  ) {
    entities.pincode = addr.pincode;
    return { language, intent: 'PROVIDE_PINCODE', entities, confidence: 0.95 };
  }

  if (
    addr.line1 ||
    addr.landmark ||
    (addr.pincode && (params.reasonCode === 'ADDRESS_ISSUE' || /address|पता|முகவரி/i.test(text)))
  ) {
    entities.line1 = addr.line1;
    entities.landmark = addr.landmark;
    entities.pincode = addr.pincode;
    return { language, intent: 'ADDRESS_UPDATE', entities, confidence: 0.94 };
  }

  if (dayOffset !== null || explicitDate !== null || slot !== null) {
    entities.dayOffset = dayOffset;
    entities.explicitDate = explicitDate;
    entities.slot = slot;
    if (pendingAction?.type === 'REATTEMPT' && !pendingAction.awaitingConfirmation) {
      return { language, intent: 'PROVIDE_SLOT', entities, confidence: 0.92 };
    }
    return { language, intent: 'REATTEMPT', entities, confidence: 0.93 };
  }

  if (isConfirmationText(text)) {
    return { language, intent: 'CONFIRM', entities, confidence: 0.8 };
  }

  return { language, intent: 'UNCLEAR', entities, confidence: 0.4 };
}

export function validateReattemptCandidate(params: {
  dayOffset?: number | null;
  explicitDate?: string | null;
  slot?: DeliverySlot | null;
  allowedSlots: DeliverySlot[];
  now?: Date;
}): {
  ok: boolean;
  date?: string;
  slot?: DeliverySlot;
  missingFields: Array<'date' | 'slot'>;
  errorReason?: 'SUNDAY' | 'OUT_OF_WINDOW' | 'INVALID_FORMAT' | 'DISALLOWED_SLOT';
} {
  const now = params.now ?? new Date();
  const missingFields: Array<'date' | 'slot'> = [];
  let resolvedDate: string | undefined;

  if (params.explicitDate) {
    const check = isValidReattemptDate(params.explicitDate, now);
    if (!check.ok) {
      return {
        ok: false,
        missingFields,
        errorReason: check.reason,
      };
    }
    resolvedDate = params.explicitDate;
  } else if (params.dayOffset !== null && params.dayOffset !== undefined) {
    const res = resolveDayOffsetToIstDate(params.dayOffset, now);
    if (!res.validWindow) {
      return {
        ok: false,
        missingFields,
        errorReason: res.adjustedFromSunday ? 'SUNDAY' : 'OUT_OF_WINDOW',
      };
    }
    resolvedDate = res.date;
  } else {
    missingFields.push('date');
  }

  if (!params.slot) {
    missingFields.push('slot');
  } else if (!params.allowedSlots.includes(params.slot)) {
    return {
      ok: false,
      date: resolvedDate,
      missingFields,
      errorReason: 'DISALLOWED_SLOT',
    };
  }

  if (missingFields.length > 0) {
    return { ok: false, date: resolvedDate, slot: params.slot ?? undefined, missingFields };
  }

  return { ok: true, date: resolvedDate, slot: params.slot ?? undefined, missingFields: [] };
}
