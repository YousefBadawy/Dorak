import { addDays, isActive, rangesFor, saysPaid, yesNo, type Entry, type Command } from '@dorak/core';
import { understand } from './ai';
import type { ClinicRecord } from './db/repos';
import type { AppCtx } from './http';

const OPEN_VISIT = ['booked', 'coming', 'here_claimed', 'checked_in'];

/**
 * One WhatsApp message to a clinic's assistant. A chat belongs to the clinic's current evening,
 * except when the patient is booking another day (the chat moved there, see Conversation.movedTo)
 * or asks about, or cancels, a visit they hold on a later day.
 */
export const chatInbound = async (
  ctx: Pick<AppCtx, 'evenings' | 'repos' | 'config' | 'now' | 'rulebook'>,
  clinic: ClinicRecord,
  m: { phone: string; name?: string; text: string; buttonId?: string },
) => {
  const { evenings, repos } = ctx;
  const id = clinic.clinic.id;
  const today = evenings.currentDay(clinic, ctx.now());
  const stars = /^rate:([1-5])$/.exec(m.buttonId ?? '')?.[1];
  if (stars) await repos.profiles.rateLatestVisit(m.phone, id, Number(stars));
  const open: string[] = [];
  for (let i = 0; i <= ctx.config.bookingDaysAhead; i++) {
    const d = addDays(today, i);
    if (rangesFor(clinic, d).length) open.push(d);
  }
  const intent = m.buttonId ? undefined : await understand(m.text, await ctx.rulebook.text('whatsapp'));

  const tonight = await evenings.get(id, today);
  let day = today;
  for (let hop = 0, s = tonight; hop < 3; hop++) {
    const moved = s.convos[m.phone]?.movedTo;
    if (!moved || moved === day || !open.includes(moved)) break;
    day = moved;
    s = await evenings.get(id, day);
  }
  const aboutVisit = [intent, m.buttonId].some((x) => x === 'cancel' || x === 'status' || x === 'earlier');
  const busyTonight = (tonight.convos[m.phone]?.step ?? 'idle') !== 'idle' || Object.values(tonight.entries).some((e) => e.phone === m.phone && isActive(e));
  if (day === today && !busyTonight) {
    const user = await repos.users.byPhone(m.phone);
    const next = user && (await repos.bookings.forUser(user.id, today)).find((b) => b.clinicId === id && b.day > today && OPEN_VISIT.includes(b.status));
    // also when that evening asked them something (the language) and this is the answer
    if (next && open.includes(next.day) && (aboutVisit || (await evenings.get(id, next.day)).convos[m.phone]?.pending !== undefined)) day = next.day;
  }

  // an answer to "move the visit?", or "I sent the deposit", goes to the evening that asked
  const paid = m.buttonId ? m.buttonId === 'sent' : saysPaid(m.text);
  const answers = m.buttonId ? m.buttonId === 'take' || m.buttonId === 'keep' : yesNo(m.text) !== null;
  const asked = (e: Entry) => e.phone === m.phone && isActive(e) && !!((answers && e.offer) || (paid && e.deposit?.until));
  if ((answers || paid) && !Object.values(tonight.entries).some(asked)) {
    for (const d of await repos.evenings.daysWaiting(id, today)) {
      if (Object.values((await evenings.get(id, d)).entries).some(asked)) day = d;
    }
  }

  let cmd: Command = { type: 'inbound', phone: m.phone, name: m.name, text: m.text, buttonId: m.buttonId, intent, calendar: { day, today, open } };
  for (let hop = 0; ; hop++) {
    const r = await evenings.dispatch(id, day, cmd, { kind: 'whatsapp' });
    if (!r.forward || hop >= 2) return { ...r, moved: hop > 0 }; // moved: tonight heard the message, another day answered it
    // the patient picked another day: its evening asks for the time
    day = r.forward.day;
    cmd = { type: 'inbound', phone: m.phone, name: m.name, text: '', resume: r.forward.convo, calendar: { day, today, open } };
  }
};
