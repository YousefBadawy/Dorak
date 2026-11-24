import { describe, expect, it } from 'vitest';
import { distanceKm, straightLineMinutes } from '../src/geo';

const zamalek = { lat: 30.0626, lng: 31.2197 };
const tahrir = { lat: 30.0444, lng: 31.2357 };

describe('geo', () => {
  it('measures a short Cairo hop', () => {
    expect(distanceKm(zamalek, tahrir)).toBeGreaterThan(2.3);
    expect(distanceKm(zamalek, tahrir)).toBeLessThan(2.7);
  });
  it('turns distance into city drive minutes at 25 km/h, at least 1', () => {
    expect(straightLineMinutes(zamalek, tahrir)).toBe(7); // ~2.55 km = 6.1 min, rounded up
    expect(straightLineMinutes(zamalek, zamalek)).toBe(1);
  });
});
