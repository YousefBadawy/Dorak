import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ClinicState, Command, FamilyMember, Paper, Profile, Reason, SpecialtyId, VisitSize } from '@dorak/core';
import type { Backend, Connection, SendResult } from './backend';
import type { Lang } from './i18n';

export const BackendContext = createContext<Backend | null>(null);

export const useBackend = (): Backend => {
  const b = useContext(BackendContext);
  if (!b) throw new Error('BackendContext missing');
  return b;
};

/** The live clinic state; re-renders on every change from any surface. */
export const useClinic = (): ClinicState | null => {
  const b = useBackend();
  return useSyncExternalStore(b.subscribe, b.get, b.get);
};

/** The server link plus the device's own network state. Local demo backends are always live. */
export const useConnection = (): Connection => {
  const b = useContext(BackendContext);
  const get = () => b?.connection?.() ?? 'live';
  const link = useSyncExternalStore(b?.subscribe ?? noSub, get, get);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  return online ? link : 'offline';
};
const subscribeOnline = (fn: () => void) => {
  addEventListener('online', fn);
  addEventListener('offline', fn);
  return () => {
    removeEventListener('online', fn);
    removeEventListener('offline', fn);
  };
};

const noSub = () => () => {};
const noState = () => null;
/** Like useClinic, but returns null instead of failing when there is no clinic backend (public pages). */
export const useOptionalClinic = (): ClinicState | null => {
  const b = useContext(BackendContext);
  return useSyncExternalStore(b?.subscribe ?? noSub, b?.get ?? noState, b?.get ?? noState);
};

/** A clock that ticks so estimates and timers stay fresh. */
export const useNow = (everyMs = 10_000): number => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
};

/**
 * The signed-in patient's own profile and how to change it. In the offline demo it is a patient
 * in the clinic state changed by engine commands; with a server it comes from /api/me.
 */
/** One change to the patient's medicines: add, edit, remove, or log a dose (null status undoes it). */
export type MedOp =
  | { type: 'add'; med: { name: string; dose: string; form: string; times: string[]; forName?: string; active: boolean } }
  | { type: 'edit'; id: string; patch: Partial<{ name: string; dose: string; form: string; times: string[]; forName: string; active: boolean }> }
  | { type: 'remove'; id: string }
  | { type: 'dose'; id: string; slot: string; status: 'taken' | 'skipped' | null };

/** The health assistant (symptoms chat). `ask` rejects with an ApiError when it can't answer. */
export interface AssistantApi {
  /** The patient is a child (under 16): the assistant starts on "My child". */
  child?: boolean;
  ask: (turns: { role: 'user' | 'assistant'; text: string }[], lang: Lang) => Promise<{ reply: string | null; urgent: boolean; specialty: SpecialtyId | null }>;
  /** The patient's OK to send their messages to the AI provider. Absent in the offline demo, where built-in rules answer on the phone. */
  consent?: { given: boolean; give: () => Promise<SendResult> };
  /** Flag a model's answer as wrong or offensive (with the message it replied to). Absent in the offline demo: its answers are fixed text. */
  report?: (question: string, answer: string) => Promise<SendResult>;
  /** The AI's guess of the visit's size from the patient's note; present only once they agreed to the AI (null: no answer). */
  visitSize?: (note: string, reason: Reason, specialty: string) => Promise<VisitSize | null>;
}

export interface MeApi {
  me: Profile | null;
  assistant: AssistantApi;
  update: (patch: Partial<Omit<Profile, 'id' | 'phone' | 'family' | 'papers' | 'visits' | 'reminders'>>) => Promise<SendResult>;
  /** Medicines and dose logs (their own server tables); reschedules the phone's dose alerts. */
  medicine: (op: MedOp) => Promise<SendResult>;
  addFamily: (member: Omit<FamilyMember, 'id'>) => Promise<SendResult>;
  /** The patient's own papers with a photo or PDF (signed-in app only). */
  papers?: {
    add: (paper: Omit<Paper, 'id' | 'file'>, file: Blob) => Promise<SendResult>;
    link: (id: string) => Promise<string | null>;
    remove: (id: string) => Promise<SendResult>;
  };
  /** Account screens (sign out, delete) exist only with a server. */
  /** `roleSwitch`: the buttons that open this account's other apps (staff and admins who also book as patients). */
  account?: { logout: () => Promise<void>; deleteAccount: () => Promise<SendResult>; roleSwitch?: ReactNode };
}
export const MeContext = createContext<MeApi | null>(null);
export const useMe = (): MeApi => {
  const m = useContext(MeContext);
  if (!m) throw new Error('MeContext missing');
  return m;
};

const ERRORS: Record<string, string> = {
  range_full: 'That time range just filled up. Please pick another one.',
  already_booked: 'This person already has a visit that evening. Open My turn to see it.',
  too_many_bookings: 'You already have four visits booked that evening.',
  dose_not_yet: 'You can mark this dose once its time comes.',
  file_type: 'Choose a photo (JPEG, PNG or WebP) or a PDF.',
  file_required: 'Choose a photo or a PDF first.',
  storage_full: 'Your papers are full. Remove some old ones first.',
  FST_ERR_CTP_BODY_TOO_LARGE: 'That file is too big. The limit is 8 MB.',
  doctor_not_in: 'The doctor hasn’t arrived yet. Tap “I’m at the clinic” on the doctor app first.',
  not_here: 'This patient isn’t at the clinic, so there is no payment to record.',
  nobody_checked_in: 'No one is checked in yet. Check patients in as they arrive.',
  no_pushes_left: 'Both push-backs are used for this visit.',
  already_last: 'Already last in line.',
  doctor_already_in: 'The doctor is already in.',
  cannot_cancel: 'This visit can’t be cancelled now.',
  cannot_move: 'This visit can’t be moved now.',
  no_deposit: 'There’s no deposit to confirm on this visit.',
  already_offered: 'This patient was already asked. Wait for their answer.',
  too_soon: 'That time is too close to offer now.',
  forbidden: 'You don’t have access to do that.',
  network: 'No connection. Check your internet and try again.',
  unauthorized: 'Please sign in again.',
  day_closed: 'That day is over.',
  day_out_of_range: 'Bookings open up to two weeks ahead.',
  busy_try_again: 'The clinic is busy. Please try again.',
  invalid: 'Please check what you entered.',
  invalid_phone: 'Please enter a valid mobile number.',
  wrong_code: 'That code isn’t right. Please try again.',
  code_expired: 'That code has expired. Ask for a new one.',
  too_many_attempts: 'Too many tries. Ask for a new code.',
  too_many_codes: 'Too many codes requested. Please wait a few minutes.',
  rate_limited: 'Too many requests. Please wait a moment.',
  otp_unavailable: 'We can’t send codes right now. Please try again later.',
  already_requested: 'Your request is already with us.',
  already_decided: 'This request was already handled.',
  phone_not_id: 'That is a phone number. Pick the number from the list instead.',
  number_in_use: 'Another clinic already uses this number.',
  whatsapp_not_connected: 'WhatsApp isn’t connected on the server.',
};
const ERRORS_AR: Record<string, string> = {
  range_full: 'الفترة دي لسه اتملت. اختار فترة تانية.',
  already_booked: 'الشخص ده عنده كشف محجوز في نفس اليوم. افتح «دوري» عشان تشوفه.',
  too_many_bookings: 'إنت حاجز أربع كشوفات في نفس اليوم.',
  dose_not_yet: 'تقدر تعلّم الجرعة دي لما ييجي ميعادها.',
  file_type: 'اختار صورة (JPEG أو PNG أو WebP) أو ملف PDF.',
  file_required: 'اختار صورة أو ملف PDF الأول.',
  storage_full: 'مساحة ملفاتك اتملت. امسح شوية ملفات قديمة الأول.',
  FST_ERR_CTP_BODY_TOO_LARGE: 'الملف كبير. الحد ٨ ميجا.',
  doctor_not_in: 'الدكتور لسه موصلش.',
  not_here: 'المريض ده مش في العيادة، فمفيش دفع يتسجّل.',
  nobody_checked_in: 'مفيش حد متسجل لسه. سجّل المرضى أول ما يوصلوا.',
  no_pushes_left: 'استخدمت مرات التأجيل الاتنين للكشف ده.',
  already_last: 'إنت أصلاً آخر واحد في الدور.',
  doctor_already_in: 'الدكتور موجود بالفعل.',
  cannot_cancel: 'مينفعش تلغي الكشف دلوقتي.',
  cannot_move: 'مينفعش ننقل الكشف ده دلوقتي.',
  no_deposit: 'مفيش مقدم مطلوب على الكشف ده.',
  already_offered: 'المريض ده اتسأل خلاص. استنى رده.',
  too_soon: 'الميعاد ده قرّب أوي.',
  forbidden: 'مش مسموح لك تعمل ده.',
  network: 'مفيش اتصال. اتأكد من النت وحاول تاني.',
  unauthorized: 'سجّل دخولك تاني.',
  day_closed: 'اليوم ده خلص.',
  day_out_of_range: 'الحجز متاح لحد أسبوعين قدام.',
  busy_try_again: 'العيادة مشغولة. حاول تاني.',
  invalid: 'راجع البيانات اللي كتبتها.',
  invalid_phone: 'اكتب رقم موبايل صحيح.',
  wrong_code: 'الكود غلط. حاول تاني.',
  code_expired: 'الكود انتهى. اطلب كود جديد.',
  too_many_attempts: 'محاولات كتير. اطلب كود جديد.',
  too_many_codes: 'طلبت أكواد كتير. استنى كام دقيقة.',
  rate_limited: 'طلبات كتير. استنى شوية.',
  otp_unavailable: 'مش قادرين نبعت أكواد دلوقتي. حاول بعدين.',
  already_requested: 'طلبك وصلنا بالفعل.',
};
/** A friendly message for an API error code, in the screen's language. */
export const errorText = (code?: string, lang: Lang = 'en') =>
  !code ? '' : lang === 'ar' ? ERRORS_AR[code] ?? 'حصلت مشكلة. حاول تاني.' : ERRORS[code] ?? 'Something went wrong. Please try again.';

/** Send a command and surface a friendly message when it fails. */
export const useCommand = (lang: Lang = 'en') => {
  const b = useBackend();
  const [flash, setFlash] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 3200);
    return () => clearTimeout(t);
  }, [flash]);
  const send = async (cmd: Command, okText?: string): Promise<SendResult> => {
    const r = await b.send(cmd);
    if (!r.ok) setFlash({ text: errorText(r.error, lang), tone: 'warn' });
    else if (okText) setFlash({ text: okText, tone: 'ok' });
    return r;
  };
  return { send, flash, setFlash };
};
