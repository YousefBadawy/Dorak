import { describe, expect, it } from 'vitest';
import { apply, createEvening, defaultSettings, sizeByRules, waitFor } from '../src';

describe('visit size by the rules', () => {
  it('grows with the problems listed before the first ·', () => {
    expect(sizeByRules('')).toBe('usual');
    expect(sizeByRules('Fever, Cough · 2–3 days · since Monday, at night')).toBe('usual');
    expect(sizeByRules('سخونية، كحة، صداع')).toBe('long');
    expect(sizeByRules('a, b, c, d, e')).toBe('extra');
  });
});

describe('the late end of an estimate', () => {
  it('reaches further for a clinic whose visits often run long, and is unchanged without real cases', () => {
    const now = Date.UTC(2026, 11, 1, 18);
    const highMin = (highByReason?: { new: number }) => {
      let s = createEvening({
        clinic: { id: 'c', name: '', area: '', address: '', deskPhone: '' },
        doctor: { id: 'd', name: 'Dr', specialty: '', fee: 0, phone: '', rating: 0, reviews: 0, years: 0, credentials: '' },
        settings: { ...defaultSettings(), highByReason }, sessions: [], rangeMinutes: 60,
      }, '2026-12-01');
      s = apply(s, { type: 'doctorArrived' }, now).state;
      let last = '';
      for (const name of ['A', 'B', 'C']) {
        const r = apply(s, { type: 'walkIn', name, reason: 'new' }, now);
        s = r.state;
        last = r.entryId!;
      }
      const w = waitFor(s, last, now)!;
      return [w.minutes, w.low, w.high];
    };
    const plain = highMin();
    const long = highMin({ new: 30 }); // two visits ahead, typical 15 min, 1 in 5 over 30
    expect(long.slice(0, 2)).toEqual(plain.slice(0, 2));
    expect(plain[2]).toBe(40); // 33 min + 15%
    expect(long[2]).toBe(55); // 33 + √(15² + 15²) = 54
  });
});
