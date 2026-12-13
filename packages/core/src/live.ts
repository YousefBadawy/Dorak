import { slotAhead, waitFor } from './estimate';
import type { ClinicState, EntryStatus } from './types';

/** waiting (white), next (orange #FF9500), ready (green #34C759): the only three looks outside the app. */
export type LiveStage = 'waiting' | 'next' | 'ready';

/**
 * What the iOS Live Activity and the Android live notification show. The same fields on both
 * platforms and in the push payloads, so the widget never has to know queue rules.
 */
export interface LiveContent {
  ticket: number;
  position: number; // 1 = you are next in line; 0 = with the doctor
  patientsAhead: number;
  minutesLeft: number;
  etaEpoch: number; // ms; the widgets count down to it on their own
  leaveInMin: number | null; // null once the patient is on the way or at the clinic
  stage: LiveStage;
  step: 0 | 1 | 2; // checked in · waiting room · doctor (the 3 bars)
  doctorName: string;
  room: string;
  floor: string;
  clinicName: string;
  updatedAt: number;
}

const OVER: EntryStatus[] = ['done', 'cancelled', 'no_show'];

/** The patient is next when at most one person is ahead (the one with the doctor) or the line is theirs. */
export const stageOf = (status: EntryStatus, ahead: number): LiveStage =>
  status === 'with_doctor' ? 'ready' : ahead <= 1 ? 'next' : 'waiting';

/** Lock-screen content for one booking, or null when the visit is over (the activity should end). */
export const liveContent = (s: ClinicState, entryId: string, now: number, travelMin?: number): LiveContent | null => {
  const e = s.entries[entryId];
  if (!e || OVER.includes(e.status)) return null;
  const w = waitFor(s, entryId, now, travelMin);
  if (!w) return null;
  const stage = stageOf(e.status, w.ahead);
  return {
    ticket: e.token,
    position: e.status === 'with_doctor' ? 0 : w.ahead + 1,
    patientsAhead: w.ahead,
    minutesLeft: w.minutes,
    etaEpoch: now + w.minutes * 60_000,
    leaveInMin: e.status === 'booked' && !slotAhead(s, entryId, now) ? w.leaveInMin : null,
    stage,
    step: e.status === 'with_doctor' ? 2 : e.status === 'checked_in' ? 1 : 0,
    doctorName: s.doctor.name,
    room: s.settings.room,
    floor: s.settings.floor ?? '',
    clinicName: s.clinic.name,
    updatedAt: now,
  };
};

/**
 * Where the patient is in the visit, from the engine's own status (no second state machine):
 * booked (turn > 90 min away) → home → leave (time to leave) → way (on the way) → arrived (said "I'm here")
 * → room (waiting room) → next → inside (with the doctor) → after; plus the ended ones.
 */
export type Phase = 'booked' | 'home' | 'leave' | 'way' | 'arrived' | 'room' | 'next' | 'inside' | 'after' | 'cancelled' | 'no_show';
export const PHASES: Phase[] = ['booked', 'home', 'leave', 'way', 'arrived', 'room', 'next', 'inside', 'after', 'cancelled', 'no_show'];

export const journeyPhase = (s: ClinicState, entryId: string, now: number, travelMin?: number): Phase => {
  const e = s.entries[entryId];
  if (!e) return 'cancelled';
  switch (e.status) {
    case 'done': return 'after';
    case 'cancelled': return 'cancelled';
    case 'no_show': return 'no_show';
    case 'with_doctor': return 'inside';
    case 'here_claimed': return 'arrived';
    case 'coming': return 'way';
    default: break;
  }
  if (slotAhead(s, entryId, now) && e.status === 'booked') return 'booked';
  const w = waitFor(s, entryId, now, travelMin);
  if (e.status === 'checked_in') return w && w.ahead <= 1 ? 'next' : 'room';
  if (!w) return 'home';
  if (w.leaveInMin !== null && w.leaveInMin <= 0) return 'leave';
  return w.minutes > 90 ? 'booked' : 'home';
};

/** The patient's public live-queue link, as shown in WhatsApp and the app. */
// shortcut: hard-coded to the Railway address, switch to a short domain (e.g. dorak.app/l/…) once one points at the app
export const liveLinkFor = (code: string) => `dorak-clinic.up.railway.app/#/live/${code}`;
