// Shared domain types for every Dorak surface (patient app, WhatsApp, desk, doctor, live link).

export type Reason = 'new' | 'followup' | 'results' | 'procedure' | 'urgent';

export const REASONS: Record<Reason, { label: string; labelAr: string; hint: string; defaultMin: number }> = {
  new: { label: 'New problem', labelAr: 'كشف جديد', hint: 'First visit for this problem', defaultMin: 15 },
  followup: { label: 'Follow-up', labelAr: 'متابعة', hint: 'Checking on a known problem', defaultMin: 8 },
  results: { label: 'Results review', labelAr: 'مراجعة تحاليل', hint: 'Lab results or X-ray to show', defaultMin: 6 },
  procedure: { label: 'Procedure', labelAr: 'إجراء', hint: 'Vaccine, dressing, small procedure', defaultMin: 20 },
  urgent: { label: 'Urgent', labelAr: 'حالة طارئة', hint: 'Needs to be seen first', defaultMin: 12 },
};

export type EntryStatus =
  | 'booked' // has a booking, not heard from yet
  | 'coming' // answered "on my way"
  | 'here_claimed' // told us "I'm here" (app or WhatsApp); waiting for the secretary to confirm
  | 'checked_in' // secretary confirmed they are in the waiting room
  | 'with_doctor'
  | 'done'
  | 'no_show'
  | 'cancelled';

export type Source = 'app' | 'whatsapp' | 'walkin' | 'desk';
export type Actor = 'patient' | 'whatsapp' | 'desk' | 'doctor' | 'system';

export interface FamilyMember {
  id: string;
  name: string;
  relation: string;
  birthYear?: number;
  allergies?: string[];
  conditions?: string[];
}

export interface Paper {
  id: string;
  kind: 'prescription' | 'lab' | 'imaging' | 'report' | 'other';
  title: string;
  date: string; // ISO date
  forName: string;
  /** A photo or PDF the patient attached (fetched separately, with a short-lived link). */
  file?: 'image' | 'pdf';
}

export interface VisitRecord {
  id: string;
  date: string;
  doctor: string;
  forName: string;
  reason: Reason;
  note?: string;
  waitedMin?: number;
  durationMin?: number;
}

export interface Profile {
  id: string;
  name: string;
  phone: string;
  birthYear?: number;
  sex?: 'female' | 'male';
  bloodType?: string;
  allergies: string[];
  conditions: string[];
  medications: string[];
  emergencyContact?: string;
  family: FamilyMember[];
  papers: Paper[];
  visits: VisitRecord[];
  /** Server only: visits missed at this clinic in the past year. */
  misses?: number;
  /** Home readings the patient logs (blood pressure, sugar, ...), newest last. */
  vitals?: VitalReading[];
  /** Daily medicine reminders. */
  reminders?: MedReminder[];
}

export type VitalKind = 'bp' | 'pulse' | 'temp' | 'sugar' | 'weight' | 'spo2';
export interface VitalReading {
  id: string;
  kind: VitalKind;
  /** bp: systolic; pulse bpm; temp °C; sugar mg/dL; weight kg; spo2 %. */
  value: number;
  /** bp: diastolic. */
  value2?: number;
  at: number; // epoch ms
  forName?: string;
}

export interface MedReminder {
  id: string;
  name: string;
  dose: string;
  /** Local clock times, "HH:MM". */
  times: string[];
  forName?: string;
  /** Doses marked taken, as "YYYY-MM-DDTHH:MM" keys (latest 60). */
  taken: string[];
  /** Doses the patient chose to skip, same keys. */
  skipped?: string[];
  /** tablet, capsule, inhaler, liquid, injection or drops (see MED_FORMS). */
  form?: string;
  active: boolean;
  /** A daily measurement to log instead of a medicine (e.g. blood pressure every morning). */
  vital?: VitalKind;
  /** Set when a doctor sent this as part of a home plan: who, which clinic, and the dates it runs. */
  by?: string;
  byClinic?: string;
  from?: string; // YYYY-MM-DD
  until?: string; // YYYY-MM-DD, last day
  sentAt?: number; // epoch ms the doctor sent it; earlier doses that day don't count
}

/** Where the visit happens. Video visits wait in the same line; the call opens when it's their turn. */
export type VisitMode = 'clinic' | 'video';

export interface Entry {
  id: string;
  token: number;
  patientId: string;
  name: string; // person being seen (patient or family member)
  phone: string;
  source: Source;
  rangeId: string;
  reason: Reason;
  note: string;
  expectedMin: number;
  status: EntryStatus;
  pushes: number;
  lateMoves: number;
  urgent: boolean;
  asked: { check?: boolean; next?: boolean; /** was offered another time once */ offer?: boolean };
  /** Another time held for this patient until they answer or `until` passes; nobody else can take it meanwhile. */
  offer?: { rangeId: string; until: number };
  /** Asked for because of missed visits. `until`: the time is released then, unless they say it was sent. `paid`: the desk confirmed it. */
  deposit?: { amount: number; payTo: string; until?: number; paid?: boolean };
  /** Asked to hear when an earlier time the same day opens up. */
  wantsEarlier?: boolean;
  liveCode: string;
  mode?: VisitMode;
  /** EGP the desk recorded for this visit (0 = free); unset means nothing was recorded. */
  paid?: number;
  times: { booked: number; checkedIn?: number; called?: number; finished?: number };
}

export interface Range {
  id: string;
  label: string;
  start: number; // epoch ms
  end: number;
}

export interface Settings {
  lateRuleMin: number; // grace before the late rule applies
  checkAheadMin: number; // when to send the "will you make it?" check
  maxPushBacks: number;
  bufferMinPerHour: number; // minutes per hour never sold, kept for lateness and urgent cases
  bufferPct: number; // safety margin added to estimates, as a fraction (0.1 = 10%)
  checkInBy: 'secretary' | 'secretary_or_patient';
  learnDurations: boolean;
  avgByReason: Record<Reason, number>;
  /** 80th-percentile visit per reason, once the clinic has enough real cases: widens the late end of the estimates. */
  highByReason?: Partial<Record<Reason, number>>;
  timeZone: string;
  room: string;
  floor?: string; // e.g. "Floor 2"; shown with the room
}

export interface Doctor {
  id: string;
  name: string;
  specialty: string;
  fee: number;
  phone: string;
  rating: number;
  reviews: number;
  years: number;
  credentials: string;
  /** Portrait: an https URL, or a file shipped with the app under /doctors/. */
  photo?: string;
  /** The clinic's Google review link; every patient gets it after a visit, whatever stars they give. */
  reviewUrl?: string;
  /** On when set: patients who keep missing visits here send this first. Goes to staff only; a patient sees it on their own visit. */
  deposit?: { amount: number; payTo: string };
}

export interface Clinic {
  id: string;
  name: string;
  area: string;
  address: string;
  deskPhone: string;
  /** Where the clinic is, for the patient's map. Optional: older clinics have none until an admin sets it. */
  lat?: number;
  lng?: number;
}

export interface Button {
  id: string;
  title: string;
}

export interface Message {
  id: string;
  at: number;
  phone: string;
  name: string;
  direction: 'in' | 'out';
  channel: 'whatsapp' | 'app';
  text: string;
  buttons?: Button[];
  entryId?: string;
  by: 'patient' | 'assistant' | 'desk' | 'system';
  read?: boolean;
}

export type AlertKind = 'deposit' | 'doctor_call' | 'arrival' | 'late' | 'next_absent' | 'urgent' | 'info' | 'human';

export interface DeskAlert {
  id: string;
  at: number;
  kind: AlertKind;
  text: string;
  entryId?: string;
  open: boolean;
}

export type ChatLang = 'en' | 'ar';

export interface Conversation {
  step: 'idle' | 'name' | 'reason' | 'note' | 'day' | 'range';
  /**
   * The language this number picked when its WhatsApp chat started. Every message to it uses it; English until picked.
   * shortcut: kept with the evening, so a number is asked again on another day; store it on the patient when that annoys.
   */
  lang?: ChatLang;
  /** What they wrote before we asked the language; answered once they pick. Set means the question is open. */
  pending?: string;
  /** The booking chat went on with this day's evening; the server sends this number's messages there. */
  movedTo?: string;
  /** The patient asked for the secretary: the assistant stays quiet in this chat until then (ms) and the desk answers. */
  humanUntil?: number;
  name?: string;
  reason?: Reason;
  note?: string;
  updatedAt: number;
}

export interface DoctorStatus {
  status: 'not_arrived' | 'late' | 'in' | 'done';
  lateMin: number;
  arrivedAt?: number;
}

export interface ClinicState {
  version: number;
  seq: number;
  /** Secret per evening, set by the server, so live codes are unguessable and unique. Never sent to patients. */
  salt?: string;
  clinic: Clinic;
  doctor: Doctor;
  settings: Settings;
  ranges: Range[];
  doctorStatus: DoctorStatus;
  entries: Record<string, Entry>;
  order: string[]; // waiting line, front first
  nowId: string | null;
  nextToken: number;
  seen: number;
  patients: Record<string, Profile>;
  messages: Message[];
  alerts: DeskAlert[];
  convos: Record<string, Conversation>;
  log: { at: number; text: string }[];
}

export interface Notice {
  phone: string;
  name: string;
  entryId?: string;
  text: string;
  buttons?: Button[];
  channel: 'whatsapp' | 'app';
}

export type Command =
  | { type: 'book'; patientId?: string; name?: string; phone?: string; forName?: string; rangeId: string; reason: Reason; note?: string; source: Source; mode?: VisitMode; /** set by the server only (the AI's estimate) */ expectedMin?: number }
  | { type: 'cancel'; entryId: string }
  | { type: 'walkIn'; name: string; phone?: string; reason: Reason; note?: string }
  | { type: 'urgent'; name: string; phone?: string; note?: string }
  | { type: 'claimHere'; entryId: string; via: 'app' | 'whatsapp' }
  | { type: 'checkIn'; entryId: string }
  | { type: 'coming'; entryId: string }
  | { type: 'pushBack'; entryId: string }
  /** Ask a patient to move to another time the same day; the spot is held while they answer. */
  | { type: 'offerRange'; entryId: string; rangeId: string }
  | { type: 'answerOffer'; entryId: string; take: boolean }
  | { type: 'wantEarlier'; entryId: string; on: boolean }
  /** The patient says they sent the deposit; only the desk confirms it arrived. */
  | { type: 'depositSent'; entryId: string }
  | { type: 'depositReceived'; entryId: string }
  | { type: 'doctorArrived' }
  | { type: 'doctorLate'; minutes: number }
  | { type: 'callNext'; by: 'desk' | 'doctor' }
  | { type: 'finishVisit'; by: 'desk' | 'doctor' }
  | { type: 'callDesk'; text?: string }
  | { type: 'resolveAlert'; alertId: string }
  | { type: 'nudge'; entryId: string }
  | { type: 'markNoShow'; entryId: string }
  | { type: 'setPaid'; entryId: string; amount: number }
  /** The server, the day after: nothing stays open on a finished evening. */
  | { type: 'closeDay' }
  | { type: 'setReason'; entryId: string; reason: Reason; expectedMin?: number; note?: string }
  | { type: 'updateProfile'; patientId: string; patch: Partial<Omit<Profile, 'id' | 'visits' | 'papers'>> }
  | { type: 'addFamily'; patientId: string; member: Omit<FamilyMember, 'id'> }
  | {
      type: 'inbound'; phone: string; text: string; buttonId?: string; name?: string; intent?: Intent;
      /** Server only: the day of the evening this runs on, the clinic's current day, and the days open for booking. */
      calendar?: { day: string; today: string; open: string[] };
      /** Server only: a booking chat arriving from another day's evening, ready for its time question. */
      resume?: Conversation;
    }
  | { type: 'deskReply'; phone: string; text: string }
  | { type: 'markRead'; phone: string }
  | { type: 'updateSettings'; patch: Partial<Settings> }
  | { type: 'tick' };

export type Intent = 'human' | 'arrived' | 'coming' | 'late' | 'pushBack' | 'cancel' | 'status' | 'book' | 'greeting' | 'unknown';

export interface Result {
  state: ClinicState;
  notices: Notice[];
  ok: boolean;
  error?: string;
  entryId?: string;
  /** The patient picked another day in the booking chat: the server carries the chat on to that day's evening. */
  forward?: { day: string; convo: Conversation };
}
