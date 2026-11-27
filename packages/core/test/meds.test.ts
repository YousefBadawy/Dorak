import { describe, expect, it } from 'vitest';
import { dueDoses, weekDone, type MedReminder } from '../src';

const at = (iso: string) => Date.parse(iso); // UTC; Cairo is UTC+2 in November
const med = (over: Partial<MedReminder> = {}): MedReminder => ({ id: 'm1', name: 'Metformin', dose: '500 mg', times: ['09:00', '21:30'], taken: [], active: true, ...over });

describe('doses due for an alert', () => {
  it('is due from its time for 15 minutes, in the patient\'s time zone', () => {
    expect(dueDoses([med()], at('2026-11-25T06:59:00Z'), 'Africa/Cairo')).toHaveLength(0); // 08:59 Cairo
    expect(dueDoses([med()], at('2026-11-25T07:00:00Z'), 'Africa/Cairo').map((d) => d.slot)).toEqual(['2026-11-25T09:00']);
    expect(dueDoses([med()], at('2026-11-25T07:14:00Z'), 'Africa/Cairo')).toHaveLength(1);
    expect(dueDoses([med()], at('2026-11-25T07:15:00Z'), 'Africa/Cairo')).toHaveLength(0);
  });

  it('skips doses already taken or skipped, paused medicines and plans outside their dates', () => {
    const now = at('2026-11-25T07:05:00Z');
    expect(dueDoses([med({ taken: ['2026-11-25T09:00'] })], now, 'Africa/Cairo')).toHaveLength(0);
    expect(dueDoses([med({ skipped: ['2026-11-25T09:00'] })], now, 'Africa/Cairo')).toHaveLength(0);
    expect(dueDoses([med({ active: false })], now, 'Africa/Cairo')).toHaveLength(0);
    expect(dueDoses([med({ until: '2026-11-24' })], now, 'Africa/Cairo')).toHaveLength(0);
    expect(dueDoses([med({ from: '2026-11-25' })], now, 'Africa/Cairo')).toHaveLength(1);
  });
});

describe('the week of doses', () => {
  it('starts on Saturday and marks a day done only when every dose that day was taken', () => {
    const now = at('2026-11-25T08:00:00Z'); // Wednesday in Cairo
    const list = [med({ taken: ['2026-11-21T09:00', '2026-11-21T21:30', '2026-11-22T09:00', '2026-11-25T09:00', '2026-11-25T21:30'] })];
    const w = weekDone(list, now, 'Africa/Cairo');
    expect(w.days[0]).toBe('2026-11-21');
    expect(w.today).toBe(4);
    expect(w.done).toEqual([true, false, false, false, true, false, false]); // Sunday missed one; Thursday is still to come
  });
  it('is not done on a day with no doses', () => {
    expect(weekDone([], at('2026-11-25T08:00:00Z'), 'Africa/Cairo').done.every((d) => !d)).toBe(true);
  });
});
