import { dueDoses } from '@dorak/core';
import type { Repos } from '../db/repos';
import type { WhatsApp } from './whatsapp';

/** Patients' medicine times are local clock times; Dorak serves Egypt. */
// shortcut: one time zone for every patient; store a per-user zone when the app serves other countries
export const PATIENT_TZ = 'Africa/Cairo';

/**
 * When a dose comes due (and isn't taken or skipped), tell the patient on WhatsApp. The phone app also
 * rings its own local notification at that minute, so this reaches people on the web or WhatsApp only too.
 * Only for people who agreed to WhatsApp updates. Each dose is claimed first, so it is sent at most once.
 */
export const doseAlerts = (deps: { repos: Repos; whatsapp: WhatsApp; now: () => number; log: (m: string) => void }) => async () => {
  const at = deps.now();
  const rows = await deps.repos.medicines.forAlerts();
  const consent = new Map<string, boolean>();
  for (const row of rows) {
    const due = dueDoses([row.med], at, PATIENT_TZ);
    if (!due.length) continue;
    if (!consent.has(row.userId)) {
      const c = (await deps.repos.consents.current(row.userId)).find((x) => x.kind === 'whatsapp_updates');
      consent.set(row.userId, c?.granted === true);
    }
    if (!consent.get(row.userId)) continue;
    for (const { r, slot } of due) {
      if (!(await deps.repos.medicines.claimAlert(r.id, slot, 'whatsapp'))) continue;
      const what = [r.name, r.dose].filter(Boolean).join(', ');
      const who = r.forName ? ` (${r.forName})` : '';
      const text = r.vital
        ? `Dorak: time to log ${r.name}${who}. Open Dorak to add the reading.\nدورك: وقت تسجيل ${r.name}${who}. افتح دورك وسجّل القراءة.`
        : `Dorak: time for ${what}${who}. Open Dorak to mark it taken.\nدورك: ميعاد ${what}${who}. افتح دورك وعلّم إنك خدته.`;
      try {
        await deps.whatsapp.send({ phone: row.phone, name: row.name, text, channel: 'whatsapp' }, {});
        await deps.repos.logs.delivery({ phone: row.phone, channel: 'whatsapp', text, status: 'sent' });
      } catch (err) {
        deps.log(`[dose alert] ${(err as Error).message}`);
        await deps.repos.logs.delivery({ phone: row.phone, channel: 'whatsapp', text, status: 'failed', error: (err as Error).message.slice(0, 200) });
      }
    }
  }
};
