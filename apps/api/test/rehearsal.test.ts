import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, createEvening, dayKey } from '@dorak/core';
import { ADMIN, makeApp } from './helpers';

const MIN = 60_000;
const now = Date.parse('2026-11-19T10:00:00Z'); // noon in Cairo, so no test depends on the hour it runs at
const today = dayKey(now, 'Africa/Cairo');
const day = addDays(today, 1);
let clock = now;
let t: Awaited<ReturnType<typeof makeApp>>;
let desk: string, doctor: string, patient: string;

const at = (token: string, command: unknown) => t.call('POST', `/api/clinics/c-me/evenings/${day}/commands`, { command }, token);
const rehearsal = async (token: string) => t.call('GET', '/api/clinics/c-me/rehearsal', undefined, token);
const evening = async () => (await t.ctx.repos.evenings.get('c-me', day))!.state;

beforeAll(async () => {
  t = await makeApp({ now: () => clock });
  const admin = (await t.login(ADMIN)).accessToken;
  await t.createClinic(admin, 'c-me', { sessions: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '18:00', end: '21:00' })) });
  for (const [phone, role] of [['+201002000001', 'secretary'], ['+201002000002', 'doctor']]) {
    await t.call('POST', '/api/admin/clinics/c-me/staff', { phone, name: role, role }, admin);
  }
  desk = (await t.login('+201002000001')).accessToken;
  doctor = (await t.login('+201002000002')).accessToken;
  patient = (await t.login('+201003000001', 'Laila')).accessToken;
});
afterAll(() => t.close());

describe('GET /api/clinics/:id/rehearsal', () => {
  it('is only for the doctor, and says how much history is missing', async () => {
    for (const who of [desk, patient]) expect((await rehearsal(who)).status).toBe(403);
    expect((await rehearsal(doctor)).body).toEqual({ ok: true, rehearsal: null });
    const { ranges } = await (async () => (await t.call('GET', `/api/clinics/c-me/evenings/${day}`, undefined, desk)).body.state)();
    for (let n = 1; n <= 5; n++) {
      const r = await at(desk, { type: 'book', name: `P${n}`, phone: `+20100900000${n}`, rangeId: ranges[0].id, reason: 'followup', source: 'desk' });
      expect(r.body.ok).toBe(true);
    }
    expect((await rehearsal(doctor)).body.rehearsal).toMatchObject({ day, plan: null, change: null, have: { evenings: 0, visits: 0 }, patients: 5 });
  });

  it('suggests a move the doctor can send; the patient decides on WhatsApp', async () => {
    const cfg = (await t.ctx.repos.clinics.byId('c-me'))!;
    for (let n = 1; n <= 8; n++) {
      const s = createEvening(cfg, addDays(today, -n), 'x');
      const start = s.ranges[0]!.start;
      s.doctorStatus = { status: 'in', lateMin: 0, arrivedAt: start };
      for (let k = 0; k < 5; k++) {
        const called = start + k * 18 * MIN;
        s.entries[`h${k}`] = {
          id: `h${k}`, token: k, patientId: '', name: 'x', phone: '', source: 'app', rangeId: s.ranges[0]!.id, reason: 'followup', note: '', expectedMin: 9, status: 'done',
          pushes: 0, lateMoves: 0, urgent: false, asked: {}, liveCode: '', times: { booked: 0, checkedIn: start + k * 9 * MIN, called, finished: called + 18 * MIN },
        };
      }
      await t.ctx.repos.evenings.insert('c-me', addDays(today, -n), s);
    }
    const { change, plan } = (await rehearsal(doctor)).body.rehearsal;
    expect(change.kind).toBe('move');
    expect(change.after.waitMin).toBeLessThan(plan.waitMin);

    const offer = { type: 'offerRange', entryId: change.entryId, rangeId: change.to.id };
    expect((await at(patient, offer)).status).toBe(403);
    expect((await at(doctor, offer)).body.ok).toBe(true);
    expect((await rehearsal(doctor)).body.rehearsal).toMatchObject({ change: null, asked: [{ name: change.name }] });
    expect((await evening()).entries[change.entryId]!.rangeId).toBe(change.from.id);

    // the answer comes to tonight's chat but is about tomorrow's visit
    const phone = (await evening()).entries[change.entryId]!.phone;
    await t.call('POST', '/dev/whatsapp/inbound', { phone, text: 'نعم', clinicId: 'c-me' });
    expect((await evening()).entries[change.entryId]).toMatchObject({ rangeId: change.to.id });
  });

  it('frees the held time of a later day when nobody answers', async () => {
    const s = await evening();
    const e = Object.values(s.entries).find((x) => x.rangeId === s.ranges[0]!.id)!;
    expect((await at(desk, { type: 'offerRange', entryId: e.id, rangeId: s.ranges[1]!.id })).body.ok).toBe(true);
    await t.tick();
    expect((await evening()).entries[e.id]!.offer).toBeDefined();
    clock = now + 13 * 60 * MIN;
    await t.tick();
    expect((await evening()).entries[e.id]!.offer).toBeUndefined();
    clock = now;
  });

  it('answers only for the patient who holds the visit', async () => {
    const s = await evening();
    const other = Object.values(s.entries)[0]!;
    expect((await at(patient, { type: 'wantEarlier', entryId: other.id, on: true })).body.ok).toBeFalsy();
  });
});
