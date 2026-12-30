import type { ChatLang, Intent, Reason } from './types';

// Rule-based understanding of WhatsApp replies in Egyptian Arabic and English.
// The API can override with an LLM when the rules return 'unknown' (see apps/api/src/ai.ts).

const RULES: [Intent, RegExp][] = [
  ['human', /(secretary|receptionist|real person|a human|talk to (someone|a person|the clinic)|سكرتير|السكرت|الاستقبال|اكلم حد|أكلم حد|عايز اكلم|عاوز اكلم|موظف|بني ?آدم)/i],
  ['cancel', /(cancel|الغ[يى]|إلغاء|الغاء|مش هاجي|مش جاي|مش هقدر)/i],
  ['arrived', /(i'?m here|i am here|arrived|at the clinic|here now|وصلت|انا هنا|أنا هنا|انا ف[يى] العياد|انا تحت|موجود)/i],
  ['pushBack', /(push( me)? back|later turn|أجل|اجل|أخر(ني| دوري)|اخر(ني| دوري)|بعد اللي بعدي)/i],
  ['late', /(\blate\b|delay|stuck|traffic|متأخر|متاخر|هتأخر|هتاخر|زحمة|زحمه)/i],
  ['coming', /(on my way|omw|coming|leaving now|في الطريق|ف[يى] السكة|جا[يى]|جايه|جاية|نازل)/i],
  ['status', /(my turn|how many|how long|status|when|دوري|كام واحد|قبلي|فاضل|امتى|إمتى)/i],
  ['book', /(book|appointment|reserve|احجز|حجز|ميعاد|موعد|كشف)/i],
  ['greeting', /^(hi|hello|hey|salam|السلام|سلام|اهلا|أهلا|مرحبا|صباح|مساء)/i],
];

export const classify = (raw: string): Intent => {
  const text = raw.trim();
  if (!text) return 'unknown';
  for (const [intent, re] of RULES) if (re.test(text)) return intent;
  return 'unknown';
};

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export const toLatinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));

/** First number in a message (Arabic or Latin digits), e.g. "late 10 min" → 10. */
export const firstNumber = (s: string): number | null => {
  const m = toLatinDigits(s).match(/\d+/);
  return m ? Number(m[0]) : null;
};

/** "عربي" or "English" at any time; a looser match and the option number only when we have just asked. */
export const langFromText = (raw: string, asked: boolean): ChatLang | null => {
  const t = toLatinDigits(raw.trim()).toLowerCase();
  if (/^(عربي|العربية|arabic)$/.test(t) || (asked && (t === '1' || /عرب|arab/.test(t)))) return 'ar';
  if (/^(english|انجليزي|إنجليزي)$/.test(t) || (asked && (t === '2' || /eng|نجليز/.test(t)))) return 'en';
  return null;
};

/** A typed answer to a yes-or-no question; null when it is neither. */
export const yesNo = (raw: string): boolean | null => {
  const t = raw.trim().toLowerCase();
  if (/^(yes|y|yeah|ok|okay|sure|نعم|ايوه|أيوه|ايوا|أيوا|اه|آه|تمام|ماشي|موافق)([\s.!،,]|$)/.test(t)) return true;
  if (/^(no|n|nope|لا|لأ)([\s.!،,]|$)/.test(t)) return false;
  return null;
};

/** "I sent it", typed instead of tapped. */
export const saysPaid = (raw: string) => /^(i('ve| have)? )?(paid|sent|transferred)(?![a-z])|^(دفعت|حولت|حوّلت|بعت)(ها|ه|هم)?(?![\u0600-\u06ff])/.test(raw.trim().toLowerCase());

export const REASON_ORDER: Reason[] = ['new', 'followup', 'results', 'procedure'];

export const reasonFromText = (raw: string): Reason | null => {
  const t = toLatinDigits(raw.trim()).toLowerCase();
  const n = Number(t);
  if (Number.isInteger(n) && n >= 1 && n <= REASON_ORDER.length) return REASON_ORDER[n - 1] ?? null;
  if (/(follow|متابع)/.test(t)) return 'followup';
  if (/(result|lab|x-?ray|تحاليل|تحليل|اشعة|أشعة)/.test(t)) return 'results';
  if (/(vaccin|procedure|dressing|تطعيم|إجراء|اجراء|غيار)/.test(t)) return 'procedure';
  if (/(new|first|جديد|كشف)/.test(t)) return 'new';
  return null;
};
