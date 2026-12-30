import { describe, expect, it } from 'vitest';
import { analyse, apply, createDemoState, viewFor, type Entry, type EveningFacts } from '../src';

const MIN = 60_000;
const TZ = 'Africa/Cairo';
const e = (id: string, x: Partial<Entry>): Entry => ({
  id, token: 1, patientId: 'p', name: 'A', phone: '', source: 'app', rangeId: 'r1', reason: 'new', note: '', expectedMin: 10, status: 'done',
  pushes: 0, lateMoves: 0, urgent: false, asked: {}, liveCode: '', times: { booked: 0 }, ...x,
});
/** An evening 18:00–20:00 Cairo (winter, UTC+2), doctor 20 min late, `n` visits that waited 40 min and took 15 of a planned 10. */
const evening = (day: string, n: number, extra: Entry[] = []): EveningFacts => {
  const start = Date.parse(`${day}T16:00:00Z`);
  const visit = (k: number) => e(`${day}-${k}`, { paid: 300, times: { booked: 0, checkedIn: start, called: start + 40 * MIN, finished: start + 55 * MIN } });
  return {
    day, arrivedAt: start + 20 * MIN, entries: [...Array.from({ length: n }, (_, k) => visit(k)), ...extra],
    ranges: [{ id: 'r1', label: '', start, end: start + 60 * MIN }, { id: 'r2', label: '', start: start + 60 * MIN, end: start + 120 * MIN }],
  };
};
const now = Date.parse('2026-12-01T00:00:00Z');

describe('the doctor\'s numbers', () => {
  it('says nothing about an empty clinic', () => {
    const a = analyse([], { now, timeZone: TZ, rating: null });
    expect(a).toMatchObject({ enough: false, seen: 0, waitMin: null, noShowPct: null, points: [], slots: [], income: { collected: 0, recorded: 0, missing: 0 } });
  });

  it('gives no verdict on too little data', () => {
    const a = analyse([evening('2026-11-01', 12)], { now, timeZone: TZ, rating: 5 });
    expect([a.enough, a.waitMin, a.points]).toEqual([false, 40, []]);
  });

  it('adds up money, waits, late starts, no-shows and busy hours', () => {
    const a = analyse([
      evening('2026-11-01', 4, [e('free', { paid: 0 }), e('unpaid', {}), e('gone', { status: 'cancelled', paid: 500 })]),
      evening('2026-11-08', 4, [e('ns', { status: 'no_show', rangeId: 'r2' })]),
      evening('2026-11-15', 4),
    ], { now, timeZone: TZ, rating: 4.7 });
    expect(a.income).toEqual({ collected: 3600, recorded: 13, missing: 1 }); // a cancelled visit's money is not income
    expect(a).toMatchObject({ enough: true, seen: 14, waitMin: 40, startLateMin: 20, noShowPct: 7 });
    expect(a.reasons).toEqual([{ reason: 'new', seen: 14, actualMin: 15, plannedMin: 10 }]);
    expect(a.slots).toEqual([{ weekday: 0, time: '18:00', avg: 4.7 }, { weekday: 0, time: '19:00', avg: 0.3 }]);
    expect(a.points).toEqual([
      { id: 'start', tone: 'weak', value: 20 }, { id: 'wait', tone: 'weak', value: 40 },
      { id: 'length', tone: 'weak', value: 50 }, { id: 'rating', tone: 'good', value: 4.7 },
    ]);
  });

  it('a payment needs a patient who came, and other patients never see it', () => {
    const T0 = Date.UTC(2026, 10, 19, 16, 5);
    const s = createDemoState(T0);
    const here = Object.values(s.entries).find((x) => x.status === 'checked_in')!;
    const away = Object.values(s.entries).find((x) => x.status === 'booked' || x.status === 'coming')!;
    expect(apply(s, { type: 'setPaid', entryId: away.id, amount: 100 }, T0)).toMatchObject({ ok: false, error: 'not_here' });
    const paid = apply(s, { type: 'setPaid', entryId: here.id, amount: 450 }, T0).state;
    expect(paid.entries[here.id]!.paid).toBe(450);
    expect(viewFor(paid, 'patient', 'someone-else').entries[here.id]!.paid).toBeUndefined();
  });
});
