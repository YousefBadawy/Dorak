import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, makeApp } from './helpers';

let t: Awaited<ReturnType<typeof makeApp>>;
let admin: Awaited<ReturnType<typeof t.login>>;
let secretary: Awaited<ReturnType<typeof t.login>>;
let doctor: Awaited<ReturnType<typeof t.login>>;
let patient: Awaited<ReturnType<typeof t.login>>;
let other: Awaited<ReturnType<typeof t.login>>;
let day: string;

beforeAll(async () => {
  t = await makeApp();
  admin = await t.login(ADMIN, 'Admin');
  await t.createClinic(admin.accessToken);
  expect((await t.call('POST', '/api/admin/clinics/c-test/staff', { phone: '+201002000001', name: 'Sec', role: 'secretary' }, admin.accessToken)).status).toBe(200);
  expect((await t.call('POST', '/api/admin/clinics/c-test/staff', { phone: '+201002000002', name: 'Doc', role: 'doctor' }, admin.accessToken)).status).toBe(200);
  secretary = await t.login('+201002000001');
  doctor = await t.login('+201002000002');
  patient = await t.login('+201003000001', 'Laila Ahmed');
  other = await t.login('+201003000002', 'Someone Else');
  day = t.tomorrow();
});
afterAll(() => t.close());

const cmd = (token: string, command: unknown, d = day) => t.call('POST', `/api/clinics/c-test/evenings/${d}/commands`, { command }, token);

describe('clinic setup', () => {
  it('stores a doctor photo (https or an app file only) and shows it to patients', async () => {
    const base = { name: 'Dr. Test', specialty: 'GP', fee: 300 };
    expect((await t.call('PATCH', '/api/admin/clinics/c-test', { doctor: { ...base, photo: 'javascript:alert(1)' } }, admin.accessToken)).status).toBe(400);
    expect((await t.call('PATCH', '/api/admin/clinics/c-test', { doctor: { ...base, photo: '/doctors/test.jpg' } }, admin.accessToken)).status).toBe(200);
    const list = await t.call('GET', '/api/clinics');
    expect(list.body.clinics.find((c: any) => c.id === 'c-test').doctor.photo).toBe('/doctors/test.jpg');
    expect((await t.call('PATCH', '/api/admin/clinics/c-test', { doctor: { ...base, photo: '' } }, admin.accessToken)).status).toBe(200);
  });

  it('stores the clinic location (both numbers or neither) and shows it to patients', async () => {
    const base = { name: 'Test Clinic', area: 'Dokki', address: '1 Test St', deskPhone: '+20233333333' };
    const evening = () => t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, patient.accessToken);
    expect((await evening()).body.state.clinic.lat).toBeUndefined(); // the evening exists before the pin is set
    expect((await t.call('PATCH', '/api/admin/clinics/c-test', { clinic: { ...base, lat: 30.06 } }, admin.accessToken)).status).toBe(400);
    expect((await t.call('PATCH', '/api/admin/clinics/c-test', { clinic: { ...base, lat: 95, lng: 31.2 } }, admin.accessToken)).status).toBe(400);
    expect((await t.call('PATCH', '/api/admin/clinics/c-test', { clinic: { ...base, lat: 30.0626, lng: 31.2197 } }, admin.accessToken)).status).toBe(200);
    const c = (await t.call('GET', '/api/clinics')).body.clinics.find((x: { id: string }) => x.id === 'c-test');
    expect([c.lat, c.lng]).toEqual([30.0626, 31.2197]);
    expect((await evening()).body.state.clinic).toMatchObject({ lat: 30.0626, lng: 31.2197 }); // tonight's map shows it at once
    expect((await t.call('PATCH', '/api/admin/clinics/c-test', { clinic: base }, admin.accessToken)).status).toBe(200);
    const cleared = (await t.call('GET', '/api/clinics')).body.clinics.find((x: { id: string }) => x.id === 'c-test');
    expect(cleared.lat).toBeUndefined();
  });

  it('only admins create clinics', async () => {
    const r = await t.call('POST', '/api/admin/clinics', { clinic: { name: 'X', area: '', address: '', deskPhone: '' }, doctor: { name: 'D', specialty: '', fee: 0 } }, patient.accessToken);
    expect(r.status).toBe(403);
  });

  it('lists clinics publicly without staff phone numbers', async () => {
    const r = await t.call('GET', '/api/clinics');
    expect(r.status).toBe(200);
    const c = r.body.clinics.find((x: { id: string }) => x.id === 'c-test');
    expect(c.doctor.name).toBe('Dr. Test');
    expect(c.doctor.phone).toBeUndefined();
    expect(c.openDays).toContain(day);
    expect(c).toHaveProperty('live'); // tonight's line, or null before the evening exists
  });

  it('staff roles come back on login', async () => {
    const me = await t.call('GET', '/api/me', undefined, secretary.accessToken);
    expect(me.body.roles).toEqual([{ clinicId: 'c-test', role: 'secretary' }]);
  });
});

describe('booking and roles', () => {
  let entryId: string;

  it('a patient books for themselves; the booking is theirs whatever they send', async () => {
    const r = await cmd(patient.accessToken, {
      type: 'book', patientId: other.user.id, phone: '+201009999999', rangeId: 'r19', reason: 'followup', note: 'cough', source: 'desk',
    });
    expect(r.body.ok).toBe(true);
    entryId = r.body.entryId;
    const desk = await t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, secretary.accessToken);
    const e = desk.body.state.entries[entryId];
    expect(e.patientId).toBe(patient.user.id);
    expect(e.phone).toBe('+201003000001');
    expect(e.source).toBe('app');
    expect(e.name).toBe('Laila Ahmed');
  });

  it('shows up in "my bookings" with a live link that works without login', async () => {
    const mine = await t.call('GET', '/api/me/bookings', undefined, patient.accessToken);
    expect(mine.body.bookings).toHaveLength(1);
    const live = await t.call('GET', `/api/live/${mine.body.bookings[0].liveCode}`);
    expect(live.status).toBe(200);
    expect(live.body.firstName).toBe('Laila');
    expect(live.body.clinic).toBe('Test Clinic');
  });

  it('the public doctor card shows the line as lengths only', async () => {
    const c = (await t.call('GET', '/api/clinics')).body.clinics.find((x: { id: string }) => x.id === 'c-test');
    expect(c.openDays).toContain(c.preview.day);
    expect(c.preview.slots.some((x: { full: boolean; seenAt: number }) => !x.full && x.seenAt > 0)).toBe(true);
    const text = JSON.stringify(c.preview);
    expect(text).not.toContain('Laila');
    expect(text).not.toContain('+20100300');
  });

  it('other patients see the line anonymised; the desk sees names', async () => {
    const theirs = await t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, other.accessToken);
    expect(theirs.body.role).toBe('patient');
    expect(theirs.body.state.entries[entryId].name).toMatch(/^Patient #/);
    expect(theirs.body.state.entries[entryId].phone).toBe('');
    expect(theirs.body.state.salt).toBeUndefined();
    const anon = await t.call('GET', `/api/clinics/c-test/evenings/${day}`);
    expect(anon.body.state.entries[entryId].liveCode).toBe('');
  });

  it('patients cannot touch other bookings or check themselves in', async () => {
    expect((await cmd(other.accessToken, { type: 'cancel', entryId })).status).toBe(403);
    expect((await cmd(patient.accessToken, { type: 'checkIn', entryId })).status).toBe(403);
    expect((await cmd(patient.accessToken, { type: 'updateProfile', patientId: patient.user.id, patch: {} })).body.error).toBe('use_profile_api');
    expect((await cmd(patient.accessToken, { type: 'inbound', phone: '+201003000001', text: 'hi' })).body.error).toBe('use_webhook');
  });

  it('"I\'m here" from the app waits for the secretary, who checks in', async () => {
    expect((await cmd(patient.accessToken, { type: 'claimHere', entryId, via: 'whatsapp' })).body.ok).toBe(true);
    let s = (await t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, secretary.accessToken)).body.state;
    expect(s.entries[entryId].status).toBe('here_claimed');
    expect((await cmd(doctor.accessToken, { type: 'checkIn', entryId })).status).toBe(403);
    expect((await cmd(secretary.accessToken, { type: 'checkIn', entryId })).body.ok).toBe(true);
    s = (await t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, secretary.accessToken)).body.state;
    expect(s.entries[entryId].status).toBe('checked_in');
  });

  it('the doctor runs the visit; the visit lands in the patient history once', async () => {
    expect((await cmd(doctor.accessToken, { type: 'doctorArrived' })).body.ok).toBe(true);
    expect((await cmd(doctor.accessToken, { type: 'callNext', by: 'doctor' })).body.ok).toBe(true);
    expect((await cmd(doctor.accessToken, { type: 'finishVisit', by: 'doctor' })).body.ok).toBe(true);
    expect((await cmd(doctor.accessToken, { type: 'finishVisit', by: 'doctor' })).body.ok).toBe(true); // no one in the room: no-op
    const visits = await t.call('GET', '/api/me/visits', undefined, patient.accessToken);
    expect(visits.body.visits).toHaveLength(1);
    expect(visits.body.visits[0]).toMatchObject({ doctor: 'Dr. Test', forName: 'Laila Ahmed', reason: 'followup', note: 'cough' });
    const rate = (stars: number, token = patient.accessToken) => t.call('POST', '/api/me/visit-rating', { clinicId: 'c-test', day, entryId, stars }, token);
    expect((await rate(5)).status).toBe(200);
    expect((await rate(6)).status).toBe(400);
    expect((await rate(4, other.accessToken)).status).toBe(404); // only your own visit
    const mine = await t.call('GET', '/api/me/bookings', undefined, patient.accessToken);
    expect(mine.body.bookings[0].status).toBe('done');
  });

  it('rejects unknown commands, bad input and days outside the window', async () => {
    expect((await cmd(secretary.accessToken, { type: 'explode' })).status).toBe(400);
    expect((await cmd(secretary.accessToken, { type: 'walkIn', name: '', reason: 'new' })).status).toBe(400);
    expect((await cmd(secretary.accessToken, { type: 'walkIn', name: 'A', phone: 'xyz', reason: 'new' })).status).toBe(400);
    expect((await cmd(patient.accessToken, { type: 'tick' }, '2020-01-01')).body.error).toBe('day_closed');
    expect((await cmd(patient.accessToken, { type: 'tick' }, '2099-01-01')).body.error).toBe('day_out_of_range');
  });
});

describe('desk bookings link to accounts', () => {
  it('a walk-in with a phone becomes an account; signing in later shows the same history', async () => {
    const r = await cmd(secretary.accessToken, { type: 'walkIn', name: 'Hany Ramzy', phone: '01004445556', reason: 'results' });
    expect(r.body.ok).toBe(true);
    const s = (await t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, secretary.accessToken)).body.state;
    const e = s.entries[r.body.entryId];
    expect(e.phone).toBe('+201004445556');
    const hany = await t.login('+201004445556');
    expect(e.patientId).toBe(hany.user.id);
    expect(hany.user).toMatchObject({ phone: '+201004445556' });
    const me = await t.call('GET', '/api/me', undefined, hany.accessToken);
    expect(me.body.user.name).toBe('Hany Ramzy');
  });
});

describe('doctor list under load', () => {
  it('is built once and shared for a few seconds, then built again', async () => {
    let clock = Date.now();
    const a = await makeApp({ now: () => clock, config: { clinicListMs: 5000 } });
    try {
      const admin = await a.login(ADMIN, 'Admin');
      await a.createClinic(admin.accessToken, 'c-one');
      expect((await a.call('GET', '/api/clinics')).body.clinics.map((c: { id: string }) => c.id)).toEqual(['c-one']);
      await a.createClinic(admin.accessToken, 'c-two');
      expect((await a.call('GET', '/api/clinics')).body.clinics).toHaveLength(1); // still the shared copy
      clock += 5000;
      expect((await a.call('GET', '/api/clinics')).body.clinics).toHaveLength(2);
    } finally {
      await a.close();
    }
  });
});
