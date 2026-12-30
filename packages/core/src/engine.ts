import { liveLinkFor } from './live';
import type {
  AlertKind, Button, ClinicState, Command, Entry, Notice, Profile, Reason, Result,
} from './types';
import { REASONS } from './types';
import { availability, capacityMin, expectedFor, fmtClock, fmtRange, isActive, sizeByRules, sizedMin, usedMin, waitFor, type Wait } from './estimate';
import { classify, firstNumber, langFromText, reasonFromText, REASON_ORDER, saysPaid, yesNo } from './assistant';
import { addDays, dayKey } from './evening';
import { isPayable } from './analytics';

const MIN = 60_000;
const MAX_MESSAGES = 400;
const MAX_LATE_MOVES = 3;

interface Ctx {
  s: ClinicState;
  now: number;
  notices: Notice[];
  error?: string;
  entryId?: string;
  forward?: Result['forward'];
}

// ---------------------------------------------------------------- helpers

const nextId = (c: Ctx, prefix: string) => `${prefix}${++c.s.seq}`;
const tz = (c: Ctx) => c.s.settings.timeZone;
const log = (c: Ctx, text: string) => {
  c.s.log.unshift({ at: c.now, text });
  c.s.log.length = Math.min(c.s.log.length, 200);
};
const fail = (c: Ctx, error: string) => {
  c.error = error;
};

const pushMessage = (c: Ctx, m: Omit<ClinicState['messages'][number], 'id' | 'at'>) => {
  c.s.messages.push({ id: nextId(c, 'm'), at: c.now, ...m });
  if (c.s.messages.length > MAX_MESSAGES) c.s.messages.splice(0, c.s.messages.length - MAX_MESSAGES);
};

/** Send a message to a phone (WhatsApp unless the patient booked in the app). */
const tell = (
  c: Ctx,
  to: { phone: string; name: string; entryId?: string; channel?: 'whatsapp' | 'app' },
  text: string,
  buttons?: Button[],
  by: 'assistant' | 'desk' | 'system' = 'system',
) => {
  if (!to.phone) return;
  const channel = to.channel ?? 'whatsapp';
  pushMessage(c, { phone: to.phone, name: to.name, direction: 'out', channel, text, buttons, entryId: to.entryId, by, read: true });
  c.notices.push({ phone: to.phone, name: to.name, entryId: to.entryId, text, buttons, channel });
};

const tellEntry = (c: Ctx, e: Entry, text: string, buttons?: Button[], by: 'assistant' | 'desk' | 'system' = 'system') =>
  tell(c, { phone: e.phone, name: e.name, entryId: e.id, channel: e.source === 'app' ? 'app' : 'whatsapp' }, text, buttons, by);

const alertDesk = (c: Ctx, kind: AlertKind, text: string, entryId?: string) => {
  // one open alert of a kind per entry is enough
  const dup = c.s.alerts.find((a) => a.open && a.kind === kind && a.entryId === entryId && entryId);
  if (dup) {
    dup.at = c.now;
    dup.text = text;
    return;
  }
  c.s.alerts.unshift({ id: nextId(c, 'a'), at: c.now, kind, text, entryId, open: true });
  c.s.alerts.length = Math.min(c.s.alerts.length, 100);
};

const closeAlerts = (c: Ctx, entryId: string, kinds: AlertKind[]) => {
  for (const a of c.s.alerts) if (a.entryId === entryId && kinds.includes(a.kind)) a.open = false;
};

const entry = (c: Ctx, id: string): Entry | undefined => {
  const e = c.s.entries[id];
  if (!e) fail(c, 'not_found');
  return e;
};

const removeFromLine = (c: Ctx, id: string) => {
  c.s.order = c.s.order.filter((x) => x !== id);
};

const rangeOf = (c: Ctx, e: Entry) => c.s.ranges.find((r) => r.id === e.rangeId);

/**
 * Picks the English or the Arabic wording for a phone: the language it chose when its WhatsApp chat
 * started, English until it chooses. Arabic addresses the family ("حضوركم"), so it fits any patient.
 */
const wording = (c: Ctx, phone: string) => {
  const ar = c.s.convos[phone]?.lang === 'ar';
  return <T,>(en: T, arabic: T): T => (ar ? arabic : en);
};
type Wording = ReturnType<typeof wording>;
/** Clock times inside an Arabic sentence: "5 – 6 م". */
const hours = (L: Wording, text: string) => L(text, text.replace(/AM/g, 'ص').replace(/PM/g, 'م'));

/** "Today", "Tomorrow" or "Sat, Dec 26". */
const dayLabel = (L: Wording, day: string, today: string): string =>
  day === today
    ? L('Today', 'النهارده')
    : day === addDays(today, 1)
      ? L('Tomorrow', 'بكرة')
      : new Date(`${day}T12:00:00Z`).toLocaleDateString(L('en-US', 'ar-EG-u-nu-latn'), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * When a patient should expect their turn. The line only moves once the evening opens, and a turn is
 * never before its booked range, so a visit booked for later (or for another day) gets that time, not "now".
 */
const turnTime = (c: Ctx, e: Entry, w: Wait, L: Wording) => {
  const five = 5 * MIN;
  const low = Math.round(Math.max(w.etaLow, rangeOf(c, e)?.start ?? 0) / five) * five; // a clock time people can read
  const today = dayKey(c.now, tz(c));
  const day = dayKey(low, tz(c));
  return {
    soon: low <= c.now + 5 * MIN,
    date: day === today ? '' : `${dayLabel(L, day, today)}${L(', ', '، ')}`,
    clock: hours(L, `${fmtClock(low, tz(c))} – ${fmtClock(low + (w.etaHigh - w.etaLow), tz(c))}`),
  };
};

const waitLine = (c: Ctx, e: Entry): string => {
  const w = waitFor(c.s, e.id, c.now);
  if (!w) return '';
  const L = wording(c, e.phone);
  const t = turnTime(c, e, w, L);
  if (w.ahead === 0 && t.soon) return L('You are next in the room.', 'الدور عليكم على طول.');
  return L(
    `${w.ahead} ${w.ahead === 1 ? 'patient' : 'patients'} ahead of you · estimated turn ${t.date}${t.clock}.`,
    `قدامكم ${w.ahead} في الدور · الدور المتوقع ${t.date}${t.clock}.`,
  );
};

const liveLink = (e: Entry) => liveLinkFor(e.liveCode);

const findPatientByPhone = (s: ClinicState, phone: string): Profile | undefined =>
  Object.values(s.patients).find((p) => p.phone === phone);

const activeEntryForPhone = (s: ClinicState, phone: string): Entry | undefined =>
  Object.values(s.entries)
    .filter((e) => e.phone === phone && isActive(e))
    .sort((a, b) => b.token - a.token)[0];

const ensurePatient = (c: Ctx, name: string, phone: string): Profile => {
  const found = phone ? findPatientByPhone(c.s, phone) : undefined;
  if (found) return found;
  const p: Profile = {
    id: nextId(c, 'p'), name, phone, allergies: [], conditions: [], medications: [], family: [], papers: [], visits: [],
  };
  c.s.patients[p.id] = p;
  return p;
};

/** Place a booking in the line: after everyone in the same or an earlier range. */
const insertByRange = (c: Ctx, e: Entry) => {
  const start = rangeOf(c, e)?.start ?? 0;
  const idx = c.s.order.findIndex((id) => {
    const other = c.s.entries[id];
    if (!other || other.urgent) return false;
    return (rangeOf(c, other)?.start ?? 0) > start;
  });
  if (idx < 0) c.s.order.push(e.id);
  else c.s.order.splice(idx, 0, e.id);
};

const newEntry = (c: Ctx, p: Profile, fields: Pick<Entry, 'name' | 'phone' | 'source' | 'rangeId' | 'reason' | 'note'> & Partial<Entry>): Entry => {
  const id = nextId(c, 'e');
  const e: Entry = {
    id,
    token: c.s.nextToken++,
    patientId: p.id,
    expectedMin: sizedMin(c.s, fields.reason, sizeByRules(fields.note)),
    status: 'booked',
    pushes: 0,
    lateMoves: 0,
    urgent: false,
    asked: {},
    liveCode: liveCodeFor(c.s, id),
    times: { booked: c.now },
    ...fields,
  };
  c.s.entries[id] = e;
  return e;
};

/** 53-bit string hash (cyrb53); pure and fast. Not cryptographic: the secret is the salt. */
const hash53 = (str: string, seed: number) => {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
};

/** Live-link code for a new entry: salted (server evenings) or a simple counter code (demo). */
const liveCodeFor = (s: ClinicState, id: string) => {
  if (!s.salt) return (s.seq * 7919 + 4099).toString(36).toUpperCase();
  const key = `${s.salt}:${id}`;
  return (hash53(key, 1).toString(36) + hash53(key, 2).toString(36)).toUpperCase().slice(0, 14);
};

const BTN = {
  coming: ['On my way', 'في الطريق'],
  push: ['Push me back', 'أخّروا دوري'],
  cancel: ['Cancel', 'إلغاء'],
  here: ["I'm at the clinic", 'أنا في العيادة'],
  status: ['My place in line', 'دوري فين؟'],
  book: ['Book a visit', 'احجز زيارة'],
  sent: ["I've sent it", 'حوّلت المبلغ'],
  take: ['Yes, move me', 'أيوه، انقلوني'],
  keep: ['Keep my time', 'خلّوا ميعادي'],
  earlier: ['Tell me if earlier', 'بلّغوني لو بدري'],
  skip: ['Skip', 'تخطّي'],
} as const;
const buttons = (L: Wording, ...ids: (keyof typeof BTN)[]): Button[] => ids.map((id) => ({ id, title: L(BTN[id][0], BTN[id][1]) }));

// ---------------------------------------------------------------- another time, the same day

const NOTICE_MIN = 30; // nobody is offered a time that starts sooner than they can get there
const movable = (e: Entry) => e.status === 'booked' || e.status === 'coming';

/** Hold a spot for one patient and ask them. They have 15 minutes when it is soon, up to 12 hours when it isn't. */
const offerRange = (c: Ctx, id: string, rangeId: string) => {
  const e = entry(c, id);
  if (!e) return;
  const from = rangeOf(c, e);
  const to = c.s.ranges.find((r) => r.id === rangeId);
  if (!to || !from) return fail(c, 'range_not_found');
  if (!movable(e) || to === from) return fail(c, 'cannot_move');
  if (e.offer) return fail(c, 'already_offered');
  if (to.start < c.now + NOTICE_MIN * MIN) return fail(c, 'too_soon');
  if (capacityMin(c.s, to) - usedMin(c.s, to.id) < e.expectedMin) return fail(c, 'range_full');
  const ahead = Math.min(to.start, from.start) - c.now;
  const until = c.now + (ahead < 6 * 60 * MIN ? 15 * MIN : Math.min(ahead / 2, 12 * 60 * MIN));
  e.offer = { rangeId, until };
  e.asked.offer = true;
  const L = wording(c, e.phone);
  const [a, b] = [fmtRange(to, tz(c)), fmtRange(from, tz(c))];
  const day = dayKey(to.start, tz(c)) === dayKey(c.now, tz(c)) ? '' : dayLabel(L, dayKey(to.start, tz(c)), dayKey(c.now, tz(c)));
  tellEntry(c, e, L(
    `${c.s.doctor.name} can see ${e.name} at ${a} instead of ${b}${day && ` (${day})`}. Move the visit? Reply "yes" or "no" by ${fmtClock(until, tz(c))}. No answer keeps your time.`,
    `${c.s.doctor.name} يقدر يشوف ${e.name} الساعة ${hours(L, a)} بدل ${hours(L, b)}${day && ` (${day})`}. ننقل الميعاد؟ ابعتوا "نعم" أو "لا" قبل ${hours(L, fmtClock(until, tz(c)))}. من غير رد، ميعادكم زي ما هو.`,
  ), buttons(L, 'take', 'keep'), 'assistant');
  log(c, `#${e.token} ${e.name} offered ${a}`);
};

const answerOffer = (c: Ctx, id: string, take: boolean) => {
  const e = entry(c, id);
  if (!e) return;
  const L = wording(c, e.phone);
  const to = e.offer && e.offer.until > c.now && movable(e) ? c.s.ranges.find((r) => r.id === e.offer!.rangeId) : undefined;
  delete e.offer;
  delete e.wantsEarlier; // asked once; they can ask again
  if (!to) {
    if (isActive(e)) tellEntry(c, e, L(`That offer has ended, so nothing changed. ${waitLine(c, e)}`, `العرض ده انتهى، فميعادكم زي ما هو. ${waitLine(c, e)}`), undefined, 'assistant');
    return;
  }
  if (!take) return tellEntry(c, e, L(`No problem, your time stays the same. ${waitLine(c, e)}`, `ولا يهمكم، ميعادكم زي ما هو. ${waitLine(c, e)}`), undefined, 'assistant');
  e.rangeId = to.id;
  e.asked.check = false;
  e.asked.next = false;
  removeFromLine(c, id);
  insertByRange(c, e);
  tellEntry(c, e, L(`Done. ${e.name}'s visit is now ${fmtRange(to, tz(c))}. ${waitLine(c, e)}`, `تم. زيارة ${e.name} بقت ${hours(L, fmtRange(to, tz(c)))}. ${waitLine(c, e)}`), undefined, 'assistant');
  log(c, `#${e.token} ${e.name} moved to ${fmtRange(to, tz(c))}`);
};

const wantEarlier = (c: Ctx, id: string, on: boolean) => {
  const e = entry(c, id);
  if (!e) return;
  if (!movable(e)) return fail(c, 'cannot_move');
  if (on) e.wantsEarlier = true;
  else delete e.wantsEarlier;
};

/** Offers nobody answered lapse, so the spot is free again. */
const lapseOffers = (c: Ctx) => {
  for (const e of Object.values(c.s.entries)) {
    if (!e.offer || (e.offer.until > c.now && movable(e))) continue;
    delete e.offer;
    delete e.wantsEarlier;
  }
};

/** A free earlier time goes to the first patient in line who asked for one. */
const runOffers = (c: Ctx) => {
  lapseOffers(c);
  for (const id of [...c.s.order]) {
    const e = c.s.entries[id];
    const mine = e && rangeOf(c, e);
    if (!e?.wantsEarlier || e.offer || !movable(e) || !mine) continue;
    const to = c.s.ranges.find((r) => r.start < mine.start && r.start >= c.now + NOTICE_MIN * MIN && capacityMin(c.s, r) - usedMin(c.s, r.id) >= e.expectedMin);
    if (to) offerRange(c, id, to.id);
  }
};

// ---------------------------------------------------------------- deposits, for patients who keep missing visits

/** Missed visits at a clinic before it asks for a deposit (when its doctor turned deposits on). */
export const DEPOSIT_AFTER = 2;

const askDeposit = (c: Ctx, e: Entry, p: Profile, start: number) => {
  const d = c.s.doctor.deposit;
  if (!d || (p.misses ?? 0) < DEPOSIT_AFTER) return;
  e.deposit = { ...d, until: c.now + Math.min(12 * 60 * MIN, Math.max(15 * MIN, (start - c.now) / 2)) };
};

const depositText = (c: Ctx, L: Wording, d: NonNullable<Entry['deposit']>) => {
  const until = d.until ?? c.now;
  const [day, today] = [dayKey(until, tz(c)), dayKey(c.now, tz(c))];
  const by = `${day === today ? '' : `${dayLabel(L, day, today)} `}${hours(L, fmtClock(until, tz(c)))}`;
  return L(
    ` To keep this time, please send a deposit of ${d.amount} EGP to ${d.payTo} by ${by}, then tap "I've sent it". It comes off the visit fee. Without it the time is released.`,
    ` عشان الميعاد يفضل محجوز، ابعتوا مقدم ${d.amount} جنيه على ${d.payTo} قبل ${by}، وبعدها اضغطوا "حوّلت المبلغ". المبلغ بيتخصم من الكشف. من غيره الميعاد بيتلغي.`,
  );
};

const depositSent = (c: Ctx, id: string) => {
  const e = entry(c, id);
  if (!e) return;
  if (!e.deposit?.until || !isActive(e)) return fail(c, 'no_deposit');
  delete e.deposit.until;
  alertDesk(c, 'deposit', `#${e.token} ${e.name} says the ${e.deposit.amount} EGP deposit was sent. Check it arrived.`, e.id);
  tellEntry(c, e, wording(c, e.phone)(`Thank you. We're keeping ${e.name}'s time while the clinic checks the deposit.`, `شكرًا. ميعاد ${e.name} محجوز لحد ما العيادة تتأكد من المقدم.`), undefined, 'assistant');
};

const depositReceived = (c: Ctx, id: string) => {
  const e = entry(c, id);
  if (!e) return;
  if (!e.deposit || e.deposit.paid || !isActive(e)) return fail(c, 'no_deposit');
  delete e.deposit.until;
  e.deposit.paid = true;
  closeAlerts(c, id, ['deposit']);
  tellEntry(c, e, wording(c, e.phone)(`Deposit received. ${e.name}'s time is confirmed. ${waitLine(c, e)}`, `المقدم وصل، وميعاد ${e.name} اتأكد. ${waitLine(c, e)}`), undefined, 'desk');
  log(c, `#${e.token} ${e.name} deposit received`);
};

/** A deposit nobody says they sent releases the time. Someone already on their way in is left to the desk. */
const lapseDeposits = (c: Ctx) => {
  for (const e of Object.values(c.s.entries)) {
    if (!e.deposit?.until || e.deposit.until > c.now || !movable(e)) continue;
    cancel(c, e.id, wording(c, e.phone)(`The deposit didn't reach us in time, so ${e.name}'s time was released. You can book again any time.`, `المقدم ماوصلش في الميعاد، فميعاد ${e.name} اتلغى. الحجز متاح تاني في أي وقت.`));
  }
};

// ---------------------------------------------------------------- after every change

/** Timed rules: offers of another time, the 30-minute check and the "you're next" heads-up. */
const runChecks = (c: Ctx) => {
  const { settings, doctorStatus } = c.s;
  lapseDeposits(c);
  runOffers(c);
  for (const id of c.s.order) {
    const e = c.s.entries[id];
    if (!e) continue;
    const w = waitFor(c.s, id, c.now);
    if (!w) continue;
    // a turn is never before its booked range opens, so "will you make it?" waits for the later of the two
    const slotStart = rangeOf(c, e)?.start ?? 0;
    const untilTurn = Math.max(w.minutes, (slotStart - c.now) / MIN);
    const L = wording(c, e.phone);
    if (e.status === 'booked' && !e.asked.check && untilTurn <= settings.checkAheadMin) {
      e.asked.check = true;
      tellEntry(
        c,
        e,
        L(
          `About ${Math.max(5, w.low)} min to ${e.name}'s turn (around ${fmtClock(w.etaLow, tz(c))}). Will you make it?`,
          `فاضل حوالي ${Math.max(5, w.low)} دقيقة على دور ${e.name} (حوالي الساعة ${hours(L, fmtClock(w.etaLow, tz(c)))}). هتلحقوا الميعاد؟`,
        ),
        buttons(L, 'coming', 'push', 'cancel'),
        'assistant',
      );
    }
    const notHere = e.status === 'booked' || e.status === 'coming';
    if (w.ahead === 1 && notHere && !e.asked.next && doctorStatus.status === 'in') {
      e.asked.next = true;
      tellEntry(c, e, L(
        `You're next after the patient in the room. Please come to the desk so the secretary can check you in.`,
        `دوركم بعد المريض اللي جوه على طول. من فضلكم تعالوا للاستقبال عشان السكرتارية تسجّل حضوركم.`,
      ), buttons(L, 'here', 'push'), 'assistant');
      alertDesk(c, 'next_absent', `#${e.token} ${e.name} is next but not checked in.`, e.id);
    }
  }
};

// ---------------------------------------------------------------- commands

/** From the app, one account may hold this many open visits in an evening (the patient and their family). */
const MAX_OPEN_VISITS = 4;

const book = (c: Ctx, cmd: Extract<Command, { type: 'book' }>) => {
  const p = cmd.patientId ? c.s.patients[cmd.patientId] : ensurePatient(c, cmd.name ?? 'Patient', cmd.phone ?? '');
  if (!p) return fail(c, 'patient_not_found');
  if (cmd.source === 'app') {
    // without this one account could fill every range of the evening
    const open = Object.values(c.s.entries).filter((x) => x.patientId === p.id && isActive(x));
    if (open.some((x) => x.name === (cmd.forName || p.name))) return fail(c, 'already_booked');
    if (open.length >= MAX_OPEN_VISITS) return fail(c, 'too_many_bookings');
  }
  const avail = availability(c.s, cmd.reason, c.now).find((a) => a.range.id === cmd.rangeId);
  if (!avail) return fail(c, 'range_not_found');
  if (!avail.canFit) return fail(c, 'range_full');
  const e = newEntry(c, p, {
    name: cmd.forName || p.name, phone: p.phone, source: cmd.source, rangeId: cmd.rangeId, reason: cmd.reason, note: cmd.note ?? '',
    ...(cmd.expectedMin ? { expectedMin: cmd.expectedMin } : {}),
  });
  if (cmd.mode === 'video') e.mode = 'video';
  if (cmd.source === 'app' || cmd.source === 'whatsapp') askDeposit(c, e, p, avail.range.start);
  insertByRange(c, e);
  c.entryId = e.id;
  const r = avail.range;
  const L = wording(c, e.phone);
  const w = waitFor(c.s, e.id, c.now);
  const turn = w ? turnTime(c, e, w, L) : { date: '', clock: hours(L, fmtRange(r, tz(c))) };
  tellEntry(
    c,
    e,
    L(
      `${e.deposit ? 'Held' : 'Booked'}: ${e.name} with ${c.s.doctor.name}, ${turn.date}${fmtRange(r, tz(c))}. Token #${e.token}. Visit: ${REASONS[e.reason].label}${e.mode === 'video' ? ', by video call' : ''}. Your turn is expected around ${turn.clock}. ` +
        (e.mode === 'video'
          ? `We'll message you before your turn; join the call from the app when it's your turn. Live place in line: ${liveLink(e)}`
          : `We'll message you before your turn, so there's no need to wait at the clinic. Live place in line: ${liveLink(e)}`),
      `${e.deposit ? 'حجز مؤقت' : 'تم الحجز'}: ${e.name} مع ${c.s.doctor.name}، ${turn.date}${hours(L, fmtRange(r, tz(c)))}. رقم #${e.token}. نوع الزيارة: ${REASONS[e.reason].labelAr}${e.mode === 'video' ? '، مكالمة فيديو' : ''}. الدور المتوقع حوالي ${turn.clock}. ` +
        (e.mode === 'video'
          ? `هنبعت لكم رسالة قبل الدور، والدخول للمكالمة من التطبيق لما ييجي دوركم. متابعة الدور لحظة بلحظة: ${liveLink(e)}`
          : `هنبعت لكم رسالة قبل الدور، فمفيش داعي للانتظار في العيادة. متابعة الدور لحظة بلحظة: ${liveLink(e)}`),
    ) + (e.deposit ? depositText(c, L, e.deposit) : ''),
    e.deposit ? buttons(L, 'sent', 'cancel') : cmd.source === 'whatsapp' && c.s.ranges.some((x) => x.start < r.start && x.start >= c.now + NOTICE_MIN * MIN) ? buttons(L, 'earlier') : undefined,
    cmd.source === 'whatsapp' ? 'assistant' : 'system',
  );
  if (cmd.source === 'app') {
    pushMessage(c, {
      phone: p.phone, name: e.name, direction: 'in', channel: 'app', by: 'patient', entryId: e.id, read: false,
      text: `Booked ${fmtRange(r, tz(c))} · ${REASONS[e.reason].label}${e.mode === 'video' ? ' · video' : ''}${e.note ? ` · “${e.note}”` : ''}`,
    });
  }
  log(c, `#${e.token} ${e.name} booked (${cmd.source}) ${fmtRange(r, tz(c))}`);
};

const cancel = (c: Ctx, id: string, text?: string) => {
  const e = entry(c, id);
  if (!e) return;
  if (!isActive(e) || e.status === 'with_doctor') return fail(c, 'cannot_cancel');
  e.status = 'cancelled';
  removeFromLine(c, id);
  closeAlerts(c, id, ['arrival', 'late', 'next_absent']);
  if (e.deposit?.until) delete e.deposit;
  else if (e.deposit) alertDesk(c, 'deposit', `#${e.token} ${e.name} cancelled after ${e.deposit.paid ? 'paying' : 'saying they sent'} a ${e.deposit.amount} EGP deposit. Settle it with them.`, id);
  tellEntry(c, e, text ?? wording(c, e.phone)(`Cancelled ${e.name}'s visit. You can book again any time.`, `تم إلغاء زيارة ${e.name}. الحجز متاح تاني في أي وقت.`));
  log(c, `#${e.token} ${e.name} cancelled`);
};

const walkIn = (c: Ctx, cmd: Extract<Command, { type: 'walkIn' }>) => {
  const p = ensurePatient(c, cmd.name, cmd.phone ?? '');
  const last = c.s.ranges.find((r) => r.end > c.now) ?? c.s.ranges[c.s.ranges.length - 1];
  const e = newEntry(c, p, {
    name: cmd.name, phone: cmd.phone ?? '', source: 'walkin', rangeId: last?.id ?? '', reason: cmd.reason, note: cmd.note ?? '',
  });
  e.status = 'checked_in';
  e.times.checkedIn = c.now;
  c.s.order.push(e.id);
  c.entryId = e.id;
  log(c, `Walk-in #${e.token} ${e.name}`);
};

const urgent = (c: Ctx, cmd: Extract<Command, { type: 'urgent' }>) => {
  const p = ensurePatient(c, cmd.name, cmd.phone ?? '');
  const e = newEntry(c, p, {
    name: cmd.name, phone: cmd.phone ?? '', source: 'desk', rangeId: c.s.ranges[0]?.id ?? '', reason: 'urgent', note: cmd.note ?? '',
  });
  e.urgent = true;
  e.status = 'checked_in';
  e.times.checkedIn = c.now;
  c.s.order.unshift(e.id);
  c.entryId = e.id;
  alertDesk(c, 'urgent', `Urgent case #${e.token} ${e.name} added to the front.`, e.id);
  log(c, `Urgent #${e.token} ${e.name}`);
  // everyone booked shifts by one visit: tell those within the check window
  for (const id of c.s.order.slice(1, 4)) {
    const o = c.s.entries[id];
    if (o && o.source === 'app' && (o.status === 'booked' || o.status === 'coming')) {
      tellEntry(c, o, wording(c, o.phone)(`An urgent case was added before you. ${waitLine(c, o)}`, `دخلت حالة طارئة قبلكم. ${waitLine(c, o)}`));
    }
  }
};

const claimHere = (c: Ctx, id: string, via: 'app' | 'whatsapp') => {
  const e = entry(c, id);
  if (!e) return;
  if (e.status === 'checked_in' || e.status === 'with_doctor') {
    tellEntry(c, e, wording(c, e.phone)(`You're already checked in. ${waitLine(c, e)}`, `حضوركم متسجّل بالفعل. ${waitLine(c, e)}`), undefined, 'assistant');
    return;
  }
  if (!isActive(e)) return fail(c, 'not_active');
  if (c.s.settings.checkInBy === 'secretary_or_patient') {
    e.status = 'checked_in';
    e.times.checkedIn = c.now;
    tellEntry(c, e, wording(c, e.phone)(`Checked in. Have a seat, we'll call you. ${waitLine(c, e)}`, `تم تسجيل الحضور. اتفضلوا استريحوا وهننادي عليكم. ${waitLine(c, e)}`), undefined, 'assistant');
    log(c, `#${e.token} ${e.name} checked in (${via})`);
    return;
  }
  e.status = 'here_claimed';
  alertDesk(c, 'arrival', `#${e.token} ${e.name} says they've arrived (${via === 'app' ? 'app' : 'WhatsApp'}). Check them in.`, e.id);
  tellEntry(c, e, wording(c, e.phone)(`Welcome! Please say hello at the desk so the secretary can check you in. ${waitLine(c, e)}`, `أهلًا بيكم! من فضلكم بلّغوا الاستقبال عشان السكرتارية تسجّل الحضور. ${waitLine(c, e)}`), undefined, 'assistant');
  log(c, `#${e.token} ${e.name} says they're here (${via})`);
};

const checkIn = (c: Ctx, id: string) => {
  const e = entry(c, id);
  if (!e) return;
  if (!['booked', 'coming', 'here_claimed'].includes(e.status)) return fail(c, 'not_waiting');
  e.status = 'checked_in';
  e.times.checkedIn = c.now;
  closeAlerts(c, id, ['arrival', 'next_absent', 'late']);
  if (!c.s.order.includes(id)) c.s.order.push(id);
  tellEntry(c, e, wording(c, e.phone)(`You're checked in. Have a seat, we'll call you. ${waitLine(c, e)}`, `تم تسجيل الحضور. اتفضلوا استريحوا وهننادي عليكم. ${waitLine(c, e)}`));
  log(c, `#${e.token} ${e.name} checked in by the desk`);
};

const coming = (c: Ctx, id: string) => {
  const e = entry(c, id);
  if (!e) return;
  if (e.status === 'booked') e.status = 'coming';
  e.asked.check = true;
  tellEntry(c, e, wording(c, e.phone)(`Great, see you soon. ${waitLine(c, e)}`, `تمام، في انتظاركم. ${waitLine(c, e)}`), undefined, 'assistant');
  log(c, `#${e.token} ${e.name} is on the way`);
};

const pushBack = (c: Ctx, id: string, reasonText?: string) => {
  const e = entry(c, id);
  if (!e) return;
  if (e.pushes >= c.s.settings.maxPushBacks) {
    tellEntry(c, e, wording(c, e.phone)(`You've used both push-backs for this visit. If you can't make it, reply "cancel" and book another time.`, `استخدمتوا مرات التأجيل المتاحة للزيارة دي. لو مش هتقدروا تيجوا، ابعتوا "إلغاء" واحجزوا ميعاد تاني.`), undefined, 'assistant');
    return fail(c, 'no_pushes_left');
  }
  const i = c.s.order.indexOf(id);
  const behind = c.s.entries[c.s.order[i + 1] ?? ''];
  if (i < 0 || !behind) {
    tellEntry(c, e, wording(c, e.phone)(`You're already last in line, so there's no one to swap with. Come when you can. ${waitLine(c, e)}`, `دوركم آخر دور بالفعل، فمفيش حد نبدّل معاه. تعالوا وقت ما تقدروا. ${waitLine(c, e)}`), undefined, 'assistant');
    return fail(c, 'already_last');
  }
  c.s.order[i] = behind.id;
  c.s.order[i + 1] = id;
  e.pushes += 1;
  e.asked.next = false;
  if (e.status === 'booked') e.status = 'coming';
  tellEntry(
    c,
    e,
    wording(c, e.phone)(
      `Done. You're now after #${behind.token}. ${waitLine(c, e)} Push-backs left: ${c.s.settings.maxPushBacks - e.pushes}.`,
      `تم. دوركم دلوقتي بعد رقم #${behind.token}. ${waitLine(c, e)} مرات التأجيل الباقية: ${c.s.settings.maxPushBacks - e.pushes}.`,
    ),
    undefined,
    'assistant',
  );
  log(c, `#${e.token} ${e.name} pushed back behind #${behind.token}${reasonText ? ` (${reasonText})` : ''}`);
};

// WhatsApp patients get these changes on their live link and in the 30-minute check, not as a text each (fewer messages, lower cost).
const doctorArrived = (c: Ctx) => {
  c.s.doctorStatus = { status: 'in', lateMin: 0, arrivedAt: c.now };
  log(c, `${c.s.doctor.name} arrived`);
  for (const id of c.s.order) {
    const e = c.s.entries[id];
    if (e && e.source === 'app' && (e.status === 'booked' || e.status === 'coming')) {
      tellEntry(c, e, wording(c, e.phone)(`${c.s.doctor.name} has arrived and the line is moving. ${waitLine(c, e)}`, `${c.s.doctor.name} في العيادة والدور بدأ يتحرك. ${waitLine(c, e)}`));
    }
  }
};

const doctorLate = (c: Ctx, minutes: number) => {
  if (c.s.doctorStatus.status === 'in') return fail(c, 'doctor_already_in');
  c.s.doctorStatus.status = 'late';
  c.s.doctorStatus.lateMin += minutes;
  log(c, `${c.s.doctor.name} running ${c.s.doctorStatus.lateMin} min late`);
  for (const id of c.s.order) {
    const e = c.s.entries[id];
    if (e && e.source === 'app' && (e.status === 'booked' || e.status === 'coming')) {
      tellEntry(c, e, wording(c, e.phone)(`${c.s.doctor.name} is running about ${c.s.doctorStatus.lateMin} min late. Stay comfortable: ${waitLine(c, e)}`, `${c.s.doctor.name} هيتأخر حوالي ${c.s.doctorStatus.lateMin} دقيقة. خليكم مرتاحين: ${waitLine(c, e)}`));
    }
  }
};

const learn = (c: Ctx, reason: Reason, actualMin: number) => {
  if (!c.s.settings.learnDurations || actualMin < 2 || actualMin > 90) return;
  const old = c.s.settings.avgByReason[reason];
  c.s.settings.avgByReason[reason] = Math.round((0.8 * old + 0.2 * actualMin) * 10) / 10;
};

const finishCurrent = (c: Ctx) => {
  if (!c.s.nowId) return;
  const e = c.s.entries[c.s.nowId];
  c.s.nowId = null;
  if (!e) return;
  e.status = 'done';
  e.times.finished = c.now;
  c.s.seen += 1;
  const duration = e.times.called ? (c.now - e.times.called) / MIN : undefined;
  if (duration !== undefined) learn(c, e.reason, duration);
  const p = c.s.patients[e.patientId];
  if (p) {
    p.visits.unshift({
      id: nextId(c, 'v'),
      date: new Date(c.now).toISOString().slice(0, 10),
      doctor: c.s.doctor.name,
      forName: e.name,
      reason: e.reason,
      note: e.note || undefined,
      waitedMin: e.times.checkedIn && e.times.called ? Math.round((e.times.called - e.times.checkedIn) / MIN) : undefined,
      durationMin: duration !== undefined ? Math.max(1, Math.round(duration)) : undefined,
    });
  }
  const L = wording(c, e.phone);
  // everyone gets the Google link, not only happy patients: Google forbids picking who to ask
  const google = c.s.doctor.reviewUrl ? L(`\nYou can also review us on Google: ${c.s.doctor.reviewUrl}`, `\nوتقدروا كمان تقيّمونا على جوجل: ${c.s.doctor.reviewUrl}`) : '';
  tellEntry(c, e, L(`Visit complete. Feel better, ${e.name.split(' ')[0]}! How was your visit?`, `الزيارة خلصت. ألف سلامة يا ${e.name.split(' ')[0]}! إيه رأيكم في الزيارة؟`) + google, [
    { id: 'rate:5', title: '★★★★★' },
    { id: 'rate:4', title: '★★★★' },
    { id: 'rate:3', title: L('★★★ or less', '★★★ أو أقل') },
  ]);
  log(c, `#${e.token} ${e.name} finished`);
};

const callNext = (c: Ctx, by: 'desk' | 'doctor') => {
  if (c.s.doctorStatus.status !== 'in') return fail(c, 'doctor_not_in');
  finishCurrent(c);
  const idx = c.s.order.findIndex((id) => c.s.entries[id]?.status === 'checked_in');
  if (idx < 0) {
    const first = c.s.entries[c.s.order[0] ?? ''];
    if (first) alertDesk(c, 'next_absent', `Room is free but no one is checked in. #${first.token} ${first.name} is next.`, first.id);
    return fail(c, 'nobody_checked_in');
  }
  const nextId_ = c.s.order[idx]!;
  const skipped = c.s.order.slice(0, idx);
  c.s.order.splice(idx, 1);
  const called = c.s.entries[nextId_]!;
  // Late rule: whoever was ahead but not here now waits behind the patient just called.
  for (const id of skipped) {
    const e = c.s.entries[id];
    if (!e) continue;
    e.lateMoves += 1;
    e.asked.next = false;
    if (e.lateMoves >= MAX_LATE_MOVES) {
      e.status = 'no_show';
      removeFromLine(c, id);
      closeAlerts(c, id, ['arrival', 'late', 'next_absent']);
      tellEntry(c, e, wording(c, e.phone)(`We called ${e.name} ${MAX_LATE_MOVES} times and couldn't find you, so the visit was marked as missed. Reply "book" to book again.`, `نادينا على ${e.name} ${MAX_LATE_MOVES} مرات ومالقيناش حد، فالزيارة اتسجّلت غياب. ابعتوا "حجز" للحجز من جديد.`));
      log(c, `#${e.token} ${e.name} marked no-show`);
      continue;
    }
    alertDesk(c, 'late', `#${e.token} ${e.name} wasn't here at their turn, moved behind #${called.token}. Call them?`, e.id);
    tellEntry(
      c,
      e,
      wording(c, e.phone)(
        `It was your turn and you weren't checked in, so you're now after #${called.token}. Are you coming?`,
        `دوركم جه والحضور ماكانش متسجّل، فبقى دوركم بعد رقم #${called.token}. جايين؟`,
      ),
      buttons(wording(c, e.phone), 'coming', 'push', 'cancel'),
      'assistant',
    );
  }
  called.status = 'with_doctor';
  called.times.called = c.now;
  c.s.nowId = called.id;
  closeAlerts(c, called.id, ['arrival', 'late', 'next_absent']);
  tellEntry(c, called, wording(c, called.phone)(`It's your turn! Please go to ${c.s.settings.room}.`, `دوركم دلوقتي! اتفضلوا على ${c.s.settings.room}.`));
  log(c, `Called #${called.token} ${called.name} (${by})`);
};

const callDesk = (c: Ctx, text?: string) => {
  alertDesk(c, 'doctor_call', text?.trim() || `${c.s.doctor.name} is calling the desk.`);
  log(c, 'Doctor called the desk');
};

const nudge = (c: Ctx, id: string) => {
  const e = entry(c, id);
  if (!e) return;
  tellEntry(c, e, wording(c, e.phone)(`Hi from ${c.s.clinic.name}: are you on your way? ${waitLine(c, e)}`, `أهلًا من ${c.s.clinic.name}: إنتوا في الطريق؟ ${waitLine(c, e)}`), buttons(wording(c, e.phone), 'coming', 'push', 'cancel'), 'desk');
  log(c, `Desk nudged #${e.token} ${e.name}`);
};

const markNoShow = (c: Ctx, id: string) => {
  const e = entry(c, id);
  if (!e) return;
  e.status = 'no_show';
  removeFromLine(c, id);
  closeAlerts(c, id, ['arrival', 'late', 'next_absent']);
  log(c, `#${e.token} ${e.name} marked no-show by the desk`);
};

/**
 * A past evening still holding open visits: patients who never came are no-shows; one checked in
 * but never called was the clinic's miss, so it is cancelled; one left "with the doctor" was seen.
 */
const closeDay = (c: Ctx) => {
  let n = 0;
  for (const e of Object.values(c.s.entries)) {
    if (!isActive(e)) continue;
    e.status = e.status === 'with_doctor' ? 'done' : e.status === 'checked_in' ? 'cancelled' : 'no_show';
    closeAlerts(c, e.id, ['arrival', 'late', 'next_absent']);
    n++;
  }
  c.s.order = [];
  c.s.nowId = null;
  if (n) log(c, `Evening closed: ${n} open visit${n === 1 ? '' : 's'} closed`);
};

// ---------------------------------------------------------------- WhatsApp assistant

const reasonButtons = (L: Wording): Button[] => REASON_ORDER.map((r) => ({ id: `reason:${r}`, title: L(REASONS[r].label, REASONS[r].labelAr) }));

const rangeButtons = (c: Ctx, reason: Reason, L: Wording): Button[] =>
  availability(c.s, reason, c.now)
    .filter((a) => a.range.end > c.now)
    .map((a) => ({
      id: a.canFit ? `range:${a.range.id}` : `full:${a.range.id}`,
      title: `${hours(L, fmtRange(a.range, tz(c)))} · ${a.canFit ? L(`${a.spotsLeft} left`, `فاضل ${a.spotsLeft}`) : L('full', 'كامل')}`,
    }));

/** Asked in both languages, because we do not know theirs yet. */
const LANG_QUESTION = 'تحبوا نكمّل بأي لغة؟\nWhich language do you prefer?';
const LANG_BUTTONS: Button[] = [{ id: 'lang:ar', title: 'العربية' }, { id: 'lang:en', title: 'English' }];

const inbound = (c: Ctx, cmd: Extract<Command, { type: 'inbound' }>) => {
  const { phone } = cmd;
  const patient = findPatientByPhone(c.s, phone);
  const name = patient?.name ?? cmd.name ?? phone;
  // a booking chat arriving from another day's evening brings its answers; nothing was typed here
  if (cmd.resume) c.s.convos[phone] = { ...cmd.resume, step: 'range', updatedAt: c.now };
  else pushMessage(c, { phone, name, direction: 'in', channel: 'whatsapp', text: cmd.text, by: 'patient', read: false });
  const e = activeEntryForPhone(c.s, phone);
  const convo = c.s.convos[phone] ?? { step: 'idle', updatedAt: c.now };
  c.s.convos[phone] = convo;
  convo.updatedAt = c.now;
  const reply = (text: string, buttons?: Button[]) => tell(c, { phone, name, entryId: e?.id }, text, buttons, 'assistant');
  let b = cmd.buttonId ?? '';
  let text = cmd.text;

  // ---- "yes" or "no" to another time we offered. Sent outside WhatsApp's 24 hours it had no buttons, so it can be typed;
  // it holds a spot, so it never waits for the language question. One number can hold a family's visits: it is about the one asked.
  const offered = Object.values(c.s.entries).find((x) => x.phone === phone && x.offer) ?? e;
  const answer = b === 'take' ? true : b === 'keep' ? false : !b && offered?.offer ? yesNo(text) : null;
  if (offered && answer !== null) {
    if (!b && !convo.lang) convo.lang = /[\u0600-\u06ff]/.test(text) ? 'ar' : 'en';
    return answerOffer(c, offered.id, answer);
  }

  // ---- "I've sent it", about the visit that is waiting for a deposit
  const owes = Object.values(c.s.entries).find((x) => x.phone === phone && x.deposit?.until && isActive(x));
  if (owes && (b === 'sent' || (!b && saysPaid(text)))) return depositSent(c, owes.id);

  // The first thing a number writes is answered with the language question; every later message keeps the answer.
  const asked = convo.pending !== undefined;
  const lang = cmd.resume ? null : b.startsWith('lang:') ? (b === 'lang:ar' ? 'ar' : 'en') : b ? null : langFromText(text, asked);
  if (lang) {
    convo.lang = lang;
    if (!asked) convo.step = 'idle'; // changing language in the middle of a booking starts it over
    // now answer what they wrote before we asked
    text = convo.pending ?? '';
    delete convo.pending;
    b = '';
  } else if (!cmd.resume && (asked || (!convo.lang && !b))) {
    if (!asked) convo.pending = text;
    return reply(LANG_QUESTION, LANG_BUTTONS);
  }
  const L = wording(c, phone);

  // ---- the patient asked for a person: the desk answers, the assistant waits
  const HUMAN_MS = 2 * 60 * 60_000;
  if (!b && (cmd.intent ?? classify(text)) === 'human') {
    convo.humanUntil = c.now + HUMAN_MS;
    convo.step = 'idle';
    alertDesk(c, 'human', `${name} wants to talk to the secretary on WhatsApp.`, e?.id);
    return reply(L('Sure. The secretary will reply to you here shortly.', 'حاضر. السكرتارية هترد عليكم هنا في أقرب وقت.'));
  }
  if (!b && convo.humanUntil && convo.humanUntil > c.now) {
    alertDesk(c, 'human', `${name} wrote on WhatsApp and is waiting for the secretary.`, e?.id);
    return;
  }

  // ---- the last two booking questions: which day (when the server offers more than this evening), then which time
  const cal = cmd.calendar;
  const fitsHere = () => availability(c.s, convo.reason ?? 'followup', c.now).some((a) => a.range.end > c.now && a.canFit);
  /** Days still worth offering: a day with no room left is not one of them. */
  const days = () => (cal?.open ?? []).filter((d) => d !== cal?.day || fitsHere()).slice(0, 7);
  const offerRanges = (): void => {
    if (!fitsHere()) {
      if (days().length) return offerDays();
      convo.step = 'idle';
      return reply(L('Sorry, every time is booked for now. Reply "book" later and we’ll look again.', 'معلش، كل المواعيد محجوزة دلوقتي. ابعتوا "حجز" في وقت تاني ونشوف لكم ميعاد.'));
    }
    convo.step = 'range';
    const on = cal && cal.day !== cal.today ? dayLabel(L, cal.day, cal.today) : '';
    return reply(
      L(on ? `Which time works for you (${on})?` : 'Which time range works for you?', on ? `أي ميعاد يناسبكم (${on})؟` : 'أي ميعاد يناسبكم؟'),
      rangeButtons(c, convo.reason ?? 'followup', L),
    );
  };
  const offerDays = (): void => {
    const list = days();
    if (!cal || !list.some((d) => d !== cal.day)) return offerRanges();
    convo.step = 'day';
    return reply(L('Which day works for you?', 'أي يوم يناسبكم؟'), list.map((d) => ({ id: `day:${d}`, title: dayLabel(L, d, cal.today) })));
  };
  if (cmd.resume) return offerRanges();

  // Button replies first: they are unambiguous.
  if (b === 'coming' && e) return coming(c, e.id);
  if (b === 'push' && e) return pushBack(c, e.id);
  if (b === 'cancel' && e) return cancel(c, e.id);
  if (b === 'here' && e) return claimHere(c, e.id, 'whatsapp');
  if (b === 'earlier' && e) {
    wantEarlier(c, e.id, true);
    if (c.error) return;
    return reply(L(`Okay. If an earlier time opens up, we'll ask you here first.`, 'تمام. لو ميعاد بدري فضي، هنسألكم هنا الأول.'));
  }
  if (b === 'status' && e) return reply(`#${e.token} ${e.name}: ${waitLine(c, e)}`);
  if (b === 'sent') return reply(e?.deposit
    ? L('Thank you, we have that noted.', 'شكرًا، وصلنا كلامكم.')
    : L('That time was already released. If you sent the deposit, the clinic will settle it with you. Reply "book" for another time.', 'الميعاد ده اتلغى خلاص. لو بعتوا المقدم، العيادة هتتصرف معاكم. ابعتوا "حجز" لميعاد تاني.'));
  if (b.startsWith('rate:')) return reply(L('Thank you! Your rating helps other families choose.', 'شكرًا! تقييمكم بيساعد أسر تانية تختار.'));
  if (b.startsWith('full:')) return reply(L('That range is full. Please pick another one.', 'الميعاد ده اتملى. من فضلكم اختاروا ميعاد تاني.'), convo.reason ? rangeButtons(c, convo.reason, L) : undefined);

  const intent = lang ? (text ? classify(text) : 'status') : cmd.intent ?? (b === 'book' ? 'book' : classify(text));
  const dated = cal && cal.day !== cal.today; // this evening is a later day: the patient's next visit, or the day they are booking

  // Mid-booking answers.
  if ((convo.step !== 'idle' && intent !== 'cancel') || b.startsWith('reason:') || b.startsWith('day:') || b.startsWith('range:') || b === 'skip') {
    if (convo.step === 'name') {
      convo.name = text.trim().slice(0, 60) || 'Patient';
      convo.step = 'reason';
      return reply(L(`Thanks, ${convo.name}. What is the visit for?`, `شكرًا يا ${convo.name}. الزيارة عشان إيه؟`), reasonButtons(L));
    }
    if (convo.step === 'reason' || b.startsWith('reason:')) {
      const r = (b.startsWith('reason:') ? (b.slice(7) as Reason) : reasonFromText(text)) ?? null;
      if (!r) return reply(L('Please pick one so we can plan the doctor’s time:', 'من فضلكم اختاروا واحدة عشان ننظّم وقت الدكتور:'), reasonButtons(L));
      convo.reason = r;
      convo.step = 'note';
      return reply(L('In a few words, what is the problem? (e.g. "fever for 3 days")', 'في كلمتين، إيه المشكلة؟ (مثلًا "سخونية من 3 أيام")'), buttons(L, 'skip'));
    }
    if (convo.step === 'note') {
      convo.note = b === 'skip' ? '' : text.trim().slice(0, 140);
      return offerDays();
    }
    if (convo.step === 'day' || b.startsWith('day:')) {
      const n = firstNumber(text);
      const t = text.trim().toLowerCase();
      const day = b.startsWith('day:')
        ? b.slice(4)
        : cal && /^(today|النهارد[هة]|اليوم)$/.test(t)
          ? cal.today
          : cal && /^(tomorrow|بكر[هةا])$/.test(t)
            ? addDays(cal.today, 1)
            : n !== null
              ? days()[n - 1]
              : undefined;
      if (!cal || !day || !days().includes(day)) return offerDays();
      if (day === cal.day) return offerRanges();
      // the chat goes on with that day's evening, which holds its times
      c.forward = { day, convo: { ...convo, step: 'range' } };
      c.s.convos[phone] = { step: 'idle', updatedAt: c.now, movedTo: day, ...(convo.lang && { lang: convo.lang }) };
      return;
    }
    if (convo.step === 'range' || b.startsWith('range:')) {
      const avail = availability(c.s, convo.reason ?? 'followup', c.now).filter((a) => a.range.end > c.now);
      const n = firstNumber(text);
      const pick = b.startsWith('range:')
        ? avail.find((a) => a.range.id === b.slice(6))
        : n !== null
          ? avail[n - 1]
          : undefined;
      if (!pick) return reply(L('Please choose a time range:', 'من فضلكم اختاروا ميعاد:'), rangeButtons(c, convo.reason ?? 'followup', L));
      if (!pick.canFit) return reply(L('That range just filled up. Please pick another:', 'الميعاد ده لسه متملي حالًا. من فضلكم اختاروا غيره:'), rangeButtons(c, convo.reason ?? 'followup', L));
      const who = convo.name ?? name;
      c.s.convos[phone] = { step: 'idle', updatedAt: c.now, ...(convo.lang && { lang: convo.lang }) };
      book(c, {
        type: 'book', patientId: patient?.id, name: who, phone, rangeId: pick.range.id, reason: convo.reason ?? 'followup', note: convo.note, source: 'whatsapp',
      });
      return;
    }
  }

  switch (intent) {
    case 'arrived':
      if (e) return claimHere(c, e.id, 'whatsapp');
      return reply(L("I can't find a booking for this number today. Would you like to book?", 'مش لاقيين حجز للرقم ده النهارده. تحبوا تحجزوا؟'), buttons(L, 'book'));
    case 'coming':
      if (e) return coming(c, e.id);
      break;
    case 'late': {
      if (!e) break;
      const mins = firstNumber(text);
      const w = waitFor(c.s, e.id, c.now);
      if (mins !== null && w && mins + c.s.settings.lateRuleMin <= w.low) {
        e.status = e.status === 'booked' ? 'coming' : e.status;
        e.asked.check = true;
        return reply(L(`No problem, ${mins} min is fine. ${waitLine(c, e)}`, `مفيش مشكلة، ${mins} دقيقة تمام. ${waitLine(c, e)}`));
      }
      return pushBack(c, e.id, text);
    }
    case 'pushBack':
      if (e) return pushBack(c, e.id);
      break;
    case 'cancel':
      c.s.convos[phone] = { step: 'idle', updatedAt: c.now, ...(convo.lang && { lang: convo.lang }) };
      if (e) return cancel(c, e.id);
      return reply(L('Okay, nothing booked. Reply "book" any time.', 'تمام، مفيش حجز. ابعتوا "حجز" في أي وقت.'));
    case 'status':
      if (e) return reply(`#${e.token} ${e.name}: ${waitLine(c, e)}`, dated ? buttons(L, 'cancel') : buttons(L, 'coming', 'push'));
      break;
    case 'book':
      if (e) return reply(L(`You already have a visit, #${e.token}. ${waitLine(c, e)}`, `عندكم حجز بالفعل، رقم #${e.token}. ${waitLine(c, e)}`));
      convo.step = patient ? 'reason' : 'name';
      if (patient) return reply(L(`Hi ${patient.name.split(' ')[0]}! What is the visit for?`, `أهلًا يا ${patient.name.split(' ')[0]}! الزيارة عشان إيه؟`), reasonButtons(L));
      return reply(L(
        `Welcome to ${c.s.doctor.name}'s clinic. I'm the booking assistant. What is the patient's full name?`,
        `أهلًا بيكم في عيادة ${c.s.doctor.name}. أنا مساعد الحجز. إيه اسم المريض بالكامل؟`,
      ));
    default:
      break;
  }

  if (e) {
    // Free text we don't understand while a booking is active: the desk sees it in the inbox.
    alertDesk(c, 'info', `New WhatsApp message from #${e.token} ${e.name}.`, e.id);
    return reply(L(`Thanks, the clinic will reply here shortly. ${waitLine(c, e)}`, `شكرًا، العيادة هترد هنا حالًا. ${waitLine(c, e)}`), buttons(L, 'status', 'coming', 'here'));
  }
  return reply(L(
    `Hello! I'm ${c.s.doctor.name}'s booking assistant. I can book a visit and keep you posted on your turn.`,
    `أهلًا! أنا مساعد الحجز في عيادة ${c.s.doctor.name}. أقدر أحجز لكم زيارة وأبلّغكم بدوركم أول بأول.`,
  ), buttons(L, 'book'));
};

// ---------------------------------------------------------------- dispatcher

const run = (c: Ctx, cmd: Command) => {
  switch (cmd.type) {
    case 'book': return book(c, cmd);
    case 'cancel': return cancel(c, cmd.entryId);
    case 'walkIn': return walkIn(c, cmd);
    case 'urgent': return urgent(c, cmd);
    case 'claimHere': return claimHere(c, cmd.entryId, cmd.via);
    case 'checkIn': return checkIn(c, cmd.entryId);
    case 'coming': return coming(c, cmd.entryId);
    case 'pushBack': return pushBack(c, cmd.entryId);
    case 'offerRange': return offerRange(c, cmd.entryId, cmd.rangeId);
    case 'answerOffer': return answerOffer(c, cmd.entryId, cmd.take);
    case 'wantEarlier': return wantEarlier(c, cmd.entryId, cmd.on);
    case 'depositSent': return depositSent(c, cmd.entryId);
    case 'depositReceived': return depositReceived(c, cmd.entryId);
    case 'doctorArrived': return doctorArrived(c);
    case 'doctorLate': return doctorLate(c, cmd.minutes);
    case 'callNext': return callNext(c, cmd.by);
    case 'finishVisit': return finishCurrent(c);
    case 'callDesk': return callDesk(c, cmd.text);
    case 'resolveAlert': {
      const a = c.s.alerts.find((x) => x.id === cmd.alertId);
      if (a) a.open = false;
      return;
    }
    case 'nudge': return nudge(c, cmd.entryId);
    case 'markNoShow': return markNoShow(c, cmd.entryId);
    case 'closeDay': return closeDay(c);
    case 'setPaid': {
      const e = entry(c, cmd.entryId);
      if (!e) return;
      if (!isPayable(e)) return fail(c, 'not_here');
      e.paid = cmd.amount;
      return;
    }
    case 'setReason': {
      const e = entry(c, cmd.entryId);
      if (!e) return;
      e.reason = cmd.reason;
      e.expectedMin = cmd.expectedMin ?? expectedFor(c.s, cmd.reason);
      if (cmd.note !== undefined) e.note = cmd.note;
      return;
    }
    case 'updateProfile': {
      const p = c.s.patients[cmd.patientId];
      if (!p) return fail(c, 'patient_not_found');
      Object.assign(p, cmd.patch);
      return;
    }
    case 'addFamily': {
      const p = c.s.patients[cmd.patientId];
      if (!p) return fail(c, 'patient_not_found');
      p.family.push({ id: nextId(c, 'f'), ...cmd.member });
      return;
    }
    case 'inbound': return inbound(c, cmd);
    case 'deskReply': {
      tell(c, { phone: cmd.phone, name: findPatientByPhone(c.s, cmd.phone)?.name ?? cmd.phone }, cmd.text, undefined, 'desk');
      for (const m of c.s.messages) if (m.phone === cmd.phone) m.read = true;
      // the secretary is talking: keep the assistant quiet a while longer, and the waiting alert is answered
      const convo = c.s.convos[cmd.phone];
      if (convo) convo.humanUntil = c.now + 2 * 60 * 60_000;
      for (const a of c.s.alerts) if (a.open && a.kind === 'human' && a.text.startsWith(findPatientByPhone(c.s, cmd.phone)?.name ?? cmd.phone)) a.open = false;
      return;
    }
    case 'markRead':
      for (const m of c.s.messages) if (m.phone === cmd.phone) m.read = true;
      return;
    case 'updateSettings':
      Object.assign(c.s.settings, cmd.patch);
      return;
    case 'tick':
      return;
  }
};

/** Apply one command. Pure: returns a new state plus the messages to deliver. */
export const apply = (state: ClinicState, cmd: Command, now: number): Result => {
  const c: Ctx = { s: structuredClone(state), now, notices: [] };
  lapseOffers(c);
  run(c, cmd);
  if (!c.error || cmd.type === 'callNext') runChecks(c);
  if (c.error && cmd.type !== 'callNext' && cmd.type !== 'pushBack') {
    // failed commands change nothing (pushBack failures still send their explanation)
    return { state, notices: [], ok: false, error: c.error };
  }
  c.s.version += 1;
  return { state: c.s, notices: c.notices, ok: !c.error, error: c.error, entryId: c.entryId, ...(c.forward && { forward: c.forward }) };
};
