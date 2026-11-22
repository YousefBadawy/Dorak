import { describe, expect, it } from 'vitest';
import { adherence, doseHistory, healthScore, insightsFor, localDayKey, type MedReminder, type VitalReading } from '../src';

const now = new Date(2026, 10, 22, 21, 0); // 22 Nov 2026, 21:00 local
const DAY = 86_400_000;
const at = (daysAgo: number) => now.getTime() - daysAgo * DAY;
const bp = (id: string, sys: number, dia: number, daysAgo: number): VitalReading => ({ id, kind: 'bp', value: sys, value2: dia, at: at(daysAgo) });
const key = (daysAgo: number, t: string) => `${localDayKey(new Date(at(daysAgo)))}T${t}`;

describe('home health', () => {
  it('counts doses per day and skips doses later today', () => {
    const r: MedReminder = { id: 'm', name: 'A', dose: '', times: ['08:00', '22:00'], taken: [key(0, '08:00'), key(1, '08:00'), key(1, '22:00')], active: true };
    const h = doseHistory([r], now, 2);
    expect(h).toEqual([{ day: localDayKey(new Date(at(1))), expected: 2, taken: 2 }, { day: localDayKey(now), expected: 1, taken: 1 }]);
    expect(adherence(h).pct).toBe(100);
  });

  it('respects a plan\'s from/until dates', () => {
    const r: MedReminder = { id: 'm', name: 'A', dose: '', times: ['08:00'], taken: [], active: true, from: localDayKey(now) };
    expect(adherence(doseHistory([r], now)).expected).toBe(1);
  });

  it('flags a high average blood pressure and a very high single reading', () => {
    const high = insightsFor({ vitals: [bp('1', 138, 88, 3), bp('2', 136, 86, 2), bp('3', 140, 84, 1)] }, now);
    expect(high[0]).toMatchObject({ id: 'bpHigh', tone: 'watch', vars: { v: '138/86' } });
    const crisis = insightsFor({ vitals: [bp('1', 185, 100, 0)] }, now);
    expect(crisis[0]).toMatchObject({ id: 'bpVeryHigh', tone: 'alert' });
  });

  it('puts alerts first and praises a normal week', () => {
    const v: VitalReading[] = [bp('1', 120, 80, 1), { id: '2', kind: 'spo2', value: 88, at: at(0) }];
    expect(insightsFor({ vitals: v }, now)[0]?.id).toBe('spo2VeryLow');
    const ok = insightsFor({ vitals: [bp('1', 120, 80, 1), { id: '2', kind: 'pulse', value: 70, at: at(0) }] }, now);
    expect(ok.map((x) => x.id)).toContain('allNormal');
  });

  it('ignores family members\' readings', () => {
    expect(insightsFor({ vitals: [{ ...bp('1', 190, 125, 0), forName: 'Son' }] }, now).map((x) => x.id)).not.toContain('bpVeryHigh');
  });

  it('scores only the parts that apply', () => {
    expect(healthScore({}, now).score).toBeNull();
    const s = healthScore({ vitals: [bp('1', 120, 80, 0), bp('2', 150, 95, 1)] }, now);
    // latest bp is normal (100), logged on 2 of the last 7 days (67) -> (100*0.4 + 67*0.2) / 0.6
    expect(s.parts).toMatchObject({ meds: null, inRange: 100, logging: 67 });
    expect(s.score).toBe(89);
  });
});
