import { describe, expect, it } from 'vitest';
import { sizeByRules } from '../src';

describe('visit size by the rules', () => {
  it('grows with the problems listed before the first ·', () => {
    expect(sizeByRules('')).toBe('usual');
    expect(sizeByRules('Fever, Cough · 2–3 days · since Monday, at night')).toBe('usual');
    expect(sizeByRules('سخونية، كحة، صداع')).toBe('long');
    expect(sizeByRules('a, b, c, d, e')).toBe('extra');
  });
});
