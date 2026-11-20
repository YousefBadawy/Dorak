import { describe, expect, it } from 'vitest';
import {
  apply, createEvening, dayKey, defaultSettings, localTime, rangesFor, viewFor, waitFor, type ClinicConfig,
} from '../src';

const HOUR = 3_600_000;

const cfg = (over: Partial<ClinicConfig> = {}): ClinicConfig => ({
  clinic: { id: 'c1', name: 'Clinic', area: 'Dokki', address: '1 St', deskPhone: '+20200000000' },
  doctor: { id: 'd1', name: 'Dr. A', specialty: 'GP', fee: 300, phone: '', rating: 0, reviews: 0, years: 5, credentials: '' },
  settings: defaultSettings(),
  sessions: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '18:00', end: '21:00' })),
  rangeMinutes: 60,
  ...over,
});

describe('evening builder', () => {
  it('turns local opening hours into ranges, following Cairo daylight saving', () => {
    // Winter (UTC+2): 18:00 Cairo = 16:00 UTC. Summer (UTC+3): 18:00 Cairo = 15:00 UTC.
    expect(localTime('2026-01-15', '18:00', 'Africa/Cairo')).toBe(Date.UTC(2026, 0, 15, 16));
    expect(localTime('2026-07-15', '18:00', 'Africa/Cairo')).toBe(Date.UTC(2026, 6, 15, 15));
    const r = rangesFor(cfg(), '2026-01-15');
    expect(r.map((x) => x.id)).toEqual(['r1', 'r2', 'r3']);
    expect(r[0]!.start).toBe(Date.UTC(2026, 0, 15, 16));
    expect(r[2]!.end).toBe(Date.UTC(2026, 0, 15, 19));
  });

  it('handles sessions past midnight and closed days', () => {
    const late = cfg({ sessions: [{ weekday: 4, start: '22:00', end: '01:00' }] }); // 2026-01-15 is a Thursday
    const r = rangesFor(late, '2026-01-15');
    expect(r).toHaveLength(3);
    expect(dayKey(r[2]!.end - 1, 'Africa/Cairo')).toBe('2026-01-16');
    expect(rangesFor(late, '2026-01-16')).toEqual([]);
  });

  it('default buffer margin is a fraction (10%), not 10x', () => {
    const day = '2026-01-15';
    let s = createEvening(cfg(), day, 'salt');
    const now = Date.UTC(2026, 0, 15, 15); // one hour before opening
    s = apply(s, { type: 'book', name: 'Sara', phone: '+201000000001', rangeId: 'r1', reason: 'new', source: 'desk' }, now).state;
    s = apply(s, { type: 'book', name: 'Ali', phone: '+201000000002', rangeId: 'r1', reason: 'new', source: 'desk' }, now).state;
    const second = s.order[1]!;
    const w = waitFor(s, second, now)!;
    // 60 min until opening + one 15 min visit ahead, plus 10% → about 80 min, far from 11x
    expect(w.minutes).toBeGreaterThan(70);
    expect(w.minutes).toBeLessThan(90);
  });

  it('salted evenings give unique, unguessable live codes and hide the salt from patients', () => {
    const a = createEvening(cfg(), '2026-01-15', 'secret-a');
    const b = createEvening(cfg(), '2026-01-15', 'secret-b');
    const book = { type: 'book', name: 'Sara', phone: '+201000000001', rangeId: 'r1', reason: 'followup', source: 'desk' } as const;
    const now = Date.UTC(2026, 0, 15, 12);
    const ra = apply(a, book, now);
    const rb = apply(b, book, now);
    const ca = ra.state.entries[ra.entryId!]!.liveCode;
    const cb = rb.state.entries[rb.entryId!]!.liveCode;
    expect(ca).not.toBe(cb);
    expect(ca.length).toBeGreaterThanOrEqual(12);
    expect(viewFor(ra.state, 'patient').salt).toBeUndefined();
    expect(viewFor(ra.state, 'doctor').salt).toBeUndefined();
    expect(viewFor(ra.state, 'desk').salt).toBe('secret-a');
  });

  it('a fresh evening is empty and starts at version 0', () => {
    const s = createEvening(cfg(), '2026-01-15');
    expect(s.version).toBe(0);
    expect(s.order).toEqual([]);
    expect(s.ranges[0]!.end - s.ranges[0]!.start).toBe(HOUR);
  });
});
