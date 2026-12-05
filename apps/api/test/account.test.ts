import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, makeApp } from './helpers';

let t: Awaited<ReturnType<typeof makeApp>>;
let admin: Awaited<ReturnType<typeof t.login>>;
let day: string;
beforeAll(async () => {
  t = await makeApp();
  admin = await t.login(ADMIN, 'Admin');
  await t.createClinic(admin.accessToken);
  day = t.tomorrow();
});
afterAll(() => t.close());

const cmd = (token: string, command: unknown) => t.call('POST', `/api/clinics/c-test/evenings/${day}/commands`, { command }, token);

describe('profile', () => {
  it('drops a NUL character from text instead of failing (the database cannot store one)', async () => {
    const tok = (await t.login('+201008880009', 'Nul Test')).accessToken;
    const r = await t.call('PATCH', '/api/me', { name: 'Na\u0000dia' }, tok);
    expect(r.status).toBe(200);
    expect(r.body.profile.name).toBe('Nadia');
  });
  it('edits the profile, family, papers and consents, with validation', async () => {
    const p = await t.login('+201008880001', 'Nadia Samir');
    const tok = p.accessToken;
    expect((await t.call('PATCH', '/api/me', { bloodType: 'O+', medications: ['Metformin'] }, tok)).body.profile).toMatchObject({ bloodType: 'O+', medications: ['Metformin'] });
    expect((await t.call('PATCH', '/api/me', { bloodType: 'Z+' }, tok)).status).toBe(400);
    expect((await t.call('PATCH', '/api/me', { isAdmin: true }, tok)).status).toBe(400); // unknown keys are refused
    const fam = await t.call('POST', '/api/me/family', { name: 'Adam Samir', relation: 'Son', birthYear: 2020, allergies: ['Ibuprofen'] }, tok);
    expect(fam.body.member.id).toMatch(/[0-9a-f-]{36}/);
    const paper = await t.call('POST', '/api/me/papers', { kind: 'lab', title: 'CBC', date: '2026-11-02', forName: 'Adam Samir' }, tok);
    expect(paper.status).toBe(200);
    const me = await t.call('GET', '/api/me', undefined, tok);
    expect(me.body.profile.family[0]).toMatchObject({ name: 'Adam Samir', allergies: ['Ibuprofen'] });
    expect(me.body.profile.papers).toHaveLength(1);
    // a photo or PDF on the paper: checked by its bytes, readable only through a short-lived link
    const put = (id: string, body: Buffer, token = tok, type = 'image/jpeg') =>
      t.app.inject({ method: 'PUT', url: `/api/me/papers/${id}/file`, payload: body, headers: { authorization: `Bearer ${token}`, 'content-type': type } });
    const pdf = Buffer.from('%PDF-1.7 1 0 obj << >> endobj %%EOF');
    const pid = paper.body.paper.id;
    expect((await put(pid, Buffer.from('<script>alert(1)</script>'), tok, 'image/png')).statusCode).toBe(400); // not a real image
    expect((await put(pid, pdf, (await t.login('+201008880003')).accessToken)).statusCode).toBe(404); // not their paper
    expect((await put(pid, pdf, tok, 'image/jpeg')).json()).toEqual({ ok: true, file: 'pdf' });
    expect((await t.call('GET', '/api/me', undefined, tok)).body.profile.papers[0].file).toBe('pdf');
    const link = (await t.call('GET', `/api/me/papers/${pid}/link`, undefined, tok)).body.url as string;
    const got = await t.app.inject({ method: 'GET', url: link });
    expect([got.statusCode, got.headers['content-type'], got.body]).toEqual([200, 'application/pdf', pdf.toString()]);
    expect((await t.app.inject({ method: 'GET', url: link.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')) })).statusCode).toBe(404); // forged
    expect((await t.call('GET', `/api/me/papers/${pid}/link`, undefined, (await t.login('+201008880004')).accessToken)).status).toBe(404);
    // someone else can't delete my family member
    const other = await t.login('+201008880002');
    expect((await t.call('DELETE', `/api/me/family/${fam.body.member.id}`, undefined, other.accessToken)).status).toBe(404);
    expect((await t.call('DELETE', `/api/me/family/${fam.body.member.id}`, undefined, tok)).status).toBe(200);
    const c = await t.call('POST', '/api/me/consents', { consents: [{ kind: 'terms', version: '2026-11', granted: true }, { kind: 'push', version: '2026-11', granted: false }] }, tok);
    expect(c.body.consents.map((x: any) => `${x.kind}:${x.granted}`).sort()).toEqual(['push:false', 'terms:true']);
  });
});

describe('health: vitals, medicine reminders and video visits', () => {
  it('saves readings on the profile, with validation', async () => {
    const p = await t.login('+201008880010', 'Vital Signs');
    const tok = p.accessToken;
    const vitals = [{ id: 'v1', kind: 'bp', value: 128, value2: 84, at: Date.now() }];
    const r = await t.call('PATCH', '/api/me', { vitals }, tok);
    expect(r.status).toBe(200);
    expect(r.body.profile).toMatchObject({ vitals });
    expect((await t.call('PATCH', '/api/me', { vitals: [{ id: 'v2', kind: 'mood', value: 1, at: 0 }] }, tok)).status).toBe(400);
    expect((await t.call('PATCH', '/api/me', { reminders: [] }, tok)).status).toBe(400); // medicines have their own endpoints now
  });

  it('adds, edits, logs and removes medicines; nobody else can touch them', async () => {
    const p = await t.login('+201008880012', 'Med Owner');
    const other = await t.login('+201008880013', 'Someone Else');
    const tok = p.accessToken;
    const base = { name: 'Metformin', dose: '500 mg', form: 'tablet', times: ['20:00', '08:00', '08:00'], active: true };
    expect((await t.call('POST', '/api/me/medicines', { ...base, times: ['25:00'] }, tok)).status).toBe(400);
    expect((await t.call('POST', '/api/me/medicines', { ...base, form: 'potion' }, tok)).status).toBe(400);
    const made = (await t.call('POST', '/api/me/medicines', base, tok)).body.profile.reminders;
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ name: 'Metformin', form: 'tablet', times: ['08:00', '20:00'], taken: [], skipped: [] }); // sorted, no repeats
    const id = made[0].id;

    // dose logging: taken, then changed to skipped, then undone
    const slot = '2026-11-22T08:00';
    expect((await t.call('PUT', `/api/me/medicines/${id}/doses/${slot}`, { status: 'taken' }, tok)).body.profile.reminders[0].taken).toEqual([slot]);
    const skipped = (await t.call('PUT', `/api/me/medicines/${id}/doses/${slot}`, { status: 'skipped' }, tok)).body.profile.reminders[0];
    expect(skipped).toMatchObject({ taken: [], skipped: [slot] });
    expect((await t.call('DELETE', `/api/me/medicines/${id}/doses/${slot}`, undefined, tok)).body.profile.reminders[0].skipped).toEqual([]);
    expect((await t.call('PUT', `/api/me/medicines/${id}/doses/2026-11-22T8:00`, { status: 'taken' }, tok)).status).toBe(400);
    // not before its time: tomorrow's dose can't be marked yet
    expect((await t.call('PUT', `/api/me/medicines/${id}/doses/${t.tomorrow()}T08:00`, { status: 'taken' }, tok)).body.error).toBe('dose_not_yet');

    // edit, and the owner check
    const edited = (await t.call('PATCH', `/api/me/medicines/${id}`, { dose: '1000 mg', forName: 'Samia' }, tok)).body.profile.reminders[0];
    expect(edited).toMatchObject({ dose: '1000 mg', forName: 'Samia' });
    expect((await t.call('PATCH', `/api/me/medicines/${id}`, { dose: 'x' }, other.accessToken)).status).toBe(404);
    expect((await t.call('PUT', `/api/me/medicines/${id}/doses/${slot}`, { status: 'taken' }, other.accessToken)).status).toBe(404);
    expect((await t.call('DELETE', `/api/me/medicines/${id}`, undefined, other.accessToken)).status).toBe(404);
    expect((await t.call('DELETE', `/api/me/medicines/${id}`, undefined, tok)).body.profile.reminders).toEqual([]);
  });

  it('books a video visit from the app', async () => {
    const p = await t.login('+201008880011', 'Video Patient');
    const r = await cmd(p.accessToken, { type: 'book', rangeId: 'r19', reason: 'followup', source: 'app', mode: 'video' });
    expect(r.body.ok).toBe(true);
    const ev = await t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, p.accessToken);
    const mine = Object.values(ev.body.state.entries as Record<string, { name: string; mode?: string }>).find((e) => e.name === 'Video Patient');
    expect(mine?.mode).toBe('video');
  });
});

describe('home plans from the doctor', () => {
  it('sends medicines and daily readings to the patient, lists them in follow-up, and cannot be forged', async () => {
    await t.call('POST', '/api/admin/clinics/c-test/staff', { phone: '+201008880020', name: 'Dr. Plan', role: 'doctor' }, admin.accessToken);
    const doc = await t.login('+201008880020');
    const p = await t.login('+201008880021', 'Plan Patient');
    const booked = await cmd(p.accessToken, { type: 'book', rangeId: 'r19', reason: 'followup', source: 'app' });
    expect(booked.body.ok).toBe(true);
    const plan = { entryId: booked.body.entryId, day, days: 14, items: [{ vital: 'bp', times: ['08:00'] }, { name: 'Amlodipine', dose: '5 mg', times: ['08:00', '20:00'] }] };
    expect((await t.call('POST', '/api/clinics/c-test/plan', plan, p.accessToken)).status).toBe(403); // patients can't send plans
    const sent = await t.call('POST', '/api/clinics/c-test/plan', plan, doc.accessToken);
    expect(sent.body).toMatchObject({ ok: true, added: 2 });

    const me = (await t.call('GET', '/api/me', undefined, p.accessToken)).body.profile;
    expect(me.reminders).toHaveLength(2);
    expect(me.reminders[0]).toMatchObject({ vital: 'bp', byClinic: 'c-test', times: ['08:00'] });
    expect(me.reminders[1]).toMatchObject({ name: 'Amlodipine', byClinic: 'c-test' });

    // the patient ticks a dose (allowed), can't rename a doctor's item, and can't plant a fake plan item
    const amlo = me.reminders[1];
    // a slot that has always passed (doses can't be marked before their time, see the medicines test)
    const ticked = (await t.call('PUT', `/api/me/medicines/${amlo.id}/doses/${amlo.from}T00:00`, { status: 'taken' }, p.accessToken)).body.profile.reminders[1];
    expect(ticked.taken).toEqual([`${amlo.from}T00:00`]);
    const renamed = (await t.call('PATCH', `/api/me/medicines/${amlo.id}`, { name: 'Something else', times: ['09:00'] }, p.accessToken)).body.profile.reminders[1];
    expect(renamed).toMatchObject({ name: 'Amlodipine', times: ['09:00'], byClinic: 'c-test' });
    const fake = { name: 'Fake', dose: '', form: 'tablet', times: ['09:00'], active: true, byClinic: 'c-other' };
    expect((await t.call('POST', '/api/me/medicines', fake, p.accessToken)).status).toBe(400);

    const fu = await t.call('GET', '/api/clinics/c-test/followups', undefined, doc.accessToken);
    const mine = fu.body.patients.find((x: any) => x.name === 'Plan Patient');
    expect(mine.items.map((x: any) => x.vital ?? x.name)).toEqual(['bp', 'Amlodipine']);
    expect((await t.call('GET', '/api/clinics/c-test/followups', undefined, p.accessToken)).status).toBe(403);
  });
});

describe('push notifications', () => {
  it('app bookings are told by push; dead tokens are dropped; no token falls back to WhatsApp', async () => {
    const p = await t.login('+201008880003', 'Hany Push');
    await t.call('POST', '/api/me/push-tokens', { token: 'good-token-123456', platform: 'android' }, p.accessToken);
    await t.call('POST', '/api/me/push-tokens', { token: 'dead-token-123456', platform: 'android' }, p.accessToken);
    await t.call('POST', '/api/me/push-tokens', { token: 'iphone-token-123456', platform: 'ios' }, p.accessToken);
    const r = await cmd(p.accessToken, { type: 'book', rangeId: 'r18', reason: 'followup', source: 'app' });
    expect(r.body.ok).toBe(true);
    await t.ctx.notify.idle();
    expect(t.pushSent.some((x) => x.token === 'good-token-123456' && x.via === 'fcm' && x.body.startsWith('Booked'))).toBe(true);
    expect(t.pushSent.some((x) => x.token === 'iphone-token-123456' && x.via === 'apns')).toBe(true); // iPhones go straight to Apple
    await t.call('DELETE', '/api/me/push-tokens', { token: 'iphone-token-123456' }, p.accessToken);
    expect(t.whatsappSent.some((n) => n.phone === '+201008880003')).toBe(false);
    const left = await t.db.query('SELECT token FROM push_tokens WHERE user_id = $1', [p.user.id]);
    expect(left.map((x: any) => x.token)).toEqual(['good-token-123456']);

    const q = await t.login('+201008880004', 'No Push');
    await cmd(q.accessToken, { type: 'book', rangeId: 'r18', reason: 'followup', source: 'app' });
    await t.ctx.notify.idle();
    expect(t.whatsappSent.some((n) => n.phone === '+201008880004' && n.text.startsWith('Booked'))).toBe(true);
    const log = await t.db.query<{ channel: string }>('SELECT channel FROM delivery_log WHERE phone = $1', ['+201008880004']);
    expect(log.map((x) => x.channel)).toContain('whatsapp');
  });
});

describe('account deletion', () => {
  it('deletes the profile, cancels upcoming visits, anonymises the evening and ends every session', async () => {
    const p = await t.login('+201008880005', 'Delete Me');
    await t.call('PATCH', '/api/me', { allergies: ['Latex'] }, p.accessToken);
    await t.call('POST', '/api/me/family', { name: 'Kid', relation: 'Son' }, p.accessToken);
    const booked = await cmd(p.accessToken, { type: 'book', rangeId: 'r19', reason: 'new', note: 'private note', source: 'app' });
    expect(booked.body.ok).toBe(true);

    expect((await t.call('DELETE', '/api/me', {}, p.accessToken)).status).toBe(400); // needs { confirm: 'DELETE' }
    const del = await t.call('DELETE', '/api/me', { confirm: 'DELETE' }, p.accessToken);
    expect(del.status).toBe(200);

    expect((await t.call('GET', '/api/me', undefined, p.accessToken)).status).toBe(401);
    expect((await t.call('POST', '/api/auth/refresh', { refreshToken: p.refreshToken })).status).toBe(401);
    const s = await t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, admin.accessToken);
    const e = s.body.state.entries[booked.body.entryId];
    expect(e).toMatchObject({ status: 'cancelled', name: 'Deleted', phone: '', note: '', patientId: '' });
    expect(s.body.state.patients[p.user.id]).toBeUndefined();
    expect(JSON.stringify(s.body.state)).not.toContain('+201008880005');
    expect(JSON.stringify(s.body.state)).not.toContain('Latex');
    for (const table of ['patient_profiles', 'family_members', 'papers', 'visits', 'push_tokens']) {
      expect(await t.db.query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [p.user.id])).toHaveLength(0);
    }

    // The number is free again: signing in makes a fresh, empty account.
    const again = await t.login('+201008880005');
    expect(again.user.id).not.toBe(p.user.id);
    const me = await t.call('GET', '/api/me', undefined, again.accessToken);
    expect(me.body.profile.allergies).toEqual([]);
    expect(me.body.profile.family).toEqual([]);
  });
});

describe('admin and owners', () => {
  it('owners manage hours and staff of their own clinic only, and cannot make owners', async () => {
    await t.createClinic(admin.accessToken, 'c-other');
    await t.call('POST', '/api/admin/clinics/c-test/staff', { phone: '+201009990001', name: 'Owner', role: 'owner' }, admin.accessToken);
    const owner = await t.login('+201009990001');
    expect((await t.call('POST', '/api/admin/clinics/c-test/staff', { phone: '+201009990002', role: 'secretary' }, owner.accessToken)).status).toBe(200);
    expect((await t.call('POST', '/api/admin/clinics/c-test/staff', { phone: '+201009990003', role: 'owner' }, owner.accessToken)).status).toBe(403);
    expect((await t.call('POST', '/api/admin/clinics/c-other/staff', { phone: '+201009990004', role: 'secretary' }, owner.accessToken)).status).toBe(403);
    expect((await t.call('POST', '/api/admin/clinics', { clinic: { name: 'X', area: '', address: '', deskPhone: '' }, doctor: { name: 'D', specialty: '', fee: 0 } }, owner.accessToken)).status).toBe(403);
    const sec = await t.login('+201009990002');
    expect((await t.call('PUT', '/api/admin/clinics/c-test/schedule', { sessions: [] }, sec.accessToken)).status).toBe(403);
  });

  it('a new schedule rebuilds future evenings that nobody booked yet', async () => {
    const empty = (await t.call('GET', '/api/clinics/c-other')).body.clinic.openDays.at(-1);
    const before = await t.call('GET', `/api/clinics/c-other/evenings/${empty}`);
    expect(before.body.state.ranges.length).toBe(23);
    await t.call('PUT', '/api/admin/clinics/c-other/schedule', {
      sessions: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '18:00', end: '20:00' })), rangeMinutes: 60,
    }, admin.accessToken);
    const after = await t.call('GET', `/api/clinics/c-other/evenings/${empty}`);
    expect(after.body.state.ranges.length).toBe(2);
  });

  it('hidden clinics disappear from the directory and refuse bookings', async () => {
    await t.call('PATCH', '/api/admin/clinics/c-other', { active: false }, admin.accessToken);
    const list = await t.call('GET', '/api/clinics');
    expect(list.body.clinics.some((c: any) => c.id === 'c-other')).toBe(false);
    const p = await t.login('+201008880009');
    const r = await t.call('POST', `/api/clinics/c-other/evenings/${day}/commands`, { command: { type: 'book', rangeId: 'r1', reason: 'new', source: 'app' } }, p.accessToken);
    expect(r.status).toBe(404);
  });
});
