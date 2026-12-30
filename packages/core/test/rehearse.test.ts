import { describe, expect, it } from 'vitest';
import { rehearse, type Entry, type EveningFacts, type NextEvening } from '../src';

const MIN = 60_000;
const H = 60 * MIN;
const e = (id: string, x: Partial<Entry>): Entry => ({
  id, token: 1, patientId: 'p', name: id, phone: '', source: 'app', rangeId: 'r1', reason: 'followup', note: '', expectedMin: 10, status: 'booked',
  pushes: 0, lateMoves: 0, urgent: false, asked: {}, liveCode: '', times: { booked: 0 }, ...x,
});
const ranges = (start: number) => [1, 2, 3].map((n) => ({ id: `r${n}`, label: '', start: start + (n - 1) * H, end: start + n * H }));
const day0 = Date.parse('2026-11-01T16:00:00Z');

/** Every past evening: `n` patients on time at 10-minute steps, each visit `took` minutes, the doctor `late` minutes late. */
const past = (count: number, { late, took, n = 5 }: { late: number; took: number; n?: number }): EveningFacts[] =>
  Array.from({ length: count }, (_, d) => {
    const start = day0 + d * 24 * H;
    return {
      day: new Date(start).toISOString().slice(0, 10), arrivedAt: start + late * MIN, ranges: ranges(start),
      entries: Array.from({ length: n }, (_, k) => {
        const called = start + (late + k * took) * MIN;
        return e(`e${k}`, { token: k + 1, status: 'done', times: { booked: start - H, checkedIn: start + k * 10 * MIN, called, finished: called + took * MIN } });
      }),
    };
  });
const start = day0 + 30 * 24 * H;
const next = (entries: Entry[]): NextEvening => ({ day: '2026-12-01', ranges: ranges(start), entries, settings: { bufferMinPerHour: 10 } });
const five = [1, 2, 3, 4, 5].map((n) => e(`e${n}`, { token: n }));
const now = start - 20 * H;

describe('rehearsing the next evening', () => {
  it('says nothing without enough evenings', () => {
    expect(rehearse(past(4, { late: 0, took: 10 }), next(five), now)).toMatchObject({ plan: null, change: null, checks: [], have: { evenings: 4, visits: 20 }, patients: 5 });
    expect(rehearse([], next(five), now).plan).toBeNull();
  });

  it('plays the evening the way past ones went, and is right about them', () => {
    const r = rehearse(past(10, { late: 20, took: 10 }), next(five), now);
    expect(r.plan!.waitMin).toBe(20); // on time to the minute behind a doctor 20 minutes late
    expect(r.plan!.finish).toBe(start + 70 * MIN);
    expect(r.checks).toHaveLength(5);
    for (const c of r.checks) expect(c).toMatchObject({ said: 20, was: 20 });
    expect(r.change).toMatchObject({ kind: 'start', lateMin: 20, after: { waitMin: 0 } });
    expect(rehearse(past(10, { late: 20, took: 10 }), next(five), now)).toEqual(r); // the same evening rehearses the same way
  });

  it('moves one patient out of a crowded hour, only to a time with room and enough notice', () => {
    const history = past(10, { late: 0, took: 20 }); // visits take twice the plan, so an hour of five overflows
    const r = rehearse(history, next(five), now);
    expect(r.change).toMatchObject({ kind: 'move', from: { id: 'r1' } });
    if (r.change?.kind !== 'move') throw new Error('expected a move');
    expect(r.change.after.waitMin).toBeLessThan(r.plan!.waitMin - 4);
    const full = [2, 3].flatMap((g) => [1, 2, 3, 4, 5].map((n) => e(`f${g}${n}`, { rangeId: `r${g}`, token: g * 10 + n })));
    expect(rehearse(history, next([...five, ...full]), now).change?.kind).not.toBe('move');
    expect(rehearse(history, next(five), start + 90 * MIN).change?.kind).not.toBe('move');
  });

  it('asks one patient at a time, and nobody twice', () => {
    const history = past(10, { late: 0, took: 20 });
    const waiting = rehearse(history, next(five.map((x, k) => (k ? x : { ...x, offer: { rangeId: 'r3', until: start } }))), now);
    expect(waiting.asked).toMatchObject([{ name: 'e1', to: { id: 'r3' } }]);
    expect(waiting.change).toBeNull();
    expect(rehearse(history, next(five.map((x) => ({ ...x, asked: { offer: true } }))), now).change).toBeNull();
  });

  it('suggests nothing when its past answers were far off', () => {
    const odd = past(10, { late: 0, took: 20 }).map((ev) => ({ ...ev, entries: ev.entries.map((x) => ({ ...x, times: { ...x.times, called: x.times.called! + H, finished: x.times.finished! + H } })) }));
    expect(rehearse(odd, next(five), now)).toMatchObject({ offTrack: true, change: null }); // every wait an hour longer than the line explains
  });

  it('learns nothing from walk-ins and does not look ahead when it checks itself', () => {
    const history = past(10, { late: 10, took: 10 });
    history[9]!.entries.push(e('w', { source: 'walkin', status: 'done', token: 9, times: { booked: 0, checkedIn: day0, called: day0 + 90 * MIN, finished: day0 + 180 * MIN } }));
    history[9]!.arrivedAt = history[9]!.ranges[0]!.start + 60 * MIN;
    const r = rehearse(history, next(five), now);
    expect(r.checks[0]).toMatchObject({ said: 10 });
  });
});
