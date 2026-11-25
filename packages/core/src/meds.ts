import { dayKey } from './evening';
import type { MedReminder } from './types';

/** The forms a medicine can take (drawn as its icon on the Medicines list). */
export const MED_FORMS = ['tablet', 'capsule', 'inhaler', 'liquid', 'injection', 'drops'] as const;
export type MedForm = (typeof MED_FORMS)[number];

/** One scheduled dose: medicine id + local "YYYY-MM-DDTHH:MM" (the same key the dose log stores). */
export const doseSlot = (day: string, time: string) => `${day}T${time}`;

const clock = (at: number, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(at);
const minutes = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Is this medicine (or home-plan measurement) running on that day? */
export const runsOn = (r: MedReminder, day: string) => r.active && (!r.from || r.from <= day) && (!r.until || r.until >= day);

/**
 * Doses whose time came within the last `windowMin` minutes and that are neither taken nor skipped:
 * the ones to alert about right now. Times are the patient's local clock in `timeZone`.
 * shortcut: a dose a few minutes before midnight is not alerted after midnight; fine for a 15-minute window.
 */
export const dueDoses = (list: MedReminder[], now: number, timeZone: string, windowMin = 15) => {
  const day = dayKey(now, timeZone);
  const nowMin = minutes(clock(now, timeZone));
  return list.filter((r) => runsOn(r, day)).flatMap((r) =>
    r.times
      .filter((t) => { const late = nowMin - minutes(t); return late >= 0 && late < windowMin; })
      .map((t) => doseSlot(day, t))
      .filter((slot) => !r.taken.includes(slot) && !(r.skipped ?? []).includes(slot))
      .map((slot) => ({ r, slot })));
};
