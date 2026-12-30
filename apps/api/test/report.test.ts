import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, createEvening, dayKey } from '@dorak/core';
import { ADMIN, makeApp } from './helpers';

const MIN = 60_000;
const now = Date.parse('2026-11-19T20:00:00Z'); // 10 PM in Cairo
const today = dayKey(now, 'Africa/Cairo');
let clock = now;
let t: Awaited<ReturnType<typeof makeApp>>;
let doctor: string, desk: string;
const report = async (token: string) => t.call('GET', '/api/clinics/c-me/report', undefined, token);

beforeAll(async () => {
  t = await makeApp({ now: () => clock });
  const admin = (await t.login(ADMIN)).accessToken;
  await t.createClinic(admin, 'c-me', { sessions: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '18:00', end: '21:00' })) });
  for (const [phone, role] of [['+201002000001', 'secretary'], ['+201002000002', 'doctor'], ['+201002000003', 'owner']]) {
    await t.call('POST', '/api/admin/clinics/c-me/staff', { phone, name: role, role }, admin);
  }
  const s1 = await t.login('+201002000001'), s2 = await t.login('+201002000002'), s3 = await t.login('+201002000003');
  desk = s1.accessToken;
  doctor = s2.accessToken;
  for (const [s, name] of [[s1, 'desk'], [s2, 'doctor'], [s3, 'owner']] as const) await t.call('POST', '/api/me/push-tokens', { token: `${name}-phone-token`, platform: 'android' }, s.accessToken);

  const cfg = (await t.ctx.repos.clinics.byId('c-me'))!;
  for (const [n, status] of [[0, 'checked_in'], [3, 'done']] as const) {
    const s = createEvening(cfg, addDays(today, -n), 'x');
    const start = s.ranges[0]!.start;
    s.doctorStatus = { status: 'in', lateMin: 0, arrivedAt: start + 25 * MIN };
    for (let k = 0; k < 6; k++) {
      const called = start + (25 + k * 10) * MIN;
      s.entries[`h${k}`] = {
        id: `h${k}`, token: k, patientId: '', name: 'x', phone: '', source: 'app', rangeId: s.ranges[0]!.id, reason: 'followup', note: '', expectedMin: 9, status: k === 5 ? status : k === 4 ? 'no_show' : 'done',
        pushes: 0, lateMoves: 0, urgent: false, asked: {}, liveCode: '', paid: k < 3 ? 350 : undefined, times: { booked: 0, checkedIn: called, called, finished: called + 9 * MIN },
      };
    }
    await t.ctx.repos.evenings.insert('c-me', addDays(today, -n), s);
  }
});
afterAll(() => t.close());

describe('the nightly report', () => {
  it('waits until everyone is seen, then tells the doctor once, without the income', async () => {
    await t.tick();
    expect(t.pushSent).toEqual([]);
    expect((await report(doctor)).body.report.day).toBe(addDays(today, -3)); // the last finished one

    const row = (await t.ctx.repos.evenings.get('c-me', today))!;
    row.state.entries.h5!.status = 'done';
    await t.ctx.repos.evenings.overwrite('c-me', today, row.state);
    await t.tick();
    await t.tick();
    expect(t.pushSent.map((p) => p.token)).toEqual(['doctor-phone-token']);
    expect(t.pushSent[0]!.body).toContain('5 seen, 1 didn’t come');
    expect(t.pushSent[0]!.body).not.toMatch(/1,?050|350/);
    expect(t.whatsappSent).toEqual([]);
    expect((await report(doctor)).body.report).toEqual({ day: today, seen: 5, missed: 1, collected: 1050, missing: 2, tip: { id: 'start', value: 25 } });
  });

  it('lets only the doctor set a Google link, and only a Google one', async () => {
    const put = (token: string, url: string) => t.call('PUT', '/api/clinics/c-me/review-link', { url }, token);
    expect((await put(desk, 'https://g.page/r/abc/review')).status).toBe(403);
    for (const bad of ['https://evil.example/google.com/', 'https://google.com.evil.example/x', 'javascript:alert(1)', 'http://g.page/r/abc']) expect((await put(doctor, bad)).body.error).toBe('not_google_link');
    const link = async () => (await t.call('GET', '/api/clinics/c-me/evenings/current', undefined, doctor)).body.state.doctor.reviewUrl;
    await put(doctor, 'https://g.page/r/abc/review');
    expect(await link()).toBe('https://g.page/r/abc/review');
    await put(doctor, '');
    expect(await link()).toBeUndefined();
  });

  it('is only for the doctor', async () => {
    expect((await report(desk)).status).toBe(403);
    expect((await report((await t.login(ADMIN)).accessToken)).status).toBe(403);
    expect((await report((await t.login('+201002000003')).accessToken)).status).toBe(403);
  });
});
