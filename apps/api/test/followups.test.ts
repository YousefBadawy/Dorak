import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, dayKey } from '@dorak/core';
import { ADMIN, makeApp } from './helpers';

const start = Date.parse('2026-11-02T10:00:00Z'); // noon in Cairo
const today = dayKey(start, 'Africa/Cairo');
let clock = start;
let t: Awaited<ReturnType<typeof makeApp>>;
let doctor: string;
const people: Record<string, { token: string; id: string; entry: string }> = {};
const command = (token: string, day: string, c: unknown) => t.call('POST', `/api/clinics/c-me/evenings/${day}/commands`, { command: c }, token);
const again = (token: string, who: string, inDays: number) => t.call('POST', '/api/clinics/c-me/followup', { entryId: people[who]!.entry, inDays }, token);
const sentTo = (name: string) => t.whatsappSent.filter((n) => n.text.includes(`see ${name} again`));

beforeAll(async () => {
  t = await makeApp({ now: () => clock });
  const admin = (await t.login(ADMIN)).accessToken;
  await t.createClinic(admin, 'c-me');
  await t.call('POST', '/api/admin/clinics/c-me/staff', { phone: '+201002000002', name: 'd', role: 'doctor' }, admin);
  doctor = (await t.login('+201002000002')).accessToken;
  const { ranges } = (await t.call('GET', `/api/clinics/c-me/evenings/${today}`, undefined, doctor)).body.state;
  for (const [n, name] of ['App', 'Chat', 'Refused', 'Booked', 'Undone'].entries()) {
    const s = await t.login(`+20100300000${n}`, name);
    const b = await command(s.accessToken, today, { type: 'book', patientId: s.user.id, rangeId: ranges.at(-1 - n).id, reason: 'new', source: 'app' });
    people[name] = { token: s.accessToken, id: s.user.id, entry: b.body.entryId };
  }
  await t.call('POST', '/api/me/push-tokens', { token: 'app-phone-token', platform: 'android' }, people.App!.token);
  await t.call('POST', '/api/me/consents', { consents: [{ kind: 'whatsapp_updates', version: '1', granted: false }] }, people.Refused!.token);
});
afterAll(() => t.close());

describe('follow-up reminders', () => {
  it('only clinic staff set the day', async () => {
    expect((await again(people.App!.token, 'App', 14)).status).toBe(403);
    for (const who of Object.keys(people)) expect((await again(doctor, who, 14)).body).toEqual({ ok: true, due: addDays(today, 14) });
    expect((await again(doctor, 'Undone', 0)).body.due).toBeNull();
    const { due } = (await t.call('GET', '/api/clinics/c-me/followups', undefined, doctor)).body;
    expect(due.map((d: { name: string }) => d.name)).toEqual(['App', 'Booked', 'Chat', 'Refused']);
  });

  it('reminds once, in the daytime, in the app first, and not people who booked or refused', async () => {
    await t.ctx.notify.idle();
    const pushed = t.pushSent.length;
    clock = start + 10 * 86_400_000;
    await t.tick();
    expect(sentTo('Chat')).toEqual([]); // four days before: too early

    const booking = addDays(today, 12);
    await t.ctx.evenings.dispatch('c-me', booking, { type: 'book', patientId: people.Booked!.id, rangeId: (await t.ctx.evenings.get('c-me', booking)).ranges[5]!.id, reason: 'followup', source: 'app' }, { kind: 'patient' });
    clock = start + 11 * 86_400_000 + 11 * 3_600_000; // 11 PM
    await t.tick();
    expect(sentTo('Chat')).toEqual([]);

    clock = start + 12 * 86_400_000;
    await t.tick();
    await t.tick();
    expect(t.pushSent.slice(pushed).filter((p) => p.body.includes('see App again around 16 November')).length).toBe(1);
    expect(sentTo('App')).toEqual([]);
    expect(sentTo('Chat').length).toBe(1);
    for (const who of ['Refused', 'Booked', 'Undone']) expect(sentTo(who)).toEqual([]);
  });
});
