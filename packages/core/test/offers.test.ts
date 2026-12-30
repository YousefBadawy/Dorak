import { describe, expect, it } from 'vitest';
import { apply, availability, createEvening, defaultSettings, yesNo, type ClinicState, type Command } from '../src';

const MIN = 60_000;
const DAY = '2026-11-19';
const now = Date.parse('2026-11-19T12:00:00Z'); // 2 PM; the clinic opens at 6
const clinic = () => createEvening({
  clinic: { id: 'c', name: 'C', area: '', address: '', deskPhone: '' },
  doctor: { id: 'd', name: 'Dr. A', specialty: 'GP', fee: 1, phone: '', rating: 0, reviews: 0, years: 0, credentials: '' },
  settings: defaultSettings(), sessions: [{ weekday: 4, start: '18:00', end: '21:00' }], rangeMinutes: 60,
}, DAY);
const run = (s: ClinicState, cmd: Command, at = now) => {
  const r = apply(s, cmd, at);
  if (!r.ok) throw new Error(r.error);
  return r;
};
const book = (s: ClinicState, n: number, rangeId: string, reason: 'followup' | 'procedure' = 'procedure') =>
  run(s, { type: 'book', name: `P${n}`, phone: `+2010000000${n}`, rangeId, reason, source: 'whatsapp' });
/** r1 full (two procedures of 20 in 50 minutes, 10 free), patients 3 and 4 in r2 and r3 both want earlier. */
const waiting = () => {
  let s = clinic();
  for (const [n, r] of [[1, 'r1'], [2, 'r1'], [3, 'r2'], [4, 'r3']] as const) s = book(s, n, r).state;
  s = book(s, 5, 'r2').state;
  const id = (n: number) => Object.values(s.entries).find((e) => e.name === `P${n}`)!.id;
  for (const n of [3, 4]) s = run(s, { type: 'wantEarlier', entryId: id(n), on: true }).state;
  return { s, id };
};
const say = (n: number, text: string, buttonId?: string): Command => ({ type: 'inbound', phone: `+2010000000${n}`, text, buttonId });

describe('offering another time', () => {
  it('gives a cancelled spot to the first patient who asked, and holds it for them alone', () => {
    const { s, id } = waiting();
    const r = run(s, { type: 'cancel', entryId: id(1) });
    expect(r.state.entries[id(3)]!.offer?.rangeId).toBe('r1');
    expect(r.state.entries[id(4)]!.offer).toBeUndefined();
    expect(r.notices.filter((n) => n.buttons?.some((b) => b.id === 'take')).map((n) => n.name)).toEqual(['P3']);
    expect(availability(r.state, 'procedure', now).find((a) => a.range.id === 'r1')!.canFit).toBe(false);
    expect(apply(r.state, { type: 'book', name: 'X', phone: '+201', rangeId: 'r1', reason: 'procedure', source: 'desk' }, now)).toMatchObject({ ok: false, error: 'range_full' });
  });

  it('moves the visit on yes, and then offers the time that opened to the next one', () => {
    const { s, id } = waiting();
    const offered = run(s, { type: 'cancel', entryId: id(1) }).state;
    const r = run(offered, { type: 'answerOffer', entryId: id(3), take: true });
    expect(r.state.entries[id(3)]).toMatchObject({ rangeId: 'r1' });
    expect(r.state.entries[id(3)]!.offer).toBeUndefined();
    expect(r.state.order.map((x) => r.state.entries[x]!.name)).toEqual(['P2', 'P3', 'P5', 'P4']);
    expect(r.state.entries[id(4)]!.offer?.rangeId).toBe('r2');
  });

  it('passes the spot on after a no, and after 15 minutes without an answer when it is soon', () => {
    const { s, id } = waiting();
    const soon = now + 3.4 * 60 * MIN;
    const offered = run(s, { type: 'cancel', entryId: id(1) }, soon).state;
    const no = run(offered, { type: 'answerOffer', entryId: id(3), take: false }, soon);
    expect([no.state.entries[id(3)]!.rangeId, no.state.entries[id(4)]!.offer?.rangeId]).toEqual(['r2', 'r1']);
    const early = run(offered, { type: 'tick' }, soon + 1 * MIN);
    expect(early.state.entries[id(3)]!.offer).toBeDefined();
    // too close to 6 PM by now to offer it again, but anyone can book it
    const late = run(offered, { type: 'tick' }, soon + 16 * MIN).state;
    expect([late.entries[id(3)]!.offer, late.entries[id(4)]!.offer]).toEqual([undefined, undefined]);
    const tooLate = run(offered, { type: 'answerOffer', entryId: id(3), take: true }, soon + 16 * MIN);
    expect(tooLate.state.entries[id(3)]!.rangeId).toBe('r2');
    expect(tooLate.notices[0]!.text).toMatch(/offer has ended/);
  });

  it('understands a typed yes, for the family member who was asked', () => {
    const { s, id } = waiting();
    let offered = run(s, { type: 'cancel', entryId: id(1) }).state;
    offered = run(offered, { type: 'book', name: 'P3', phone: '+20100000003', rangeId: 'r3', reason: 'followup', source: 'whatsapp' }).state;
    expect(run(offered, say(3, 'نعم')).state.entries[id(3)]!.rangeId).toBe('r1');
    expect(run(offered, say(3, 'نعم')).notices[0]!.text).toMatch(/^تم/); // answered in the language it was written in
    expect(run(offered, say(3, 'x', 'keep')).state.entries[id(3)]!.rangeId).toBe('r2');
    expect([yesNo('Yes please'), yesNo('أيوه'), yesNo('لا'), yesNo('now?'), yesNo('north')]).toEqual([true, true, false, null, null]);
  });

  it('refuses a full time, the same time, one that starts too soon and a second offer', () => {
    const { s, id } = waiting();
    const offer = (rangeId: string, at = now) => apply(s, { type: 'offerRange', entryId: id(5), rangeId }, at).error;
    expect([offer('r1'), offer('r2'), offer('zz')]).toEqual(['range_full', 'cannot_move', 'range_not_found']);
    expect(offer('r1', now + 3.6 * 60 * MIN)).toBe('too_soon');
    const once = run(s, { type: 'offerRange', entryId: id(5), rangeId: 'r3' }).state;
    expect(apply(once, { type: 'offerRange', entryId: id(5), rangeId: 'r3' }, now).error).toBe('already_offered');
  });
});
