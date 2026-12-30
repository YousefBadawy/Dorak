import { expect, it } from 'vitest';
import { apply, createDemoState, type Command } from '../src';

const now = Date.parse('2026-11-19T17:00:00Z');

it('sends the Google link to every patient after the visit, once the clinic has one', () => {
  const finished = (reviewUrl?: string) => {
    let s = createDemoState(now);
    s.doctor.reviewUrl = reviewUrl;
    const run = (c: Command) => { const r = apply(s, c, now); s = r.state; return r; };
    run({ type: 'doctorArrived' });
    if (!s.nowId) {
      run({ type: 'checkIn', entryId: s.order[0]! });
      run({ type: 'callNext', by: 'doctor' });
    }
    return run({ type: 'finishVisit', by: 'doctor' }).notices.map((n) => n.text).join();
  };
  expect(finished('https://g.page/r/abc/review')).toContain('https://g.page/r/abc/review');
  expect(finished()).not.toMatch(/Google|جوجل/);
});
