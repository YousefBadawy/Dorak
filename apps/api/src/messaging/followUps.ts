import { addDays, dayKey, localTime } from '@dorak/core';
import type { ClinicRecord, Repos } from '../db/repos';
import type { Notifier } from './notify';

const AHEAD_DAYS = 3; // enough time to pick a day
const LATE_DAYS = 7; // after that the reminder is stale

/**
 * A few days before the day the doctor asked a patient to come back, remind them once, in the daytime:
 * in the app when they have it (free), on WhatsApp otherwise. Nobody who already booked is reminded, and
 * nobody who said no to WhatsApp updates gets one there.
 */
export const followUps = (deps: { repos: Repos; notify: Notifier; now: () => number }) => async (clinic: ClinicRecord) => {
  const { repos, notify } = deps;
  const now = deps.now();
  const tz = clinic.settings.timeZone;
  const today = dayKey(now, tz);
  if (now < localTime(today, '10:00', tz) || now >= localTime(today, '20:00', tz)) return;
  const id = clinic.clinic.id;
  for (const f of await repos.followups.list(id, addDays(today, -LATE_DAYS), addDays(today, AHEAD_DAYS))) {
    if (f.reminded || f.booked || !f.phone || !(await repos.followups.claim(id, f))) continue;
    const day = (locale: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(f.due));
    const text = (en: string, ar: string) =>
      `${clinic.doctor.name} asked to see ${f.name} again around ${day('en-GB')}. ${en}\n${clinic.doctor.name} طلب يشوف ${f.name} تاني حوالي ${day('ar-EG-u-nu-latn')}. ${ar}`;
    if (await notify.pushOnly(clinic, f.phone, text('Open Dorak to pick a time.', 'افتحوا دورك واختاروا الميعاد.'))) continue;
    const wa = (await repos.consents.current(f.userId)).find((c) => c.kind === 'whatsapp_updates');
    if (wa?.granted === false) continue;
    await notify.send(clinic, { phone: f.phone, name: f.name, channel: 'whatsapp', text: text('Reply “book” to pick a time.', 'ابعتوا «حجز» عشان تختاروا الميعاد.') });
  }
};
