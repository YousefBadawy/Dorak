import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dayKey } from '@dorak/core';
import { makeApp } from './helpers';

// The clock starts now (sign-in tokens are checked against real time); doses are set for this very
// minute on Cairo's clock, so the next tick finds them due.
let clock = Date.now();
const TZ = 'Africa/Cairo';
const hm = (at: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ }).format(at);
const NOW = hm(clock);
const SLOT = `${dayKey(clock, TZ)}T${NOW}`;
let t: Awaited<ReturnType<typeof makeApp>>;

const consent = (token: string, granted: boolean) =>
  t.call('POST', '/api/me/consents', { consents: [{ kind: 'whatsapp_updates', version: '2026-11', granted }] }, token);
const addMed = (token: string, times: string[]) =>
  t.call('POST', '/api/me/medicines', { name: 'Metformin', dose: '500 mg', form: 'tablet', times, active: true }, token);
const alertsFor = (name: string) => t.whatsappSent.filter((n) => n.name === name && n.text.includes('Metformin'));

beforeAll(async () => { t = await makeApp({ now: () => clock }); });
afterAll(() => t.close());

describe('medicine time alerts', () => {
  it('sends one WhatsApp alert when a dose comes due, only to people who agreed, never twice', async () => {
    const yes = await t.login('+201007770001', 'Alert Yes');
    const no = await t.login('+201007770002', 'Alert No');
    await consent(yes.accessToken, true);
    await consent(no.accessToken, false);
    expect((await addMed(yes.accessToken, [NOW])).status).toBe(200);
    await addMed(no.accessToken, [NOW]);

    await t.tick();
    expect(alertsFor('Alert Yes')).toHaveLength(1);
    expect(alertsFor('Alert Yes')[0]).toMatchObject({ phone: '+201007770001', channel: 'whatsapp' });
    expect(alertsFor('Alert Yes')[0]!.text).toContain('500 mg');
    expect(alertsFor('Alert No')).toHaveLength(0);

    clock += 60_000; // the next minute's tick: still in the window, but already sent
    await t.tick();
    expect(alertsFor('Alert Yes')).toHaveLength(1);
  });

  it('does not alert for a dose already taken', async () => {
    const p = await t.login('+201007770003', 'Took It');
    await consent(p.accessToken, true);
    const id = (await addMed(p.accessToken, [NOW])).body.profile.reminders[0].id;
    await t.call('PUT', `/api/me/medicines/${id}/doses/${SLOT}`, { status: 'taken' }, p.accessToken);
    await t.tick();
    expect(alertsFor('Took It')).toHaveLength(0);
  });
});

describe('account deletion', () => {
  it('removes the patient\'s medicines and dose logs with the account', async () => {
    const p = await t.login('+201007770004', 'Leaving Soon');
    const id = (await addMed(p.accessToken, ['08:00'])).body.profile.reminders[0].id;
    await t.call('PUT', `/api/me/medicines/${id}/doses/${SLOT}`, { status: 'taken' }, p.accessToken);
    expect((await t.call('DELETE', '/api/me', { confirm: 'DELETE' }, p.accessToken)).status).toBe(200);
    const left = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM medicines WHERE id = $1', [id]);
    const logs = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM dose_logs WHERE medicine_id = $1', [id]);
    expect([left[0]!.n, logs[0]!.n]).toEqual([0, 0]);
  });
});
