import { createDemoStates, type ClinicState, type Session } from '@dorak/core';
import type { Repos } from './repos';

export const DEMO_CLINIC_ID = 'c-zamalek';
/** Development sign-ins for the demo clinic (codes are shown on screen outside production). */
export const DEV_STAFF = [
  { phone: '+201000000010', name: 'Salma (secretary)', role: 'secretary' },
  { phone: '+201000000020', name: 'Dr. Mona Hassan', role: 'doctor' },
] as const;
/** Development only: POST /dev/login signs in as Dr. Mona with no number and no code, and also makes her admin and secretary. */
export const DEV_EVERYONE = DEV_STAFF[1];

/**
 * Development only: the demo clinics (Dr. Mona's and three more doctors), so `npm run dev` opens onto
 * something real. Returns the demo evening of each clinic it just created. A database that has clinics
 * but not the demo one is someone's own data and is left alone. Never called when NODE_ENV=production.
 */
export const seedDevClinics = async (repos: Repos): Promise<ClinicState[]> => {
  const demos = createDemoStates(Date.now());
  const have = new Set((await repos.clinics.list({ includeInactive: true })).map((c) => c.clinic.id));
  if (have.size && !have.has(DEMO_CLINIC_ID)) return [];
  // dev databases made before clinic locations existed: give the demo clinic its map pin
  const old = have.has(DEMO_CLINIC_ID) ? await repos.clinics.byId(DEMO_CLINIC_ID) : undefined;
  if (old && old.clinic.lat === undefined) await repos.clinics.update(DEMO_CLINIC_ID, { clinic: { ...old.clinic, lat: demos[0]!.clinic.lat, lng: demos[0]!.clinic.lng } });

  const sessions: Session[] = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '17:00', end: '23:00' }));
  const made = demos.filter((d) => !have.has(d.clinic.id));
  for (const demo of made) {
    const { id: _doctorId, ...doctor } = demo.doctor;
    const { id, ...clinic } = demo.clinic;
    await repos.clinics.create({ id, clinic, doctor, settings: demo.settings, sessions, rangeMinutes: 60 });
    if (id !== DEMO_CLINIC_ID) continue;
    for (const s of DEV_STAFF) {
      const u = await repos.users.upsertByPhone(s.phone, s.name);
      await repos.clinics.addStaff(DEMO_CLINIC_ID, u.id, s.role);
    }
  }
  return made;
};
