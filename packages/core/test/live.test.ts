import { describe, expect, it } from 'vitest';
import { apply, createDemoState, liveContent, stageOf } from '../src';

const T0 = Date.UTC(2026, 10, 19, 16, 5); // 6:05 PM Cairo

describe('lock-screen content', () => {
  it('maps a waiting booking: position, minutes, eta and the leave-home time', () => {
    const r = apply(createDemoState(T0), { type: 'book', patientId: 'p-laila', rangeId: 'r1', reason: 'followup', source: 'app' }, T0);
    const c = liveContent(r.state, r.entryId!, T0)!;
    expect(c.ticket).toBe(22);
    expect(c.position).toBe(c.patientsAhead + 1);
    expect(c.patientsAhead).toBeGreaterThan(1);
    expect(c.stage).toBe('waiting');
    expect(c.etaEpoch).toBe(T0 + c.minutesLeft * 60_000);
    expect(c.leaveInMin).not.toBeNull();
    expect(c.step).toBe(0);
    expect(c.doctorName).toBe(r.state.doctor.name);
    expect(c.room).toBe(r.state.settings.room);
  });

  it('is "ready" with the doctor and null once the visit is over', () => {
    let s = createDemoState(T0);
    const id = s.nowId ?? s.order[0]!;
    if (s.entries[id]!.status === 'with_doctor') expect(liveContent(s, id, T0)).toMatchObject({ stage: 'ready', position: 0, step: 2, leaveInMin: null });
    s = apply(s, { type: 'cancel', entryId: s.order[0]! }, T0).state;
    expect(liveContent(s, Object.values(s.entries).find((e) => e.status === 'cancelled')!.id, T0)).toBeNull();
  });

  it('turns orange when at most one person is ahead', () => {
    expect(stageOf('checked_in', 3)).toBe('waiting');
    expect(stageOf('checked_in', 1)).toBe('next');
    expect(stageOf('booked', 0)).toBe('next');
    expect(stageOf('with_doctor', 0)).toBe('ready');
  });
});
