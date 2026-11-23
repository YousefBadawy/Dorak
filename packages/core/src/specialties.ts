import type { Reason } from './types';

/**
 * Doctor specialties and what patients usually come in for.
 * A doctor's specialty is still free text in the database; `specialtyOf` maps it to one of these
 * (English or Arabic, any wording), so old records keep working. `icon` is an icon name the apps know.
 */
export interface Complaint { id: string; en: string; ar: string; icon: string; reason: Reason }
export interface Specialty { id: SpecialtyId; en: string; ar: string; icon: string; match: RegExp; complaints: Complaint[] }
export type SpecialtyId =
  | 'general' | 'pediatrics' | 'dentistry' | 'ent' | 'orthopedics' | 'dermatology' | 'ophthalmology'
  | 'cardiology' | 'gynecology' | 'internal' | 'neurology' | 'urology' | 'psychiatry';

const c = (id: string, en: string, ar: string, icon: string, reason: Reason): Complaint => ({ id, en, ar, icon, reason });

/** Shared at the end of every list. */
const COMMON: Complaint[] = [
  c('checkup', 'Checkup', 'كشف دوري', 'stetho', 'followup'),
  c('followup', 'Follow-up', 'متابعة', 'refresh', 'followup'),
  c('results', 'Test results', 'نتيجة تحاليل أو أشعة', 'flask', 'results'),
];

const GENERAL: Complaint[] = [
  c('fever', 'Fever', 'حرارة', 'thermo', 'new'),
  c('cold', 'Cough / cold', 'كحة وبرد', 'virus', 'new'),
  c('pain', 'Pain', 'ألم', 'bandaid', 'new'),
  c('stomach', 'Stomach', 'معدة وبطن', 'food', 'new'),
  c('skin', 'Skin / rash', 'جلد وحساسية', 'sparkle', 'new'),
  ...COMMON,
  c('procedure', 'Dressing / injection', 'غيار أو حقنة', 'syringe', 'procedure'),
];

export const SPECIALTIES: Specialty[] = [
  { id: 'general', en: 'General practice', ar: 'ممارس عام', icon: 'stetho', match: /general|family|gp\b|ممارس|عام|أسرة/i, complaints: GENERAL },
  { id: 'pediatrics', en: 'Pediatrics', ar: 'أطفال', icon: 'baby', match: /pedia|paedia|child|kids|أطفال|اطفال/i, complaints: [
    c('fever', 'Fever', 'حرارة', 'thermo', 'new'),
    c('cold', 'Cough / cold', 'كحة وبرد', 'virus', 'new'),
    c('stomach', 'Stomach / diarrhea', 'معدة وإسهال', 'food', 'new'),
    c('skin', 'Rash', 'طفح جلدي', 'sparkle', 'new'),
    c('growth', 'Growth / feeding', 'نمو ورضاعة', 'scale', 'followup'),
    c('vaccine', 'Vaccination', 'تطعيم', 'syringe', 'procedure'),
    ...COMMON,
  ] },
  { id: 'dentistry', en: 'Dentistry', ar: 'أسنان', icon: 'tooth', match: /dent|teeth|tooth|orthodont|أسنان|اسنان|سنان/i, complaints: [
    c('toothache', 'Toothache', 'ألم في السنان', 'tooth', 'new'),
    c('gums', 'Bleeding gums', 'نزيف اللثة', 'drop', 'new'),
    c('cleaning', 'Cleaning', 'تنظيف', 'sparkle', 'procedure'),
    c('filling', 'Filling', 'حشو', 'tooth', 'procedure'),
    c('extraction', 'Extraction', 'خلع', 'bandaid', 'procedure'),
    c('braces', 'Braces', 'تقويم', 'refresh', 'followup'),
    ...COMMON,
  ] },
  { id: 'ent', en: 'Ear, nose & throat', ar: 'أنف وأذن وحنجرة', icon: 'ear', match: /\bent\b|ear|nose|throat|otolaryng|أنف|انف|أذن|اذن|حنجرة/i, complaints: [
    c('earache', 'Ear pain', 'ألم في الودن', 'ear', 'new'),
    c('hearing', 'Hearing loss', 'ضعف السمع', 'ear', 'new'),
    c('throat', 'Sore throat', 'التهاب الزور', 'virus', 'new'),
    c('sinus', 'Blocked nose / sinus', 'زكام وجيوب أنفية', 'wind', 'new'),
    c('nosebleed', 'Nosebleed', 'نزيف من الأنف', 'drop', 'new'),
    c('dizzy', 'Dizziness', 'دوخة', 'alert', 'new'),
    ...COMMON,
  ] },
  { id: 'orthopedics', en: 'Orthopedics (bones & spine)', ar: 'عظام وعمود فقري', icon: 'bone', match: /ortho|bone|spine|joint|عظام|فقري|مفاصل/i, complaints: [
    c('back', 'Back / spine pain', 'ألم الظهر والعمود الفقري', 'bone', 'new'),
    c('neck', 'Neck pain', 'ألم الرقبة', 'bone', 'new'),
    c('knee', 'Knee / joint pain', 'ألم الركبة والمفاصل', 'bone', 'new'),
    c('injury', 'Injury / fracture', 'إصابة أو كسر', 'bandaid', 'new'),
    c('sport', 'Sports injury', 'إصابة رياضية', 'walk', 'new'),
    c('cast', 'Cast / dressing', 'جبس أو غيار', 'syringe', 'procedure'),
    ...COMMON,
  ] },
  { id: 'dermatology', en: 'Dermatology (skin)', ar: 'جلدية', icon: 'sparkle', match: /derm|skin|جلد/i, complaints: [
    c('rash', 'Rash / itching', 'طفح وحكة', 'sparkle', 'new'),
    c('acne', 'Acne', 'حب الشباب', 'sparkle', 'new'),
    c('hair', 'Hair loss', 'تساقط الشعر', 'sparkle', 'new'),
    c('mole', 'Mole check', 'فحص شامة', 'eye', 'new'),
    c('allergy', 'Allergy', 'حساسية', 'alert', 'new'),
    c('session', 'Session / procedure', 'جلسة', 'syringe', 'procedure'),
    ...COMMON,
  ] },
  { id: 'ophthalmology', en: 'Ophthalmology (eyes)', ar: 'عيون', icon: 'eye', match: /ophth|eye|vision|عيون|عين|رمد/i, complaints: [
    c('blurry', 'Blurry vision', 'زغللة', 'eye', 'new'),
    c('redeye', 'Red / itchy eye', 'احمرار أو حكة', 'eye', 'new'),
    c('eyepain', 'Eye pain', 'ألم في العين', 'eye', 'new'),
    c('glasses', 'Glasses check', 'كشف نظارة', 'eye', 'followup'),
    ...COMMON,
  ] },
  { id: 'cardiology', en: 'Cardiology (heart)', ar: 'قلب', icon: 'heart', match: /cardi|heart|قلب/i, complaints: [
    c('chest', 'Chest pain', 'ألم في الصدر', 'heart', 'new'),
    c('palpitations', 'Palpitations', 'خفقان', 'heartbeat', 'new'),
    c('bp', 'Blood pressure', 'ضغط الدم', 'heartbeat', 'followup'),
    c('breath', 'Short of breath', 'ضيق تنفس', 'wind', 'new'),
    c('ecg', 'ECG / echo', 'رسم قلب أو إيكو', 'pulse', 'procedure'),
    ...COMMON,
  ] },
  { id: 'gynecology', en: 'Obstetrics & gynecology', ar: 'نسا وتوليد', icon: 'family', match: /gyn|obst|women|نسا|توليد/i, complaints: [
    c('pregnancy', 'Pregnancy follow-up', 'متابعة حمل', 'baby', 'followup'),
    c('period', 'Period problems', 'مشاكل الدورة', 'drop', 'new'),
    c('pelvic', 'Pain', 'ألم', 'bandaid', 'new'),
    c('scan', 'Ultrasound', 'سونار', 'eye', 'procedure'),
    ...COMMON,
  ] },
  { id: 'internal', en: 'Internal medicine', ar: 'باطنة', icon: 'stetho', match: /internal|باطن/i, complaints: [
    c('stomach', 'Stomach', 'معدة وبطن', 'food', 'new'),
    c('fever', 'Fever', 'حرارة', 'thermo', 'new'),
    c('sugar', 'Diabetes', 'سكر', 'drop', 'followup'),
    c('bp', 'Blood pressure', 'ضغط الدم', 'heartbeat', 'followup'),
    c('tired', 'Tiredness', 'إرهاق', 'moon', 'new'),
    ...COMMON,
  ] },
  { id: 'neurology', en: 'Neurology', ar: 'مخ وأعصاب', icon: 'brain', match: /neuro|brain|nerve|مخ|أعصاب|اعصاب/i, complaints: [
    c('headache', 'Headache', 'صداع', 'brain', 'new'),
    c('numb', 'Numbness / tingling', 'تنميل', 'bandaid', 'new'),
    c('dizzy', 'Dizziness', 'دوخة', 'alert', 'new'),
    c('backnerve', 'Back / nerve pain', 'ألم أعصاب الظهر', 'bone', 'new'),
    c('seizure', 'Seizures', 'تشنجات', 'zap', 'new'),
    ...COMMON,
  ] },
  { id: 'urology', en: 'Urology', ar: 'مسالك بولية', icon: 'drop', match: /urolog|kidney|مسالك|كلى/i, complaints: [
    c('urine', 'Urination problems', 'مشاكل في التبول', 'drop', 'new'),
    c('kidney', 'Kidney pain / stones', 'ألم الكلى أو حصوة', 'bandaid', 'new'),
    ...COMMON,
  ] },
  { id: 'psychiatry', en: 'Psychiatry', ar: 'نفسية', icon: 'brain', match: /psych|mental|نفس/i, complaints: [
    c('anxiety', 'Anxiety', 'قلق', 'brain', 'new'),
    c('mood', 'Low mood', 'اكتئاب', 'moon', 'new'),
    c('sleep', 'Sleep problems', 'مشاكل النوم', 'moon', 'new'),
    c('followup', 'Follow-up', 'متابعة', 'refresh', 'followup'),
  ] },
];

const BY_ID = new Map(SPECIALTIES.map((s) => [s.id, s]));
const GENERAL_SPEC = BY_ID.get('general')!;

/** The specialty a free-text label means. Unknown or empty text counts as general practice. */
export const specialtyOf = (text: string | undefined | null): Specialty => {
  const t = (text ?? '').trim();
  if (!t) return GENERAL_SPEC;
  // the more specific specialties first, general practice last
  return SPECIALTIES.find((s) => s.id !== 'general' && s.match.test(t)) ?? GENERAL_SPEC;
};

/** What patients of this doctor usually come in for, in the order to show them. */
export const complaintsFor = (specialtyText: string | undefined | null): Complaint[] => specialtyOf(specialtyText).complaints;

/** Every complaint any specialty uses, for reading old bookings back. */
export const ALL_COMPLAINTS: Complaint[] = [...new Map(SPECIALTIES.flatMap((s) => s.complaints).map((x) => [x.id, x])).values()];
