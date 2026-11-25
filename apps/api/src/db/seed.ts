import { createDemoState, type Session } from '@dorak/core';
import type { Repos } from './repos';

export const DEMO_CLINIC_ID = 'c-zamalek';
/** Development sign-ins for the demo clinic (codes are shown on screen outside production). */
export const DEV_STAFF = [
  { phone: '+201000000010', name: 'Salma (secretary)', role: 'secretary' },
  { phone: '+201000000020', name: 'Dr. Mona Hassan', role: 'doctor' },
] as const;

/**
 * Development only: when the database has no clinics, add the demo clinic so `npm run dev`
 * opens onto something real. Never called when NODE_ENV=production.
 */
export const seedDevClinic = async (repos: Repos): Promise<boolean> => {
  const demo = createDemoState(Date.now());
  if ((await repos.clinics.list({ includeInactive: true })).length) {
    // dev databases made before clinic locations existed: give the demo clinic its map pin
    const old = await repos.clinics.byId(DEMO_CLINIC_ID);
    if (old && old.clinic.lat === undefined) await repos.clinics.update(DEMO_CLINIC_ID, { clinic: { ...old.clinic, lat: demo.clinic.lat, lng: demo.clinic.lng } });
    return false;
  }
  const { id: _doctorId, ...doctor } = demo.doctor;
  const sessions: Session[] = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '17:00', end: '23:00' }));
  await repos.clinics.create({
    id: DEMO_CLINIC_ID,
    clinic: { name: demo.clinic.name, area: demo.clinic.area, address: demo.clinic.address, deskPhone: demo.clinic.deskPhone, lat: demo.clinic.lat, lng: demo.clinic.lng },
    doctor,
    settings: demo.settings,
    sessions,
    rangeMinutes: 60,
  });
  for (const s of DEV_STAFF) {
    const u = await repos.users.upsertByPhone(s.phone, s.name);
    await repos.clinics.addStaff(DEMO_CLINIC_ID, u.id, s.role);
  }
  return true;
};
