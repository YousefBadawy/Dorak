import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, dayKey } from '@dorak/core';
import { ADMIN, makeApp } from './helpers';

const ALL_DAY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '00:00' }));
let t: Awaited<ReturnType<typeof makeApp>>;
let admin: string, desk: string, doctor: string, patient: string;
const today = dayKey(Date.now(), 'Africa/Cairo');

const cmd = (token: string, command: unknown) => t.call('POST', '/api/clinics/c-me/evenings/current/commands', { command }, token);
const numbers = (token?: string, q = '') => t.call('GET', `/api/clinics/c-me/analytics${q}`, undefined, token);

beforeAll(async () => {
  t = await makeApp();
  admin = (await t.login(ADMIN)).accessToken;
  await t.createClinic(admin, 'c-me', { sessions: ALL_DAY });
  for (const [phone, role] of [['+201002000001', 'secretary'], ['+201002000002', 'doctor'], ['+201002000003', 'owner']]) {
    expect((await t.call('POST', '/api/admin/clinics/c-me/staff', { phone, name: role, role }, admin)).status).toBe(200);
  }
  desk = (await t.login('+201002000001')).accessToken;
  doctor = (await t.login('+201002000002')).accessToken;
  patient = (await t.login('+201003000001', 'Laila')).accessToken;
});
afterAll(() => t.close());

describe('GET /api/clinics/:id/analytics', () => {
  it('is only for the clinic\'s doctor', async () => {
    const owner = (await t.login('+201002000003')).accessToken;
    expect((await numbers()).status).toBe(401);
    for (const who of [desk, patient, admin, owner]) expect((await numbers(who)).status).toBe(403);
    expect((await numbers(doctor)).body).toMatchObject({ ok: true, seen: 0, enough: false, ratings: null, similar: null });
    expect((await numbers(doctor, '?days=5000')).status).toBe(400);
  });

  it('counts what the desk recorded, and only the desk records it', async () => {
    const { entryId } = (await cmd(desk, { type: 'walkIn', name: 'Omar', phone: '+201005550001', reason: 'new' })).body;
    expect((await cmd(patient, { type: 'setPaid', entryId, amount: 1 })).status).toBe(403);
    expect((await cmd(doctor, { type: 'setPaid', entryId, amount: 1 })).status).toBe(403);
    expect((await cmd(desk, { type: 'setPaid', entryId, amount: -5 })).status).toBe(400);
    expect((await cmd(desk, { type: 'setPaid', entryId, amount: 250 })).body.ok).toBe(true);
    await cmd(desk, { type: 'doctorArrived' });
    await cmd(desk, { type: 'callNext', by: 'desk' });
    await cmd(desk, { type: 'finishVisit', by: 'desk' });
    const { body } = await numbers(doctor);
    expect(body).toMatchObject({ seen: 1, income: { collected: 250, recorded: 1, missing: 0 }, days: [{ day: today, seen: 1, collected: 250 }] });
  });

  it('keeps stars given on WhatsApp, and shows ratings only from three patients on', async () => {
    const rate = (phone: string, stars: number) => t.call('POST', '/dev/whatsapp/inbound', { phone, text: '★', buttonId: `rate:${stars}`, clinicId: 'c-me' });
    await rate('+201005550001', 5);
    expect((await t.db.one<{ rating: number }>('SELECT rating FROM visits WHERE clinic_id = $1', ['c-me']))!.rating).toBe(5);
    expect((await numbers(doctor)).body.ratings).toBeNull();
    for (const n of [2, 3]) {
      await cmd(desk, { type: 'walkIn', name: `P${n}`, phone: `+20100555000${n}`, reason: 'new' });
      await cmd(desk, { type: 'callNext', by: 'desk' });
      await cmd(desk, { type: 'finishVisit', by: 'desk' });
      await rate(`+20100555000${n}`, 4);
    }
    expect((await numbers(doctor)).body.ratings).toEqual({ count: 3, avg: 4.3, stars: [1, 2, 0, 0, 0] });
  });

  it('compares with similar clinics only when five others are busy, and only as an average', async () => {
    const day = addDays(today, -1);
    const add = async (n: number) => {
      const id = `c-peer${n}`;
      await t.createClinic(admin, id);
      await t.db.query(`INSERT INTO evenings (clinic_id, day, state, version) VALUES ($1, $2, '{}', 1)`, [id, day]);
      for (let k = 0; k < 25; k++) {
        await t.db.query(
          `INSERT INTO bookings (clinic_id, day, entry_id, live_code, token, name, status, reason, source) VALUES ($1, $2, $3, $4, 1, 'x', $5, 'new', 'app')`,
          [id, day, `e${k}`, `${id}-${k}`, k < 20 ? 'done' : 'no_show'],
        );
      }
      const user = await t.ctx.repos.users.upsertByPhone(`+20100666000${n}`, 'x');
      await t.db.query(
        `INSERT INTO visits (user_id, clinic_id, day, entry_id, date, doctor, for_name, reason, waited_min) VALUES ($1, $2, $3, 'e0', $3, 'd', 'x', 'new', $4)`,
        [user.id, id, day, n * 10],
      );
    };
    for (const n of [1, 2, 3, 4]) await add(n);
    expect((await numbers(doctor)).body.similar).toBeNull();
    await add(5);
    const { similar } = (await numbers(doctor)).body;
    expect(similar.others).toEqual({ waitMin: 30, noShowPct: 20 });
    expect(similar.you.noShowPct).toBe(0);
  });
});
