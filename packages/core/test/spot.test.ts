import { describe, expect, it } from 'vitest';
import { apply, availability, createDemoState, journeyPhase, mentionsFever, queueSpot, slotAhead, waitFor } from '../src';

const T0 = Date.UTC(2026, 10, 19, 16, 5); // 6:05 PM Cairo, the demo evening
const MIN = 60_000;

describe('one source for the place in line', () => {
  it('number, people ahead and place agree with the wait estimate', () => {
    let s = createDemoState(T0);
    s = apply(s, { type: 'doctorArrived' }, T0).state;
    s = apply(s, { type: 'callNext', by: 'desk' }, T0 + 1000).state; // someone is now with the doctor
    for (const id of s.order) {
      const spot = queueSpot(s, id)!;
      expect(spot.token).toBe(s.entries[id]!.token);
      expect(spot.ahead).toBe(waitFor(s, id, T0)!.ahead);
      expect(spot.place).toBe(spot.ahead + 1);
      expect(spot.aheadTokens[0]).toBe(s.entries[s.nowId!]!.token); // the patient in the room counts first
    }
    expect(queueSpot(s, s.nowId!)).toMatchObject({ ahead: 0, place: 0 });
  });
});

describe('a booking whose time range has not started', () => {
  it('stays "booked" with no leave-home countdown until the range opens', () => {
    const s = createDemoState(T0);
    const late = s.ranges[s.ranges.length - 1]!;
    const r = apply(s, { type: 'book', patientId: 'p-laila', rangeId: late.id, reason: 'followup', source: 'app' }, T0);
    const id = r.entryId!;
    expect(slotAhead(r.state, id, T0)).toBe(true);
    expect(journeyPhase(r.state, id, T0)).toBe('booked');
    expect(slotAhead(r.state, id, late.start + MIN)).toBe(false);
    // still the slot once the patient says they've arrived early (it used to show the hours until it opens)
    const here = apply(r.state, { type: 'claimHere', entryId: id, via: 'app' }, T0).state;
    expect(slotAhead(here, id, T0)).toBe(true);
  });
});

describe('spots left', () => {
  it('one booking takes exactly one spot of its own length', () => {
    const s = createDemoState(T0);
    for (const reason of ['new', 'followup', 'procedure'] as const) {
      const before = availability(s, reason, T0).find((a) => a.canFit && a.spotsLeft > 1)!;
      const r = apply(s, { type: 'book', patientId: 'p-laila', forName: `Kid ${reason}`, rangeId: before.range.id, reason, source: 'app' }, T0);
      expect(r.ok).toBe(true);
      const after = availability(r.state, reason, T0).find((a) => a.range.id === before.range.id)!;
      expect(before.spotsLeft - after.spotsLeft).toBe(1);
    }
  });
});

describe('fever', () => {
  it('is noticed in English, Egyptian Arabic and French', () => {
    for (const t of ['my son has a fever', 'high temperature since last night', 'عنده سخونية من امبارح', 'حرارته عالية', 'il a de la fièvre']) expect(mentionsFever(t)).toBe(true);
    for (const t of ['my knee hurts', 'عندي صداع']) expect(mentionsFever(t)).toBe(false);
  });
});

describe('will you make it?', () => {
  it('is not asked before 30 minutes ahead of a booked range that opens later', () => {
    // an empty line with the doctor in: the queue alone would say "now"
    let s = createDemoState(T0);
    for (const id of [...s.order]) s = apply(s, { type: 'cancel', entryId: id }, T0).state;
    s = apply(s, { type: 'doctorArrived' }, T0).state;
    const late = s.ranges[s.ranges.length - 1]!;
    const r = apply(s, { type: 'book', patientId: 'p-laila', forName: 'Late Slot', rangeId: late.id, reason: 'followup', source: 'app' }, T0);
    const id = r.entryId!;
    const early = apply(r.state, { type: 'tick' }, T0 + MIN).state;
    expect(early.entries[id]!.asked.check).toBeFalsy();
    const near = apply(r.state, { type: 'tick' }, late.start - 20 * MIN).state;
    expect(near.entries[id]!.asked.check).toBe(true);
  });
});

describe('a clinic whose evening has not opened', () => {
  it('says when it opens instead of a wait counted toward it', async () => {
    const { clinicPulse } = await import('../src');
    const s = createDemoState(T0);
    const first = Math.min(...s.ranges.map((r) => r.start));
    expect(clinicPulse(s, first - 14 * 60 * MIN).opensAt).toBe(first);
    expect(clinicPulse(s, first + MIN).opensAt).toBeNull();
  });
});

describe('marking a dose', () => {
  it('opens at its time, not before', async () => {
    const { doseOpen } = await import('../src');
    const at = Date.UTC(2026, 11, 2, 7, 0); // 9:00 AM Cairo
    expect(doseOpen('2026-12-02T09:00', at, 'Africa/Cairo')).toBe(true);
    expect(doseOpen('2026-12-02T08:30', at, 'Africa/Cairo')).toBe(true);
    expect(doseOpen('2026-12-02T09:01', at, 'Africa/Cairo')).toBe(false);
    expect(doseOpen('2026-12-01T22:00', at, 'Africa/Cairo')).toBe(true); // yesterday's
    expect(doseOpen('2026-12-03T08:00', at, 'Africa/Cairo')).toBe(false); // tomorrow's
  });
});
