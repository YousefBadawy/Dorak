import { describe, expect, it } from 'vitest';
import { ALL_COMPLAINTS, SPECIALTIES, complaintsFor, specialtyOf } from '../src/specialties';

describe('specialties', () => {
  it('reads free text in English and Arabic', () => {
    expect(specialtyOf('Pediatrician').id).toBe('pediatrics');
    expect(specialtyOf('Dentist').id).toBe('dentistry');
    expect(specialtyOf('ENT specialist').id).toBe('ent');
    expect(specialtyOf('Ear, nose and throat').id).toBe('ent');
    expect(specialtyOf('Orthopedic surgeon (spine)').id).toBe('orthopedics');
    expect(specialtyOf('أسنان').id).toBe('dentistry');
    expect(specialtyOf('أنف وأذن وحنجرة').id).toBe('ent');
    expect(specialtyOf('عظام').id).toBe('orthopedics');
    expect(specialtyOf('قلب').id).toBe('cardiology');
  });

  it('falls back to general practice', () => {
    expect(specialtyOf('').id).toBe('general');
    expect(specialtyOf(undefined).id).toBe('general');
    expect(specialtyOf('Something new').id).toBe('general');
    expect(specialtyOf('Family doctor').id).toBe('general');
  });

  it('gives each specialty its own complaints, each mapped to a visit reason', () => {
    expect(complaintsFor('Dentist').map((c) => c.id)).toContain('toothache');
    expect(complaintsFor('Dentist').map((c) => c.id)).not.toContain('fever');
    expect(complaintsFor('ENT').map((c) => c.id)).toContain('earache');
    expect(complaintsFor('Orthopedics').map((c) => c.id)).toContain('back');
    for (const s of SPECIALTIES) {
      expect(s.complaints.length).toBeGreaterThan(2);
      expect(new Set(s.complaints.map((c) => c.id)).size).toBe(s.complaints.length);
      for (const c of s.complaints) expect(['new', 'followup', 'results', 'procedure', 'urgent']).toContain(c.reason);
    }
    expect(new Set(ALL_COMPLAINTS.map((c) => c.id)).size).toBe(ALL_COMPLAINTS.length);
  });
});
