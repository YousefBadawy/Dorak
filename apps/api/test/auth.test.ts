import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signAccess } from '../src/auth/jwt';
import { normalizePhone } from '../src/auth/phone';
import { reviewPhoneHasPrivileges } from '../src/auth/service';
import { ADMIN, makeApp } from './helpers';

let t: Awaited<ReturnType<typeof makeApp>>;
beforeAll(async () => {
  t = await makeApp();
});
afterAll(() => t.close());

describe('phone numbers', () => {
  it('normalises Egyptian formats to E.164 and rejects junk', () => {
    expect(normalizePhone('01001234567')).toBe('+201001234567');
    expect(normalizePhone('0100 123 4567')).toBe('+201001234567');
    expect(normalizePhone('100 123 4567')).toBe('+201001234567'); // typed after the +20 box
    expect(normalizePhone('00201001234567')).toBe('+201001234567');
    expect(normalizePhone('٠١٠٠١٢٣٤٥٦٧')).toBe('+201001234567');
    expect(normalizePhone('+447700900123')).toBe('+447700900123');
    expect(normalizePhone('0130 000 0000')).toBeNull();
    expect(normalizePhone('hello')).toBeNull();
  });
});

describe('OTP login', () => {
  it('signs in with the code, creates the account and marks admins from ADMIN_PHONES', async () => {
    const s = await t.login(ADMIN, 'Joe');
    expect(s.user.isAdmin).toBe(true);
    expect(s.user.phone).toBe(ADMIN);
    const me = await t.call('GET', '/api/me', undefined, s.accessToken);
    expect(me.status).toBe(200);
    expect(me.body.user.name).toBe('Joe');
    const patient = await t.login('01001112223');
    expect(patient.user.isAdmin).toBe(false);
    expect(patient.user.phone).toBe('+201001112223');
  });

  it('never stores the code in plain text', async () => {
    const r = await t.call('POST', '/api/auth/otp/request', { phone: '+201001112299' });
    const rows = await t.db.query<{ code_hash: string }>('SELECT code_hash FROM otp_codes WHERE phone = $1', ['+201001112299']);
    expect(rows[0]!.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.code_hash).not.toContain(r.body.devCode);
  });

  it('wrong codes count, and the fifth wrong guess locks the code', async () => {
    const phone = '+201001112224';
    const { body } = await t.call('POST', '/api/auth/otp/request', { phone });
    const wrong = body.devCode === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) expect((await t.call('POST', '/api/auth/otp/verify', { phone, code: wrong })).body.error).toBe('wrong_code');
    expect((await t.call('POST', '/api/auth/otp/verify', { phone, code: wrong })).body.error).toBe('too_many_attempts');
    // even the right code is refused now
    expect((await t.call('POST', '/api/auth/otp/verify', { phone, code: body.devCode })).status).toBe(429);
  });

  it('a code works once and limits how many codes a phone can ask for', async () => {
    const phone = '+201001112225';
    const { body } = await t.call('POST', '/api/auth/otp/request', { phone });
    expect((await t.call('POST', '/api/auth/otp/verify', { phone, code: body.devCode })).status).toBe(200);
    expect((await t.call('POST', '/api/auth/otp/verify', { phone, code: body.devCode })).body.error).toBe('code_expired');
    expect((await t.call('POST', '/api/auth/otp/request', { phone })).status).toBe(200);
    expect((await t.call('POST', '/api/auth/otp/request', { phone })).status).toBe(200);
    const fourth = await t.call('POST', '/api/auth/otp/request', { phone });
    expect(fourth.status).toBe(429);
    expect(fourth.body.error).toBe('too_many_codes');
  });

  it('rejects bad phones and malformed codes', async () => {
    expect((await t.call('POST', '/api/auth/otp/request', { phone: '123' })).status).toBe(400);
    expect((await t.call('POST', '/api/auth/otp/verify', { phone: '+201001112226', code: 'abc' })).status).toBe(400);
  });
});

describe('store review account', () => {
  it('accepts the fixed code for REVIEW_PHONE only, without sending anything', async () => {
    const r = await makeApp({ env: { REVIEW_PHONE: '01000000099', REVIEW_CODE: '424242' } });
    try {
      const req = await r.call('POST', '/api/auth/otp/request', { phone: '+201000000099' });
      expect(req.body.channel).toBe('review');
      expect((await r.call('POST', '/api/auth/otp/verify', { phone: '+201000000099', code: '424242' })).status).toBe(200);
      await r.call('POST', '/api/auth/otp/request', { phone: '+201000000098' });
      expect((await r.call('POST', '/api/auth/otp/verify', { phone: '+201000000098', code: '424242' })).status).toBe(400);
      // it sends nothing, so the per-number limit (3 in 10 minutes) doesn't lock reviewers out; other numbers keep it
      for (let n = 0; n < 4; n++) expect((await r.call('POST', '/api/auth/otp/request', { phone: '+201000000099' })).status).toBe(200);
      for (let n = 0; n < 2; n++) await r.call('POST', '/api/auth/otp/request', { phone: '+201000000098' });
      expect((await r.call('POST', '/api/auth/otp/request', { phone: '+201000000098' })).body.error).toBe('too_many_codes');
    } finally {
      await r.close();
    }
  });

  it('keeps the per-number limits when the review number is an admin or staff account', async () => {
    const phone = '+201000000099';
    const r = await makeApp({ env: { REVIEW_PHONE: '01000000099', REVIEW_CODE: '424242' } });
    try {
      const admin = await r.login(ADMIN);
      await r.createClinic(admin.accessToken);
      const user = await r.ctx.repos.users.upsertByPhone(phone, 'Review');
      await r.ctx.repos.clinics.addStaff('c-test', user.id, 'secretary');
      expect(await reviewPhoneHasPrivileges(r.db, phone)).toBe(true);
      for (let n = 0; n < 3; n++) expect((await r.call('POST', '/api/auth/otp/request', { phone })).status).toBe(200);
      expect((await r.call('POST', '/api/auth/otp/request', { phone })).body.error).toBe('too_many_codes');
    } finally {
      await r.close();
    }
  });
});

describe('sessions', () => {
  it('rotates refresh tokens and revokes the family when an old one is reused', async () => {
    const s = await t.login('+201001112227');
    const r1 = await t.call('POST', '/api/auth/refresh', { refreshToken: s.refreshToken });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(s.refreshToken);
    // replaying the first token: someone copied it, so both are now dead
    const replay = await t.call('POST', '/api/auth/refresh', { refreshToken: s.refreshToken });
    expect(replay.status).toBe(401);
    expect(replay.body.error).toBe('refresh_reused');
    expect((await t.call('POST', '/api/auth/refresh', { refreshToken: r1.body.refreshToken })).status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const s = await t.login('+201001112228');
    await t.call('POST', '/api/auth/logout', { refreshToken: s.refreshToken });
    expect((await t.call('POST', '/api/auth/refresh', { refreshToken: s.refreshToken })).status).toBe(401);
  });

  it('refuses expired, forged and missing access tokens', async () => {
    const s = await t.login('+201001112229');
    const expired = signAccess({ sub: s.user.id }, t.ctx.config.jwtSecret, 60, Date.now() - 3_600_000);
    expect((await t.call('GET', '/api/me', undefined, expired)).status).toBe(401);
    const forged = signAccess({ sub: s.user.id, adm: true }, 'not-the-secret-not-the-secret-not-the-secret', 900);
    expect((await t.call('GET', '/api/me', undefined, forged)).status).toBe(401);
    expect((await t.call('GET', '/api/me')).status).toBe(401);
    const tampered = s.accessToken.replace(/\.([^.]+)\./, (_m, body: string) => `.${body.slice(0, -2)}AA.`);
    expect((await t.call('GET', '/api/me', undefined, tampered)).status).toBe(401);
  });
});
