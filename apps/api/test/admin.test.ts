import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, makeApp } from './helpers';

let t: Awaited<ReturnType<typeof makeApp>>;
beforeAll(async () => { t = await makeApp(); });
afterAll(() => t.close());

describe('admin: clinic details and deleting a clinic', () => {
  it('edits the doctor and clinic (tonight too), and deletes only without upcoming visits', async () => {
    const admin = await t.login(ADMIN, 'Admin');
    const c = await t.createClinic(admin.accessToken, 'c-edit');
    const day = t.tomorrow();
    const patient = await t.login('+201003000050', 'Nour Ali');
    const ev = await t.call('GET', `/api/clinics/c-edit/evenings/${day}`, undefined, patient.accessToken);
    expect(ev.body.state.doctor.name).toBe('Dr. Test');

    const { id: _id, ...clinic } = c.clinic;
    const edited = await t.call('PATCH', '/api/admin/clinics/c-edit',
      { clinic: { ...clinic, name: 'Nour Clinic' }, doctor: { name: 'Dr. Nour', specialty: 'Pediatrician', fee: 400 } }, admin.accessToken);
    expect(edited.status).toBe(200);
    const after = await t.call('GET', `/api/clinics/c-edit/evenings/${day}`, undefined, patient.accessToken);
    expect([after.body.state.doctor.name, after.body.state.clinic.name, after.body.state.doctor.fee]).toEqual(['Dr. Nour', 'Nour Clinic', 400]);

    // an upcoming visit blocks deleting; a patient can't delete at all
    const rangeId = after.body.state.ranges.at(-1).id;
    const b = await t.call('POST', `/api/clinics/c-edit/evenings/${day}/commands`, { command: { type: 'book', rangeId, reason: 'new', source: 'app' } }, patient.accessToken);
    expect((await t.call('DELETE', '/api/admin/clinics/c-edit', undefined, admin.accessToken)).body.error).toBe('clinic_has_bookings');
    expect((await t.call('DELETE', '/api/admin/clinics/c-edit', undefined, patient.accessToken)).status).toBe(403);
    await t.call('POST', `/api/clinics/c-edit/evenings/${day}/commands`, { command: { type: 'cancel', entryId: b.body.entryId } }, patient.accessToken);
    expect((await t.call('DELETE', '/api/admin/clinics/c-edit', undefined, admin.accessToken)).status).toBe(200);
    expect((await t.call('GET', '/api/clinics')).body.clinics.some((x: { id: string }) => x.id === 'c-edit')).toBe(false);
  });
});
