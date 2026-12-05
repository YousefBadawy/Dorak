import type { SpecialtyId } from './specialties';

/**
 * Safety rules for the health assistant: plain keyword checks in English, Egyptian Arabic and French that
 * never depend on a model. `urgent` means the words name a warning sign that can need emergency care
 * (the app then says "if this is happening now, call 123"); `specialty` is the kind of doctor the words
 * point to, when they clearly point to one. A guide for where to go, never a diagnosis. False alarms are
 * accepted: missing an emergency is the costly mistake.
 */
export interface Triage { urgent: boolean; specialty: SpecialtyId | null }

/** Arabic is typed with and without hamzas and dots; fold the variants so one spelling matches all. */
const fold = (s: string) =>
  s.toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[’`]/g, "'");

// Arabic below is written folded (ا for أ/إ/آ, ه for ة, ي for ى).
const RED_FLAGS: RegExp[] = [
  // chest pain or pressure
  /chest (pain|pressure|tightness)|pain in (my |the |his |her )?chest|(الم|وجع|تقل|ضغط|نغزه) (شديد )?(في |ف )?(ال)?صدر|صدر[يه]? (بيوجع|واجع|بيالم)|douleur.{0,20}(poitrine|thoraci)/,
  // cannot breathe
  /can'?t breathe|cannot breathe|not breathing|stopped breathing|(trouble|difficulty|hard|struggling) (to )?breath|short(ness)? of breath|chok(ing|ed)|blue lips|turning blue/,
  /مش (قادر|قادره|عارف|عارفه) (ي|ا|ت)(ت)?نفس|مش (بيتنفس|بتتنفس)|ضيق (شديد )?(في )?(ال)?تنفس|بيتخنق|بتتخنق|بتخنق|اختناق|شفايف[هو]? (زرقا|ازرقت)|وش[هو]? ازرق/,
  /(n'arrive|ne peut|peux) (pas|plus) (à )?respirer|du mal à respirer|difficult[ée]s? (à|a) respirer|[ée]touffe|l[èe]vres bleues/,
  // stroke
  /\bstroke\b|face (is )?droop|slurred speech|sudden (weakness|numbness)|can'?t (move|feel) (my |his |her )?(arm|leg|face|side)/,
  /جلطه|وش[هو]? (مايل|اتعوج|معووج)|بوق[هو]? (مايل|اتعوج)|تقل (مفاجئ )?في الكلام|تنميل مفاجئ|مش (قادر|قادره) (ي|ا|ت)حرك/,
  /\bavc\b|visage (affaiss|paralys)|paralysie|ne peut plus bouger/,
  // unconscious, fits
  /unconscious|passed out|unresponsive|(won'?t|not) wak(e|ing) up|seizure|convulsi|fainted/,
  /اغمي علي|مغمي علي|فاقد(ه)? الوعي|مش (بيفوق|بتفوق|بيرد|بترد)|بيتشنج|بتتشنج|نوبه (تشنج|صرع)|جال(ه|ها|و) تشنج/,
  /inconscient|perdu connaissance|[ée]vanoui|convulsion/,
  // heavy bleeding
  /(heavy|severe|a lot of) bleeding|bleed(ing|s)? (heavily|a lot)|(won'?t|can'?t|doesn'?t) stop bleeding|(coughing|vomiting|throwing) (up )?blood|blood in (my |his |her |the )?(vomit|stool)/,
  /نزيف (شديد|جامد|كتير|مش بيقف)|(بينزف|بتنزف) (كتير|جامد|دم)|(بيرجع|بترجع|ترجيع) دم|(كحه|بيكح|بتكح) (ب)?دم|دم في (البراز|الترجيع)/,
  /saigne(ment)? (abondant|beaucoup)|h[ée]morragie|(crache|vomit) du sang/,
  // swelling of the lips, tongue or throat (severe allergy)
  /anaphyla|throat (is )?(closing|swelling|swollen)|(lips?|tongue|face) (is |are )?swell|swollen (lips?|tongue|face)/,
  /(شفايف|لسان|وش|زور)[هوي]? (ورم|وارم|بيورم|اتورم)|ورم في (الشفايف|اللسان|الوش|الزور)/,
  /(l[èe]vres|langue|gorge|visage) (qui )?(gonfl|enfl)|gonflement (des |de la |du )?(l[èe]vres|langue|gorge|visage)/,
  // thoughts of self-harm
  /suicid|kill (myself|himself|herself)|end my life|want to die|(hurt|harm) (myself|himself|herself)|self.harm/,
  /انتحار|انتحر|(ا|ي|ت|ه)موت نفس[يهو]|(ا|ي|ت|ه)(ا)?ذي نفس[يهو]|(عايز|عايزه|عاوز|عاوزه) (ا)?موت|مش (عايز|عايزه|عاوز|عاوزه) (ا)?عيش/,
  /me tuer|envie de mourir|me faire du mal/,
  // overdose, swallowed something dangerous
  /overdose|swallowed (a |some )?(battery|bleach|detergent|chemical|magnet)/,
  /جرعه (زياده|كبيره|زايده)|(بلع|بلعت) (بطاريه|مغناطيس)|(شرب|شربت) (كلور|فلاش|منظف|بوتاس|جاز|بنزين)/,
  /surdos|a aval[ée] (une pile|de la javel|un produit)/,
  // bleeding in pregnancy
  /pregnan.{0,40}bleed|bleed.{0,40}pregnan|حامل.{0,40}(نزيف|بتنزف|نزل دم)|(نزيف|نزل دم).{0,40}حامل|enceinte.{0,40}saigne/,
  // bad accidents
  /car accident|hit by a car|fell from (a |the )?(roof|balcony|height|ladder)|حادثه? (عربيه|موتوسيكل|سير)|عربيه خبطت|وقع(ت)? من (البلكونه|السطح|الدور|السلم)|accident de (voiture|la route)/,
];

const AR = '\\u0621-\\u064A';
/**
 * Words that point to one kind of doctor: English and French as a pattern, Arabic as whole words only
 * (JavaScript's \b does not know Arabic letters, and "زور" must not match inside "ازور", or "برد" inside "بردو").
 */
const hint = (latin: RegExp, arabic: string) => new RegExp(`${latin.source}|(?:^|[^${AR}])(?:${arabic})(?![${AR}])`);

/** Checked in order: a child's problem goes to a paediatrician first; general practice is the last resort. */
const HINTS: [SpecialtyId, RegExp][] = [
  ['pediatrics', hint(/\b(baby|infant|newborn|toddler)\b|my (son|daughter|child|kid|boy|girl)|vaccin|mon (fils|b[ée]b[ée]|enfant)|ma fille/,
    'ابني|بنتي|طفلي|طفلتي|الطفل|البيبي|رضيع|الرضيع|تطعيم|التطعيم|ولادي|عيالي')],
  ['dentistry', hint(/tooth|teeth|\bgums?\b|dental|molar|\bdents?\b|gencive/,
    '(ال)?(ا)?سنان(ي|ه|ها)?|(ال)?ضرس(ي|ه|ها)?|(ال)?ضروس(ي|ه|ها)?|(ال)?لثه|لثتي')],
  ['ophthalmology', hint(/\beyes?\b|vision|eyesight|blurry|\byeux\b|\boeil\b|\bvue\b/,
    'عين(ي|ه|ها|يا)|العين|عيون(ي|ه|ها)?|العيون|نظر(ي|ه|ها)|النظر|زغلله')],
  ['ent', hint(/\bears?\b|earache|hearing|sore throat|tonsil|sinus|nose ?bleed|blocked nose|oreille|\bgorge\b|\bnez\b/,
    '(ال)?ودن(ي|ه|ها)?|(ال)?ودان(ي|ه|ها)?|الاذن|اذن(ي|ه|ها)|زور(ي|ه|ها)|الزور|(ال)?لوز|(ال)?جيوب (ال)?انفيه|(ال)?مناخير(ي|ه|ها)?|السمع')],
  ['dermatology', hint(/\brash\b|acne|eczema|itch|\bskin\b|hair loss|\bmoles?\b|\bpeau\b|d[ée]mangeaison/,
    '(ال)?طفح|حب الشباب|(ال)?اكزيما|(ال)?هرش|بهرش|جلد(ي|ه|ها)|الجلد|تساقط الشعر|حبوب في (وشي|وشه|وشها|الوش|جسمي|ضهري)')],
  ['orthopedics', hint(/\bknees?\b|back pain|shoulder|fracture|sprain|\bjoints?\b|broken? (my |his |her )?(arm|leg|wrist|ankle|bone)|genou|mal (au|de) dos|[ée]paule|entorse/,
    'ركبت(ي|ه|ها|يا)|الركبه|ضهر(ي|ه|ها)|(وجع|الم) (في )?الضهر|(ال)?كتف(ي|ه|ها)?|(ال)?كسر|مكسور(ه)?|التواء|الالتواء|(ال)?مفاصل(ي|ه|ها)?|(ال)?مفصل|(ال)?عضم(ي|ه|ها)?')],
  ['gynecology', hint(/\bperiods?\b|pregnan|menstrua|vaginal|\br[èe]gles\b|enceinte|grossesse/,
    '(ال)?دوره (ال)?شهريه|البريود|حامل|الحمل|متابعه حمل')],
  ['cardiology', hint(/palpitation|\bheart\b|blood pressure|\bc[oœ]ur\b|tension art/,
    'قلب(ي|ه|ها)|القلب|(ال)?خفقان|ضغط الدم|ضغط(ي|ه|ها)|الضغط (عالي|واطي|مرتفع|منخفض)')],
  ['urology', hint(/urin|kidney stone|prostate|\bpee(ing)?\b|\breins?\b|calcul r/,
    '(ال)?بول|(ال)?تبول|(ال)?حصوه|حصاوي|الكلي|(ال)?بروستاتا')],
  ['neurology', hint(/migraine|headache|numbness|tingling|mal de t[êe]te/, '(ال)?صداع|(ال)?تنميل')],
  ['psychiatry', hint(/anxiety|anxious|depress|panic|insomnia|can'?t sleep|anxi[ée]t|d[ée]prim|insomnie/,
    '(ال)?اكتئاب|مكتئب(ه)?|(ال)?قلق|قلقان(ه)?|(ال)?توتر|متوتر(ه)?|نوبات هلع|(ال)?ارق|مش (عارف|عارفه|قادر|قادره) (ا)?نام')],
  ['internal', hint(/diabet|stomach|diarrh|vomit|thyroid|heartburn|constipat|\bsugar\b|estomac|vomi/,
    'السكر|سكر(ي|ه|ها)|(ال)?معده|معدت(ي|ه|ها)|(ال)?بطن(ي|ه|ها)?|(ال)?اسهال|(ال)?ترجيع|برجع|(ال)?غده|(ال)?حموضه|(ال)?امساك')],
  ['general', hint(/fever|cough|\bcold\b|\bflu\b|fi[èe]vre|toux|grippe|rhume/,
    '(ال)?سخونيه|سخن(ه)?|(ال)?حراره|(ال)?كحه|بكح|(ال)?برد|(ال)?انفلونزا')],
];

export const triage = (raw: string): Triage => {
  const text = fold(raw);
  return {
    urgent: RED_FLAGS.some((re) => re.test(text)),
    specialty: HINTS.find(([, re]) => re.test(text))?.[0] ?? null,
  };
};

/**
 * Does this text read like a prescription: an amount of medicine, a counted tablet, or how often to take
 * something? The health assistant's instructions forbid it; this check enforces it, so such a reply never
 * reaches a patient. False alarms are accepted (the app then shows its own wording).
 * shortcut: it does not know medicine names, so "take paracetamol" with no dose passes; add a names list if that shows up.
 */
export const prescribes = (raw: string): boolean => {
  const t = fold(raw).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  return (
    // an amount: 500 mg, 5 ml, ٥٠٠ مجم
    /\d\s?(mg|mcg|µg|ml|iu)\b|\d\s?(مجم|ملجم|ملغ|مللي|ملي|مل(?![ء-ي]))/.test(t) ||
    // a counted tablet, capsule, spoon or drop
    /(\d|\bone|\btwo|\bhalf|\bun|\bdeux|\bdemi)[ -]?(an? )?(tablets?|capsules?|pills?|spoons?|teaspoons?|drops?|comprim[ée]s?|g[ée]lules?|cuill[èe]res?|gouttes?)\b/.test(t) ||
    /قرصين|حبايتين|كبسولتين|معلقتين|نقطتين|(قرص|حبايه|كبسوله|معلقه|نقط(ه)?) (واحد|واحده|كل|قبل|بعد)|\d\s?(اقراص|قرص|حبايات|حبوب|كبسولات|معالق|نقط)/.test(t) ||
    // how often: twice a day, 3 times daily, every 8 hours, 3 fois par jour, مرتين في اليوم, كل 8 ساعات
    /\b(once|twice|(\d|three|four) times) (a|per) day|\b(once|twice|(\d|three|four) times) daily|every \d+ (hours|hrs)|\d fois par jour|toutes les \d+ heures/.test(t) ||
    /(مره|مرتين|مرات) (في|ف) اليوم|(مره|مرتين|مرات) يوميا|كل \d+ ساع/.test(t)
  );
};

/** A whole chat (the patient's messages, oldest first): the last one decides urgency; the kind of doctor may come from earlier ones. */
/** The message talks about fever (then the assistant asks about its danger signs). */
export const mentionsFever = (raw: string): boolean => /fever|temperature|\bhot\b|fi[eè]vre|سخون|سخن|حرار|حمي/.test(fold(raw));

export const triageChat = (mine: string[]): Triage => {
  const last = triage(mine[mine.length - 1] ?? '');
  return { urgent: last.urgent, specialty: last.specialty ?? triage(mine.join(' . ')).specialty };
};
