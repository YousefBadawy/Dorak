import { addDays, nightReport } from '@dorak/core';
import type { ClinicRecord, Repos } from '../db/repos';
import type { Notifier } from './notify';

const RECENT_MS = 12 * 3_600_000; // an older evening (a server that was down) is not news any more

/**
 * When an evening is over, tell its doctor once that the report is ready. The notification never says the
 * income (it shows on a locked phone, and is written to delivery_log), and never goes by WhatsApp: the clinic's
 * number is the one the desk uses.
 */
export const nightReports = (deps: { repos: Repos; notify: Notifier; now: () => number }) => async (clinic: ClinicRecord, today: string) => {
  const { repos } = deps;
  const now = deps.now();
  const id = clinic.clinic.id;
  for (const ev of await repos.evenings.facts(id, addDays(today, -1), today)) {
    if (now - Math.max(0, ...ev.ranges.map((r) => r.end)) > RECENT_MS) continue;
    const r = nightReport(ev, { now, timeZone: clinic.settings.timeZone });
    if (!r || !(await repos.evenings.claimReport(id, ev.day))) continue;
    const text = `Your report is ready: ${r.seen} seen, ${r.missed} didn’t come. See it in My numbers.\nتقريرك جاهز: ${r.seen} اتكشف عليهم، ${r.missed} مجوش. هتلاقيه في أرقامي.`;
    for (const s of await repos.clinics.staff(id)) if (s.role === 'doctor' && s.phone) await deps.notify.pushOnly(clinic, s.phone, text);
  }
};
