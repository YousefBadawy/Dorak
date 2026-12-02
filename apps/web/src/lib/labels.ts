import { SPECIALTIES } from '@dorak/core';
import type { I18n } from './i18n';

/*
 * Clinic details are typed by the admin, often in English ("Room 2", "Pediatrician", "Dr. Mona Hassan Clinic").
 * These show their common words in the app's language; names stay as typed.
 */
const ROOM = { en: 'Room', ar: 'غرفة', fr: 'Salle' } as const;

export const roomText = (room: string, i: I18n) => room.replace(/^room\b\s*/i, `${ROOM[i.lang] ?? ROOM.en} `);

/** A known specialty in Arabic ("Pediatrician" → "أطفال"); anything else, and English and French, as typed. */
export const specText = (spec: string, i: I18n) => {
  if (i.lang !== 'ar') return spec;
  const sp = SPECIALTIES.find((s) => s.id !== 'general' && s.match.test(spec));
  return sp ? sp.ar : spec;
};

/** "… Clinic" → "عيادة …" / "Clinique …". */
export const clinicText = (name: string, i: I18n) => {
  const m = /^(.*\S)\s+clinic$/i.exec(name.trim());
  if (!m || i.lang === 'en') return name;
  return i.lang === 'ar' ? `عيادة ${m[1]}` : `Clinique ${m[1]}`;
};
