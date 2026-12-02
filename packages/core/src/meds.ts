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

/** A dose can be marked taken or skipped once its time has come (patient's clock in `timeZone`), never before. */
export const doseOpen = (slot: string, now: number, timeZone: string): boolean => {
  const day = dayKey(now, timeZone);
  const slotDay = slot.slice(0, 10);
  return slotDay < day || (slotDay === day && minutes(slot.slice(11)) <= minutes(clock(now, timeZone)));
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

const DAY = 86_400_000;
const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);

/**
 * This week, Saturday first (the Egyptian week): each day's date and whether all of that day's doses were
 * taken. A day with no doses, or still to come, is not done. `today` is today's index into the week.
 */
export const weekDone = (list: MedReminder[], now: number, timeZone: string) => {
  const day = dayKey(now, timeZone);
  const today = (new Date(noon(day)).getUTCDay() + 1) % 7;
  const days = Array.from({ length: 7 }, (_, k) => dayKey(noon(day) + (k - today) * DAY, 'UTC'));
  const done = days.map((d, k) => {
    if (k > today) return false;
    const taken = list.filter((r) => runsOn(r, d)).flatMap((r) => r.times.map((t) => r.taken.includes(doseSlot(d, t))));
    return taken.length > 0 && taken.every(Boolean);
  });
  return { days, done, today };
};
