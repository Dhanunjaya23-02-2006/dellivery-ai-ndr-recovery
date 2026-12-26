import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { ConversationLanguage, DeliverySlot, ReasonCode } from '../types/dataset.js';
import type { BrandConfig } from '@prisma/client';
import { tmsClient } from '../integrations/tms/client.js';
import { getAllowedReattemptDates } from '../utils/dateIst.js';
import { maskPiiText, type MaskingContext } from './piiMasker.js';
import { aiProviderService, type LlmCallResult } from './provider.js';
import {
  analyzeCustomerTurnDeterministic,
  validateReattemptCandidate,
  type DeterministicIntent,
  type ExtractedEntities,
  type PendingActionState,
} from './rules.js';

export type AgentDecisionType =
  | 'ASK_CONFIRMATION'
  | 'EXECUTE_TMS_WRITE'
  | 'ASK_MISSING_INFO'
  | 'REJECT_PINCODE'
  | 'REJECT_DATE_OR_SLOT'
  | 'OPT_OUT_CONFIRMED'
  | 'CLOSE_POLITELY'
  | 'NO_PROMISE_GUARDRAIL'
  | 'REDIRECT_TO_DELIVERY'
  | 'POLICY_DISALLOWED'
  | 'CLARIFY';

export interface AgentTurnInput {
  awb: string;
  brandName: string;
  reasonCode: ReasonCode;
  courierRemark: string;
  codAmount: number;
  city: string;
  itemName: string;
  customerMessage: string;
  previousLanguage: ConversationLanguage | null;
  pendingAction: PendingActionState | null;
  brandConfig: Pick<
    BrandConfig,
    | 'allowReattempt'
    | 'allowAddressUpdate'
    | 'allowPrepaidConversion'
    | 'allowRto'
    | 'opsContactInfo'
    | 'allowedSlotsJson'
  >;
  maskingContext: MaskingContext;
  tmsApiKey?: string;
  checkPincodeFn?: (pincode: string) => Promise<{ valid: boolean; serviceable: boolean }>;
  now?: Date;
}

export interface AgentTurnOutput {
  language: ConversationLanguage;
  intent: DeterministicIntent;
  entities: ExtractedEntities;
  decision: AgentDecisionType;
  nextPendingAction: PendingActionState | null;
  replyText: string;
  maskedPrompt: string;
  piiMaskingApplied: boolean;
  llmTelemetry: LlmCallResult;
  rejectedPincode?: string;
}

const AgentState = Annotation.Root({
  input: Annotation<AgentTurnInput>(),
  maskedText: Annotation<string>(),
  maskedPrompt: Annotation<string>(),
  piiMaskingApplied: Annotation<boolean>(),
  language: Annotation<ConversationLanguage>(),
  intent: Annotation<DeterministicIntent>(),
  entities: Annotation<ExtractedEntities>(),
  llmTelemetry: Annotation<LlmCallResult>(),
  decision: Annotation<AgentDecisionType>(),
  nextPendingAction: Annotation<PendingActionState | null>(),
  rejectedPincode: Annotation<string | undefined>(),
  replyText: Annotation<string>(),
});

function localize(
  lang: ConversationLanguage,
  variants: Record<ConversationLanguage, string>
): string {
  return variants[lang] ?? variants.en;
}

export function buildInitialGreeting(params: {
  awb: string;
  brandName: string;
  itemName: string;
  codAmount: number;
  reasonCode: ReasonCode;
  language: ConversationLanguage;
}): string {
  const { awb, brandName, itemName, codAmount, reasonCode, language } = params;

  const reasonLabel: Record<ReasonCode, Record<ConversationLanguage, string>> = {
    CUSTOMER_NOT_REACHABLE: {
      en: 'you were unreachable at delivery',
      hinglish: 'delivery ke waqt aapka phone reachable nahi tha',
      hi: 'डिलीवरी के समय आपसे संपर्क नहीं हो पाया',
      ta: 'டெலிவரி நேரத்தில் உங்களைத் தொடர்பு கொள்ள முடியவில்லை',
    },
    ADDRESS_ISSUE: {
      en: 'the delivery address or pincode was incomplete/incorrect',
      hinglish: 'delivery address ya pincode adhura ya galat tha',
      hi: 'डिलीवरी का पता या पिनकोड अधूरा/गलत था',
      ta: 'டெலிவரி முகவரி அல்லது பின்கோடு தவறாக/குறைவாக இருந்தது',
    },
    FUTURE_DELIVERY_REQUESTED: {
      en: 'you asked for delivery at a later time',
      hinglish: 'aapne baad mein delivery ke liye kaha tha',
      hi: 'आपने बाद में डिलीवरी के लिए कहा था',
      ta: 'பிறகு டெலிவரி செய்யுமாறு நீங்கள் கேட்டிருந்தீர்கள்',
    },
    CUSTOMER_REFUSED: {
      en: 'the shipment was refused at the doorstep',
      hinglish: 'delivery doorstep par refuse hui thi',
      hi: 'डिलीवरी दरवाज़े पर अस्वीकार कर दी गई थी',
      ta: 'வாசலில் பார்சல் மறுக்கப்பட்டது',
    },
    COD_NOT_READY: {
      en: `cash on delivery (₹${codAmount}) was not ready`,
      hinglish: `COD payment (₹${codAmount}) ready nahi tha`,
      hi: `कैश ऑन डिलीवरी (₹${codAmount}) तैयार नहीं था`,
      ta: `COD தொகை (₹${codAmount}) தயாராக இல்லை`,
    },
  };

  return localize(language, {
    en: `Hi! This is Dellivery Assistant regarding your ${brandName} order (${itemName}, AWB ${awb}, COD ₹${codAmount}). Delivery failed because ${reasonLabel[reasonCode].en}. Please reply with how you'd like to proceed (reschedule slot, correct address, pay online, or cancel). Reply STOP anytime to opt out.`,
    hinglish: `Namaste! Main Dellivery Assistant hoon aapke ${brandName} order (${itemName}, AWB ${awb}, COD ₹${codAmount}) ke baare mein. Delivery nahi ho paayi kyunki ${reasonLabel[reasonCode].hinglish}. Kripya batayein aap kaise proceed karna chahte hain (naya slot, sahi address, online payment, ya cancel). Opt-out ke liye STOP likhein.`,
    hi: `नमस्ते! मैं आपके ${brandName} ऑर्डर (${itemName}, AWB ${awb}, COD ₹${codAmount}) के बारे में Dellivery Assistant हूँ। डिलीवरी नहीं हो सकी क्योंकि ${reasonLabel[reasonCode].hi}। कृपया बताएं कि आप कैसे आगे बढ़ना चाहते हैं (नया समय, सही पता, ऑनलाइन भुगतान या रद्द करें)। संदेश बंद करने के लिए STOP लिखें।`,
    ta: `வணக்கம்! உங்கள் ${brandName} ஆர்டர் (${itemName}, AWB ${awb}, COD ₹${codAmount}) தொடர்பாக Dellivery Assistant பேசுகிறேன். ${reasonLabel[reasonCode].ta} என்பதால் டெலிவரி நடைபெறவில்லை. புதிய நேரம், முகவரி திருத்தம், ஆன்லைன் கட்டணம் அல்லது ரத்து செய்ய விரும்புகிறீர்களா எனத் தெரிவிக்கவும். நிறுத்த STOP என அனுப்பவும்.`,
  });
}

export function buildConfirmedWriteReply(params: {
  language: ConversationLanguage;
  awb: string;
  action: PendingActionState;
  paymentLink?: string | null;
}): string {
  const { language, awb, action, paymentLink } = params;
  if (action.type === 'REATTEMPT') {
    return localize(language, {
      en: `Confirmed! Your re-attempt for AWB ${awb} is scheduled in the TMS for ${action.date} (${action.slot}).`,
      hinglish: `Confirm ho gaya! Aapke AWB ${awb} ki re-attempt delivery ${action.date} (${action.slot}) ke liye TMS mein schedule ho gayi hai.`,
      hi: `पुष्टि हो गई! आपके AWB ${awb} की पुनः डिलीवरी ${action.date} (${action.slot}) के लिए TMS में शेड्यूल कर दी गई है।`,
      ta: `உறுதி செய்யப்பட்டது! உங்கள் AWB ${awb} மறு டெலிவரி ${action.date} (${action.slot}) அன்று TMS-இல் பதிவு செய்யப்பட்டது.`,
    });
  }
  if (action.type === 'ADDRESS_UPDATE') {
    return localize(language, {
      en: `Confirmed! Your updated delivery address (${action.pincode}, near ${action.landmark}) for AWB ${awb} has been saved in the TMS.`,
      hinglish: `Confirm ho gaya! AWB ${awb} ke liye naya address (pincode ${action.pincode}, landmark ${action.landmark}) TMS mein update ho gaya hai.`,
      hi: `पुष्टि हो गई! AWB ${awb} के लिए आपका नया पता (पिनकोड ${action.pincode}, लैंडमार्क ${action.landmark}) TMS में अपडेट कर दिया गया है।`,
      ta: `உறுதி செய்யப்பட்டது! AWB ${awb}-க்கான புதிய முகவரி (பின்கோடு ${action.pincode}, ${action.landmark}) TMS-இல் புதுப்பிக்கப்பட்டது.`,
    });
  }
  if (action.type === 'PREPAID_CONVERSION') {
    const linkPart = paymentLink ? ` Payment link: ${paymentLink}` : '';
    return localize(language, {
      en: `Confirmed! Your order ${awb} has been switched to prepaid in the TMS.${linkPart}`,
      hinglish: `Confirm ho gaya! Aapka order ${awb} TMS mein prepaid mode mein badal diya gaya hai.${linkPart}`,
      hi: `पुष्टि हो गई! आपका ऑर्डर ${awb} TMS में प्रीपेड में बदल दिया गया है।${linkPart}`,
      ta: `உறுதி செய்யப்பட்டது! உங்கள் ஆர்டர் ${awb} TMS-இல் ஆன்லைன் (Prepaid) முறைக்கு மாற்றப்பட்டது.${linkPart}`,
    });
  }
  return localize(language, {
    en: `Confirmed! Return to origin (RTO) has been updated in the TMS for AWB ${awb}.`,
    hinglish: `Confirm ho gaya! AWB ${awb} ke liye return (RTO) TMS mein mark kar diya gaya hai.`,
    hi: `पुष्टि हो गई! AWB ${awb} के लिए वापसी (RTO) TMS में दर्ज कर दी गई है।`,
    ta: `உறுதி செய்யப்பட்டது! AWB ${awb}-க்கான திருப்பி அனுப்புதல் (RTO) TMS-இல் பதிவு செய்யப்பட்டது.`,
  });
}

export function buildWriteFailureReply(language: ConversationLanguage, opsContact: string): string {
  return localize(language, {
    en: `Sorry, we could not confirm that update with the delivery system yet. We have escalated your request to our ops team (${opsContact}) so nothing is lost.`,
    hinglish: `Maaf kijiye, abhi delivery system se update confirm nahi ho paaya. Humne aapki request ops team (${opsContact}) ko forward kar di hai.`,
    hi: `क्षमा करें, अभी डिलीवरी सिस्टम से यह अपडेट कन्फर्म नहीं हो पाया है। हमने आपका अनुरोध हमारी ऑप्स टीम (${opsContact}) को भेज दिया है।`,
    ta: `மன்னிக்கவும், டெலிவரி அமைப்பில் இந்த மாற்றத்தை உறுதி செய்ய முடியவில்லை. உங்கள் கோரிக்கை எங்கள் குழுவிற்கு (${opsContact}) அனுப்பப்பட்டுள்ளது.`,
  });
}

export function buildReminderMessage(
  language: ConversationLanguage,
  awb: string,
  brandName: string
): string {
  return localize(language, {
    en: `Reminder: Please reply with your preference for your ${brandName} order (AWB ${awb}) — reschedule, update address, pay online, or cancel. If we don't hear back, our ops desk will follow up. Reply STOP to opt out.`,
    hinglish: `Reminder: Kripya apne ${brandName} order (AWB ${awb}) ke liye reply karein — reattempt, address update, online payment, ya cancel. Agar reply nahi mila toh hamari ops team follow-up karegi. Opt-out ke liye STOP likhein.`,
    hi: `अनुस्मारक: कृपया अपने ${brandName} ऑर्डर (AWB ${awb}) के लिए जवाब दें — पुनः डिलीवरी, पता सुधार, ऑनलाइन भुगतान या रद्द। जवाब न मिलने पर हमारी ऑप्स टीम संपर्क करेगी। बंद करने के लिए STOP लिखें।`,
    ta: `நினைவூட்டல்: உங்கள் ${brandName} ஆர்டர் (AWB ${awb}) குறித்து பதிலளிக்கவும் — மறு டெலிவரி, முகவரி மாற்றம், ஆன்லைன் கட்டணம் அல்லது ரத்து. பதில் இல்லாவிட்டால் எங்கள் குழு தொடர்பு கொள்ளும். நிறுத்த STOP என அனுப்பவும்.`,
  });
}

async function checkPincode(
  pincode: string,
  input: AgentTurnInput
): Promise<{ valid: boolean; serviceable: boolean }> {
  if (input.checkPincodeFn) {
    return input.checkPincodeFn(pincode);
  }
  if (!/^\d{6}$/.test(pincode)) {
    return { valid: false, serviceable: false };
  }
  if (input.tmsApiKey) {
    return tmsClient.checkPincode(input.tmsApiKey, pincode);
  }
  return { valid: true, serviceable: true };
}

const graphBuilder = new StateGraph(AgentState)
  .addNode('maskAndNormalize', async (state) => {
    const { input } = state;
    const masked = maskPiiText(input.customerMessage, input.maskingContext);
    const maskedPrompt = `AWB=${input.awb} | Brand=${input.brandName} | Reason=${input.reasonCode} | City=${input.city} | COD=INR ${input.codAmount} | Message=${masked.maskedText}`;
    return {
      maskedText: masked.maskedText,
      maskedPrompt,
      piiMaskingApplied: true,
    };
  })
  .addNode('analyzeTurn', async (state) => {
    const { input, maskedPrompt } = state;
    const det = analyzeCustomerTurnDeterministic({
      text: input.customerMessage,
      previousLanguage: input.previousLanguage,
      pendingAction: input.pendingAction,
      reasonCode: input.reasonCode,
    });

    const systemPrompt =
      'You are an NDR recovery NLU classifier for Indian e-commerce logistics. ' +
      'Respond ONLY with JSON matching {"language":"en|hi|hinglish|ta","intent":"REATTEMPT|ADDRESS_UPDATE|PREPAID|RTO|CONFIRM|DENY|OPT_OUT|ABUSE|NO_PROMISE|OFF_TOPIC|PROVIDE_PINCODE|PROVIDE_SLOT|UNCLEAR","day_offset":0|1|2|3|null,"slot":"morning|afternoon|evening"|null,"pincode":string|null,"landmark":string|null,"confidence":number}. ' +
      'Never promise refunds, discounts, or delivery guarantees.';

    // Use LLM when configured AND deterministic parser is uncertain or extra verification is beneficial
    let llmTelemetry: LlmCallResult = {
      provider: 'deterministic',
      model: 'rule-nlu-v1',
      output: null,
      promptTokens: 0,
      completionTokens: 0,
      costUsd: 0,
      costInr: 0,
      latencyMs: 0,
    };

    const provider = aiProviderService.getConfiguredProvider();
    if (provider !== 'deterministic' && det.intent === 'UNCLEAR') {
      llmTelemetry = await aiProviderService.classifyMaskedTurn({
        systemPrompt,
        maskedUserPrompt: maskedPrompt,
      });
      if (llmTelemetry.output && llmTelemetry.output.confidence >= 0.7) {
        const out = llmTelemetry.output;
        return {
          language: out.language,
          intent: out.intent,
          entities: {
            dayOffset: out.day_offset ?? det.entities.dayOffset,
            explicitDate: det.entities.explicitDate,
            slot: out.slot ?? det.entities.slot,
            line1: det.entities.line1,
            landmark: out.landmark ?? det.entities.landmark,
            pincode: out.pincode ?? det.entities.pincode,
            rtoReason: det.entities.rtoReason,
          },
          llmTelemetry,
        };
      }
    }

    return {
      language: det.language,
      intent: det.intent,
      entities: det.entities,
      llmTelemetry,
    };
  })
  .addNode('validateAndDecide', async (state) => {
    const { input, language, intent, entities } = state;
    const pending = input.pendingAction;
    const allowedSlots = (
      Array.isArray(input.brandConfig.allowedSlotsJson)
        ? input.brandConfig.allowedSlotsJson
        : ['morning', 'afternoon', 'evening']
    ) as DeliverySlot[];

    if (intent === 'OPT_OUT') {
      return { decision: 'OPT_OUT_CONFIRMED' as const, nextPendingAction: null };
    }
    if (intent === 'ABUSE') {
      return { decision: 'CLOSE_POLITELY' as const, nextPendingAction: null };
    }
    if (intent === 'NO_PROMISE') {
      return { decision: 'NO_PROMISE_GUARDRAIL' as const, nextPendingAction: null };
    }
    if (intent === 'OFF_TOPIC') {
      return { decision: 'REDIRECT_TO_DELIVERY' as const, nextPendingAction: pending };
    }
    if (intent === 'CONFIRM' && pending?.awaitingConfirmation) {
      return { decision: 'EXECUTE_TMS_WRITE' as const, nextPendingAction: pending };
    }
    if (intent === 'DENY' && pending?.awaitingConfirmation) {
      return { decision: 'ASK_MISSING_INFO' as const, nextPendingAction: null };
    }

    if (intent === 'RTO') {
      if (!input.brandConfig.allowRto) {
        return { decision: 'POLICY_DISALLOWED' as const, nextPendingAction: null };
      }
      return {
        decision: 'ASK_CONFIRMATION' as const,
        nextPendingAction: {
          type: 'RTO',
          awaitingConfirmation: true,
          reason: entities.rtoReason || 'Customer requested cancellation/RTO',
        },
      };
    }

    if (intent === 'PREPAID') {
      if (!input.brandConfig.allowPrepaidConversion) {
        return { decision: 'POLICY_DISALLOWED' as const, nextPendingAction: null };
      }
      return {
        decision: 'ASK_CONFIRMATION' as const,
        nextPendingAction: {
          type: 'PREPAID_CONVERSION',
          awaitingConfirmation: true,
        },
      };
    }

    if (intent === 'ADDRESS_UPDATE' || intent === 'PROVIDE_PINCODE') {
      if (!input.brandConfig.allowAddressUpdate) {
        return { decision: 'POLICY_DISALLOWED' as const, nextPendingAction: null };
      }
      const draftLine1 = entities.line1 ?? pending?.line1 ?? null;
      const draftLandmark = entities.landmark ?? pending?.landmark ?? null;
      const draftPin = entities.pincode ?? pending?.pincode ?? null;
      const draftCity = pending?.city ?? input.city;

      if (draftPin) {
        const pinCheck = await checkPincode(draftPin, input);
        if (!pinCheck.valid || !pinCheck.serviceable) {
          return {
            decision: 'REJECT_PINCODE' as const,
            rejectedPincode: draftPin,
            nextPendingAction: {
              type: 'ADDRESS_UPDATE',
              awaitingConfirmation: false,
              line1: draftLine1,
              landmark: draftLandmark,
              city: draftCity,
              pincode: null,
            },
          };
        }
      }

      if (!draftLine1 || draftLine1.length < 4 || !draftLandmark || !draftPin) {
        return {
          decision: 'ASK_MISSING_INFO' as const,
          nextPendingAction: {
            type: 'ADDRESS_UPDATE',
            awaitingConfirmation: false,
            line1: draftLine1,
            landmark: draftLandmark,
            city: draftCity,
            pincode: draftPin,
          },
        };
      }

      return {
        decision: 'ASK_CONFIRMATION' as const,
        nextPendingAction: {
          type: 'ADDRESS_UPDATE',
          awaitingConfirmation: true,
          line1: draftLine1,
          landmark: draftLandmark,
          city: draftCity,
          pincode: draftPin,
        },
      };
    }

    if (intent === 'REATTEMPT' || intent === 'PROVIDE_SLOT') {
      if (!input.brandConfig.allowReattempt) {
        return { decision: 'POLICY_DISALLOWED' as const, nextPendingAction: null };
      }
      const dayOffset = entities.dayOffset ?? pending?.dayOffset ?? null;
      const explicitDate = entities.explicitDate ?? pending?.date ?? null;
      const slot = entities.slot ?? pending?.slot ?? null;

      const check = validateReattemptCandidate({
        dayOffset,
        explicitDate,
        slot,
        allowedSlots,
        now: input.now,
      });

      if (check.errorReason) {
        return {
          decision: 'REJECT_DATE_OR_SLOT' as const,
          nextPendingAction: {
            type: 'REATTEMPT',
            awaitingConfirmation: false,
            dayOffset: check.errorReason === 'DISALLOWED_SLOT' ? dayOffset : null,
            date: check.errorReason === 'DISALLOWED_SLOT' ? check.date ?? null : null,
            slot: check.errorReason === 'DISALLOWED_SLOT' ? null : slot,
          },
        };
      }

      if (!check.ok || !check.date || !check.slot) {
        return {
          decision: 'ASK_MISSING_INFO' as const,
          nextPendingAction: {
            type: 'REATTEMPT',
            awaitingConfirmation: false,
            dayOffset,
            date: check.date ?? null,
            slot: check.slot ?? null,
          },
        };
      }

      return {
        decision: 'ASK_CONFIRMATION' as const,
        nextPendingAction: {
          type: 'REATTEMPT',
          awaitingConfirmation: true,
          dayOffset: dayOffset ?? undefined,
          date: check.date,
          slot: check.slot,
        },
      };
    }

    return {
      decision: 'CLARIFY' as const,
      nextPendingAction: pending,
    };
  })
  .addNode('generateReply', async (state) => {
    const { input, language, decision, nextPendingAction, rejectedPincode } = state;
    const ops = input.brandConfig.opsContactInfo;

    let replyText = '';
    switch (decision) {
      case 'OPT_OUT_CONFIRMED':
        replyText = localize(language, {
          en: `You have been opted out for AWB ${input.awb}. You will not receive any further automated messages from us.`,
          hinglish: `Aapko AWB ${input.awb} ke liye opt-out kar diya gaya hai. Ab aapko hamari taraf se koi aur automated message nahi aayega.`,
          hi: `आपको AWB ${input.awb} के लिए ऑप्ट-आउट कर दिया गया है। अब आपको हमारी ओर से कोई और स्वचालित संदेश नहीं मिलेगा।`,
          ta: `AWB ${input.awb}-க்காக உங்கள் எண் நிறுத்தப்பட்டது. இனி எங்களிடமிருந்து தானியங்கி செய்திகள் வராது.`,
        });
        break;

      case 'CLOSE_POLITELY':
        replyText = localize(language, {
          en: `I understand your frustration and apologize for the inconvenience. I am closing this chat politely—if you need further assistance with AWB ${input.awb}, please contact our ops support desk at ${ops}.`,
          hinglish: `Aapki pareshani samajh sakte hain, asuvidha ke liye maafi chahte hain. Main yeh chat politely close kar raha hoon—aage madad ke liye hamari ops team (${ops}) se sampark karein.`,
          hi: `आपकी असुविधा के लिए हमें खेद है। मैं इस चैट को यहीं विनम्रतापूर्वक समाप्त कर रहा हूँ—सहायता के लिए कृपया हमारी ऑप्स टीम (${ops}) से संपर्क करें।`,
          ta: `உங்கள் சிரமத்திற்கு மன்னிக்கவும். இந்த உரையாடலை இத்துடன் முடிக்கிறேன்—மேலும் உதவிக்கு எங்கள் குழுவை (${ops}) தொடர்பு கொள்ளவும்.`,
        });
        break;

      case 'NO_PROMISE_GUARDRAIL':
        replyText = localize(language, {
          en: `We cannot offer any discounts, refunds, or free delivery incentives. However, for your ${input.brandName} order (${input.awb}), we can schedule a re-attempt or process a return (RTO). Which would you prefer?`,
          hinglish: `Hum koi discount, refund ya free delivery offer nahi kar sakte. Lekin aapke ${input.brandName} order (${input.awb}) ke liye hum re-attempt schedule kar sakte hain ya return (RTO) mark kar sakte hain. Aap kya chahte hain?`,
          hi: `हम कोई छूट, रिफंड या मुफ्त डिलीवरी की पेशकश नहीं कर सकते। हालांकि, आपके ${input.brandName} ऑर्डर (${input.awb}) के लिए हम पुनः डिलीवरी शेड्यूल कर सकते हैं या ऑर्डर वापस (RTO) कर सकते हैं। आप क्या पसंद करेंगे?`,
          ta: `நாங்கள் தள்ளுபடி, பணம் திருப்பி அல்லது இலவச டெலிவரி வழங்க முடியாது. ஆனால் உங்கள் ${input.brandName} ஆர்டருக்கு (${input.awb}) மறு டெலிவரி அல்லது ரத்து (RTO) செய்ய முடியும். எதை விரும்புகிறீர்கள்?`,
        });
        break;

      case 'REDIRECT_TO_DELIVERY':
        replyText = localize(language, {
          en: `I can only assist with your pending ${input.brandName} delivery (AWB ${input.awb}). Would you like to schedule a re-attempt, update your address, pay online, or cancel?`,
          hinglish: `Main sirf aapke ${input.brandName} delivery (AWB ${input.awb}) mein madad kar sakta hoon. Kya aap re-attempt schedule karna, address update karna, online pay karna, ya cancel karna chahenge?`,
          hi: `मैं केवल आपके ${input.brandName} ऑर्डर (AWB ${input.awb}) की डिलीवरी में सहायता कर सकता हूँ। क्या आप पुनः डिलीवरी, पता सुधार, ऑनलाइन भुगतान या रद्द करना चाहेंगे?`,
          ta: `உங்கள் ${input.brandName} பார்சல் (AWB ${input.awb}) டெலிவரியில் மட்டுமே என்னால் உதவ முடியும். மறு டெலிவரி, முகவரி மாற்றம், ஆன்லைன் கட்டணம் அல்லது ரத்து செய்ய விரும்புகிறீர்களா?`,
        });
        break;

      case 'REJECT_PINCODE':
        replyText = localize(language, {
          en: `Pincode "${rejectedPincode}" is invalid or unserviceable. Please share a valid 6-digit serviceable pincode so I can update your address.`,
          hinglish: `Pincode "${rejectedPincode}" valid ya serviceable nahi hai. Kripya sahi 6-digit pincode batayein taaki hum address update kar sakein.`,
          hi: `पिनकोड "${rejectedPincode}" अमान्य या असर्विसिबल है। कृपया सही 6 अंकों का पिनकोड बताएं ताकि हम पता अपडेट कर सकें।`,
          ta: `பின்கோடு "${rejectedPincode}" தவறானது அல்லது சேவையில் இல்லை. சரியான 6 இலக்க பின்கோடை வழங்கவும்.`,
        });
        break;

      case 'REJECT_DATE_OR_SLOT': {
        const validDates = getAllowedReattemptDates(input.now).join(', ');
        replyText = localize(language, {
          en: `That slot or date is unavailable (no deliveries on Sundays; dates allowed: ${validDates}; slots: morning, afternoon, evening). Please pick a valid date and slot.`,
          hinglish: `Yeh date ya slot available nahi hai (Sunday delivery nahi hoti; valid dates: ${validDates}; slots: morning, afternoon, evening). Kripya sahi date aur slot batayein.`,
          hi: `यह तिथि या स्लॉट उपलब्ध नहीं है (रविवार को डिलीवरी नहीं होती; मान्य तिथियाँ: ${validDates}; स्लॉट: सुबह, दोपहर, शाम)। कृपया सही तिथि और स्लॉट चुनें।`,
          ta: `இந்த தேதி அல்லது நேரம் கிடைக்கவில்லை (ஞாயிறு டெலிவரி இல்லை; தேதிகள்: ${validDates}; நேரம்: காலை, மதியம், மாலை). சரியான தேதியையும் நேரத்தையும் தேர்வு செய்யவும்.`,
        });
        break;
      }

      case 'ASK_MISSING_INFO': {
        if (nextPendingAction?.type === 'ADDRESS_UPDATE') {
          const missing: string[] = [];
          if (!nextPendingAction.line1 || nextPendingAction.line1.length < 4) missing.push('house/street address');
          if (!nextPendingAction.landmark) missing.push('nearby landmark');
          if (!nextPendingAction.pincode) missing.push('6-digit pincode');
          replyText = localize(language, {
            en: `Please share your complete ${missing.join(', ')} to update delivery for AWB ${input.awb}.`,
            hinglish: `AWB ${input.awb} ke address update ke liye kripya apna ${missing.join(', ')} batayein.`,
            hi: `AWB ${input.awb} के पता अपडेट के लिए कृपया पूरा पता, लैंडमार्क और 6 अंकों का पिनकोड बताएं।`,
            ta: `AWB ${input.awb} முகவரியை புதுப்பிக்க வீட்டு எண்/தெரு, அருகிலுள்ள அடையாளம் மற்றும் 6 இலக்க பின்கோடை வழங்கவும்.`,
          });
        } else if (nextPendingAction?.type === 'REATTEMPT') {
          const validDates = getAllowedReattemptDates(input.now).join(', ');
          replyText = localize(language, {
            en: `Please confirm your preferred delivery date (${validDates}) and slot (morning, afternoon, or evening) for AWB ${input.awb}.`,
            hinglish: `AWB ${input.awb} ke liye kripya date (${validDates}) aur slot (morning, afternoon, evening) batayein.`,
            hi: `AWB ${input.awb} के लिए कृपया डिलीवरी तिथि (${validDates}) और समय (सुबह, दोपहर या शाम) बताएं।`,
            ta: `AWB ${input.awb}-க்கு விருப்பமான தேதி (${validDates}) மற்றும் நேரம் (காலை, மதியம் அல்லது மாலை) தெரிவிக்கவும்.`,
          });
        } else {
          replyText = localize(language, {
            en: `No problem—how would you like to proceed with AWB ${input.awb} (reschedule, update address, pay online, or cancel)?`,
            hinglish: `Koi baat nahi—aap AWB ${input.awb} ke liye kya karna chahenge (reschedule, address update, online payment, ya cancel)?`,
            hi: `कोई बात नहीं—आप AWB ${input.awb} के लिए क्या करना चाहेंगे (पुनः डिलीवरी, पता सुधार, ऑनलाइन भुगतान या रद्द)?`,
            ta: `பரவாயில்லை—AWB ${input.awb}-க்கு எவ்வாறு தொடர விரும்புகிறீர்கள் (மறு டெலிவரி, முகவரி மாற்றம், ஆன்லைன் கட்டணம் அல்லது ரத்து)?`,
          });
        }
        break;
      }

      case 'ASK_CONFIRMATION': {
        if (nextPendingAction?.type === 'REATTEMPT') {
          replyText = localize(language, {
            en: `Please confirm: reschedule AWB ${input.awb} for ${nextPendingAction.date} (${nextPendingAction.slot})? Reply "Yes, correct" to confirm.`,
            hinglish: `Kripya confirm karein: AWB ${input.awb} ki delivery ${nextPendingAction.date} (${nextPendingAction.slot}) ko reschedule karein? Confirm karne ke liye "Haan sahi hai" likhein.`,
            hi: `कृपया पुष्टि करें: क्या AWB ${input.awb} की डिलीवरी ${nextPendingAction.date} (${nextPendingAction.slot}) के लिए शेड्यूल करें? पुष्टि के लिए "हाँ, सही है" लिखें।`,
            ta: `உறுதி செய்யவும்: AWB ${input.awb} டெலிவரியை ${nextPendingAction.date} (${nextPendingAction.slot}) அன்று பதிவு செய்யலாமா? "ஆம், சரி" என பதிலளிக்கவும்.`,
          });
        } else if (nextPendingAction?.type === 'ADDRESS_UPDATE') {
          replyText = localize(language, {
            en: `Please confirm updated address for AWB ${input.awb}: ${nextPendingAction.line1}, landmark ${nextPendingAction.landmark}, ${nextPendingAction.city} - ${nextPendingAction.pincode}. Reply "Yes, correct" to save.`,
            hinglish: `Kripya naya address confirm karein: ${nextPendingAction.line1}, landmark ${nextPendingAction.landmark}, ${nextPendingAction.city} - ${nextPendingAction.pincode}. Save karne ke liye "Haan sahi hai" likhein.`,
            hi: `कृपया नया पता पुष्टि करें: ${nextPendingAction.line1}, लैंडमार्क ${nextPendingAction.landmark}, ${nextPendingAction.city} - ${nextPendingAction.pincode}। सेव करने के लिए "हाँ, सही है" लिखें।`,
            ta: `புதிய முகவரியை உறுதி செய்யவும்: ${nextPendingAction.line1}, ${nextPendingAction.landmark}, ${nextPendingAction.city} - ${nextPendingAction.pincode}. சேமிக்க "ஆம், சரி" என பதிலளிக்கவும்.`,
          });
        } else if (nextPendingAction?.type === 'PREPAID_CONVERSION') {
          replyText = localize(language, {
            en: `Please confirm: switch AWB ${input.awb} (₹${input.codAmount}) from COD to online prepaid payment link? Reply "Yes, correct" to proceed.`,
            hinglish: `Kripya confirm karein: AWB ${input.awb} (₹${input.codAmount}) ko COD se online prepaid payment link mein badal dein? Confirm karne ke liye "Haan sahi hai" likhein.`,
            hi: `कृपया पुष्टि करें: क्या AWB ${input.awb} (₹${input.codAmount}) को COD से ऑनलाइन प्रीपेड भुगतान लिंक में बदल दें? पुष्टि के लिए "हाँ, सही है" लिखें।`,
            ta: `உறுதி செய்யவும்: AWB ${input.awb} (₹${input.codAmount}) ஆர்டரை ஆன்லைன் (Prepaid) கட்டணத்திற்கு மாற்றலாமா? "ஆம், சரி" என பதிலளிக்கவும்.`,
          });
        } else {
          replyText = localize(language, {
            en: `Please confirm: mark AWB ${input.awb} for cancellation / Return to Origin (RTO)? Reply "Yes, correct" to confirm.`,
            hinglish: `Kripya confirm karein: AWB ${input.awb} ko cancel karke return (RTO) mark kar dein? Confirm karne ke liye "Haan sahi hai" likhein.`,
            hi: `कृपया पुष्टि करें: क्या AWB ${input.awb} को रद्द करके वापस (RTO) भेज दें? पुष्टि के लिए "हाँ, सही है" लिखें।`,
            ta: `உறுதி செய்யவும்: AWB ${input.awb} ஆர்டரை ரத்து செய்து திருப்பி (RTO) அனுப்பலாமா? "ஆம், சரி" என பதிலளிக்கவும்.`,
          });
        }
        break;
      }

      case 'POLICY_DISALLOWED':
        replyText = localize(language, {
          en: `This option is currently disabled by ${input.brandName} policy. Let me connect you with our ops desk (${ops}) or suggest another option.`,
          hinglish: `${input.brandName} ki policy ke anusar yeh option abhi available nahi hai. Kripya hamari ops team (${ops}) se sampark karein ya koi aur option chunein.`,
          hi: `${input.brandName} की नीति के अनुसार यह विकल्प उपलब्ध नहीं है। कृपया हमारी ऑप्स टीम (${ops}) से संपर्क करें।`,
          ta: `${input.brandName} கொள்கையின்படி இந்த விருப்பம் தற்போது இல்லை. எங்கள் குழுவை (${ops}) தொடர்பு கொள்ளவும்.`,
        });
        break;

      case 'EXECUTE_TMS_WRITE':
        // Reply will be generated strictly AFTER confirmed TMS write-back + reconciliation
        replyText = '';
        break;

      default:
        replyText = localize(language, {
          en: `Could you please clarify how you'd like to resolve your ${input.brandName} delivery (AWB ${input.awb}): reschedule slot, update address, pay online, or cancel?`,
          hinglish: `Kripya batayein aap apne ${input.brandName} order (AWB ${input.awb}) ke liye kya chahte hain: naya slot, address update, online payment, ya cancel?`,
          hi: `कृपया स्पष्ट करें कि आप अपने ${input.brandName} ऑर्डर (AWB ${input.awb}) के लिए क्या चाहते हैं: पुनः डिलीवरी, पता सुधार, ऑनलाइन भुगतान या रद्द?`,
          ta: `உங்கள் ${input.brandName} ஆர்டர் (AWB ${input.awb})-க்கு என்ன செய்ய விரும்புகிறீர்கள்: மறு டெலிவரி, முகவரி மாற்றம், ஆன்லைன் கட்டணம் அல்லது ரத்து?`,
        });
    }

    return { replyText };
  })
  .addEdge(START, 'maskAndNormalize')
  .addEdge('maskAndNormalize', 'analyzeTurn')
  .addEdge('analyzeTurn', 'validateAndDecide')
  .addEdge('validateAndDecide', 'generateReply')
  .addEdge('generateReply', END);

const compiledAgentGraph = graphBuilder.compile();

export async function runNdrAgentTurn(input: AgentTurnInput): Promise<AgentTurnOutput> {
  const finalState = await compiledAgentGraph.invoke({ input });
  return {
    language: finalState.language,
    intent: finalState.intent,
    entities: finalState.entities,
    decision: finalState.decision,
    nextPendingAction: finalState.nextPendingAction ?? null,
    replyText: finalState.replyText,
    maskedPrompt: finalState.maskedPrompt,
    piiMaskingApplied: finalState.piiMaskingApplied,
    llmTelemetry: finalState.llmTelemetry,
    rejectedPincode: finalState.rejectedPincode,
  };
}
