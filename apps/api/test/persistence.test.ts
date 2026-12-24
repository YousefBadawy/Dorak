import { describe, expect, it } from 'vitest';
import { createEvening, defaultSettings } from '@dorak/core';
import { openDb } from '../src/db/client';
import { makeRepos } from '../src/db/repos';
import { loadConfig } from '../src/config';
import { ADMIN, makeApp } from './helpers';

describe('database client', () => {
  it('returns the same value types as production Postgres (dates as days, numbers as numbers)', async () => {
    const db = await openDb();
    const row = await db.one("SELECT '2026-01-05'::date AS d, 5::bigint AS b, 4.5::numeric AS n, '{\"a\":1}'::jsonb AS j");
    expect(row).toEqual({ d: '2026-01-05', b: 5, n: 4.5, j: { a: 1 } });
    // and inside a transaction too
    expect(await db.tx((q) => q.one("SELECT '2026-01-05'::date AS d"))).toEqual({ d: '2026-01-05' });
    await db.close();
  });
});

describe('persistence', () => {
  it('bookings, profiles and sessions survive a server restart', async () => {
    const db = await openDb();
    const first = await makeApp({ db });
    const admin = await first.login(ADMIN, 'Admin');
    await first.createClinic(admin.accessToken);
    const patient = await first.login('+201005550001', 'Mariam Osama');
    await first.call('PATCH', '/api/me', { allergies: ['Penicillin'], birthYear: 1990 }, patient.accessToken);
    const day = first.tomorrow();
    const booked = await first.call('POST', `/api/clinics/c-test/evenings/${day}/commands`, {
      command: { type: 'book', rangeId: 'r20', reason: 'procedure', note: 'vaccine', source: 'app' },
    }, patient.accessToken);
    expect(booked.body.ok).toBe(true);
    await first.close(true); // stop the server, keep the database

    const second = await makeApp({ db });
    // the same access token still works (stateless JWT, same secret), and so does the refresh token
    const me = await second.call('GET', '/api/me', undefined, patient.accessToken);
    expect(me.body.profile.allergies).toEqual(['Penicillin']);
    expect((await second.call('POST', '/api/auth/refresh', { refreshToken: patient.refreshToken })).status).toBe(200);
    const s = await second.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, admin.accessToken);
    const e = s.body.state.entries[booked.body.entryId];
    expect(e).toMatchObject({ name: 'Mariam Osama', reason: 'procedure', note: 'vaccine', status: 'booked' });
    // the doctor sees the allergy loaded from the profile
    expect(s.body.state.patients[patient.user.id].allergies).toEqual(['Penicillin']);
    const mine = await second.call('GET', '/api/me/bookings', undefined, patient.accessToken);
    expect(mine.body.bookings.map((b: { entryId: string }) => b.entryId)).toEqual([booked.body.entryId]);
    await second.close();
  });

  it('saving an evening with a stale version is refused (two servers never overwrite each other)', async () => {
    const db = await openDb();
    const repos = makeRepos(db);
    const id = await repos.clinics.create({
      id: 'c-ver', clinic: { name: 'V', area: '', address: '', deskPhone: '' },
      doctor: { name: 'D', specialty: '', fee: 0, phone: '', rating: 0, reviews: 0, years: 0, credentials: '' },
      settings: defaultSettings(), sessions: [{ weekday: 1, start: '18:00', end: '20:00' }], rangeMinutes: 60,
    });
    const cfg = (await repos.clinics.byId(id))!;
    await repos.evenings.insert(id, '2026-01-05', createEvening(cfg, '2026-01-05', 's'));
    const row = (await repos.evenings.get(id, '2026-01-05'))!;
    const next = { ...row.state, version: row.version + 1 };
    expect(await repos.evenings.save(id, '2026-01-05', next, row.version)).toBe(true);
    // a second writer still holding the old version loses
    expect(await repos.evenings.save(id, '2026-01-05', { ...next, version: row.version + 1 }, row.version)).toBe(false);
    await db.close();
  });

  it('commands for one evening run one at a time, so concurrent bookings never lose each other', async () => {
    const t = await makeApp();
    const admin = await t.login(ADMIN);
    await t.createClinic(admin.accessToken);
    const day = t.tomorrow();
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        t.call('POST', `/api/clinics/c-test/evenings/${day}/commands`, {
          command: { type: 'walkIn', name: `Walk-in ${i}`, phone: `+2010066600${i}0`, reason: 'followup' },
        }, admin.accessToken)),
    );
    expect(results.every((r) => r.body.ok)).toBe(true);
    const s = await t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, admin.accessToken);
    expect(Object.keys(s.body.state.entries)).toHaveLength(6);
    expect(new Set(Object.values(s.body.state.entries).map((e: any) => e.token)).size).toBe(6);
    await t.close();
  });

  it('learned visit lengths carry over to the clinic for the next evening', async () => {
    const t = await makeApp();
    const admin = await t.login(ADMIN);
    await t.createClinic(admin.accessToken);
    const day = t.tomorrow();
    const cmd = (command: unknown) => t.call('POST', `/api/clinics/c-test/evenings/${day}/commands`, { command }, admin.accessToken);
    await cmd({ type: 'walkIn', name: 'A', reason: 'new' });
    await cmd({ type: 'doctorArrived' });
    await cmd({ type: 'callNext', by: 'desk' });
    // finish 30 minutes later: move the clock by rewriting the call time
    const row = (await t.ctx.repos.evenings.get('c-test', day))!;
    const nowId = row.state.nowId!;
    row.state.entries[nowId]!.times.called = Date.now() - 30 * 60_000;
    await t.ctx.repos.evenings.overwrite('c-test', day, row.state);
    await cmd({ type: 'finishVisit', by: 'desk' });
    const clinic = await t.ctx.repos.clinics.byId('c-test');
    expect(clinic!.settings.avgByReason.new).toBeGreaterThan(15); // 0.8 × 15 + 0.2 × 30 = 18
    await t.close();
  });
});

describe('production configuration', () => {
  it('refuses to start without secrets, a real database and a CORS allowlist', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/JWT_SECRET[\s\S]*OTP_PEPPER[\s\S]*DATABASE_URL[\s\S]*CORS_ORIGINS/);
    const ok = loadConfig({
      NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), OTP_PEPPER: 'y'.repeat(40), DATABASE_URL: 'postgres://u:p@db/dorak',
      CORS_ORIGINS: 'https://dorak.app', SMS_PROVIDER: 'twilio', TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM: '+1555',
    });
    expect(ok.isProd).toBe(true);
    expect(ok.sms.provider).toBe('twilio');
    expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), OTP_PEPPER: 'y'.repeat(40), DATABASE_URL: 'postgres://x', CORS_ORIGINS: 'https://a', WA_TOKEN: 't' }))
      .toThrow(/WA_APP_SECRET/);
    // on Render or Railway the server's own address is allowed without CORS_ORIGINS
    const railway = loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), OTP_PEPPER: 'y'.repeat(40), DATABASE_URL: 'postgres://u:p@db/dorak', RAILWAY_PUBLIC_DOMAIN: 'dorak-clinic.up.railway.app' });
    expect(railway.corsOrigins).toEqual(['https://dorak-clinic.up.railway.app']);
  });

  it('never returns the login code in production', async () => {
    const texts: string[] = [];
    const t = await makeApp({ config: { isProd: true }, sms: { name: 'test', send: async (_p, text) => void texts.push(text) } });
    const r = await t.call('POST', '/api/auth/otp/request', { phone: '+201007770001' });
    expect(r.status).toBe(200);
    expect(r.body.channel).toBe('sms');
    expect(r.body.devCode).toBeUndefined();
    expect(texts[0]).toMatch(/\b\d{6}\b/);
    // and the development routes don't exist
    expect((await t.call('POST', '/dev/reset', {})).status).toBe(404);
    expect((await t.call('POST', '/dev/login', {})).status).toBe(404);
    // and the code-free session refuses even if something else called it
    const user = await t.ctx.repos.users.upsertByPhone('+201007770002');
    await expect(t.ctx.auth.devSession(user.id)).rejects.toMatchObject({ status: 404 });
    await t.close();
  });

  it('development: /dev/login opens every role with no number and no code', async () => {
    const t = await makeApp();
    await t.createClinic((await t.login(ADMIN)).accessToken, 'c-zamalek');
    const r = await t.call('POST', '/dev/login', {});
    expect(r.status).toBe(200);
    expect(r.body.user).toMatchObject({ name: 'Dr. Mona Hassan', isAdmin: true });
    expect(r.body.roles.map((x: { role: string }) => x.role).sort()).toEqual(['doctor', 'secretary']);
    expect((await t.call('GET', '/api/me', undefined, r.body.accessToken)).status).toBe(200);
    await t.close();
  });
});

describe('client address behind the proxy', () => {
  it('a made-up X-Forwarded-For does not get around the per-network code limit', async () => {
    const t = await makeApp({ config: { isProd: true }, env: { OTP_PER_IP_HOUR: '2' }, sms: { name: 'test', send: async () => {} } });
    const ask = (n: number, fake: string) => t.app.inject({
      method: 'POST', url: '/api/auth/otp/request', payload: { phone: `+20100777010${n}` },
      // the caller writes the first entry; the edge adds the real address last and in X-Real-IP
      headers: { 'x-forwarded-for': `${fake}, 41.33.1.7`, 'x-real-ip': '41.33.1.7' },
    });
    expect((await ask(1, '1.1.1.1')).statusCode).toBe(200);
    expect((await ask(2, '2.2.2.2')).statusCode).toBe(200);
    expect((await ask(3, '3.3.3.3')).statusCode).toBe(429);
    // another real caller is not affected
    const other = await t.app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone: '+201007770109' }, headers: { 'x-real-ip': '41.33.9.9' } });
    expect(other.statusCode).toBe(200);
    await t.close();
  });
});
