import { afterEach, describe, expect, it, vi } from 'vitest';
import { cloudWhatsApp } from '../src/messaging/whatsapp';
import { ADMIN, makeApp } from './helpers';

const DETAILS = { doctor: 'Dr. Karim Adel', specialty: 'ENT', syndicateId: '123456', fee: 350, clinic: 'Karim Clinic', area: 'Maadi', address: '9 Road 9', deskPhone: '01000000099' };

describe('doctors asking to join', () => {
  it('an approved doctor owns a clinic that takes no bookings until they set hours; a second tap changes nothing', async () => {
    const t = await makeApp();
    const admin = (await t.login(ADMIN, 'Admin')).accessToken;
    const doc = (await t.login('+201005550001', 'Karim')).accessToken;
    expect((await t.call('POST', '/api/me/join-request', DETAILS)).status).toBe(401);
    expect((await t.call('POST', '/api/me/join-request', DETAILS, doc)).body.status).toBe('pending');
    expect((await t.call('POST', '/api/me/join-request', DETAILS, doc)).body.error).toBe('already_requested');
    expect((await t.call('GET', '/api/admin/join-requests', undefined, doc)).status).toBe(403);

    const { requests } = (await t.call('GET', '/api/admin/join-requests', undefined, admin)).body;
    expect(requests).toMatchObject([{ phone: '+201005550001', details: DETAILS }]);
    const url = `/api/admin/join-requests/${requests[0].id}`;
    expect((await t.call('POST', `${url}/approve`, {}, doc)).status).toBe(403);
    expect((await t.call('POST', `${url}/approve`, {}, admin)).status).toBe(200);
    expect((await t.call('POST', `${url}/approve`, {}, admin)).body.error).toBe('already_decided');

    const me = (await t.call('GET', '/api/me', undefined, doc)).body;
    expect(me.roles.map((r: { role: string }) => r.role).sort()).toEqual(['doctor', 'owner']);
    const id = me.roles[0].clinicId;
    expect((await t.call('GET', `/api/clinics/${id}`)).body.clinic.openDays).toEqual([]);
    expect((await t.call('GET', '/api/clinics')).status).toBe(200);
    expect((await t.call('GET', `/api/clinics/${id}/evenings/current`, undefined, doc)).status).toBe(200);
    const hours = await t.call('PUT', `/api/admin/clinics/${id}/schedule`, { sessions: [{ weekday: 1, start: '18:00', end: '22:00' }] }, doc);
    expect(hours.body.clinic.sessions).toHaveLength(1);
    await t.close();
  });
});

describe('error log', () => {
  it('keeps app crashes for the admin: repeats counted, phone numbers blanked', async () => {
    const t = await makeApp();
    const admin = (await t.login(ADMIN, 'Admin')).accessToken;
    for (const phone of ['01012345678', '01087654321']) {
      expect((await t.call('POST', '/api/errors', { message: `Cannot read ${phone}`, place: 'patient' })).status).toBe(200);
    }
    await vi.waitFor(async () => {
      const { errors } = (await t.call('GET', '/api/admin/health', undefined, admin)).body;
      expect(errors).toMatchObject([{ source: 'app', message: 'Cannot read #', count: 2 }]);
    });
    expect((await t.call('GET', '/api/admin/health')).status).toBe(401);
    await t.close();
  });
});

describe('connecting a WhatsApp number', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('lists the numbers, registers and subscribes only a new one of ours, and submits only the missing template', async () => {
    const posts: { url: string; body: any }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
      const path = input.replace(/^https:\/\/graph\.facebook\.com\/v23\.0\//, '');
      if (init.method === 'POST') posts.push({ url: path, body: init.body ? JSON.parse(String(init.body)) : undefined });
      const data = path.startsWith('debug_token') ? { granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['900'] }] }
        : path.startsWith('900/phone_numbers') ? [
          { id: '11111', display_phone_number: '+20 100', verified_name: 'Dorak', status: 'CONNECTED' },
          { id: '22222', display_phone_number: '+20 101', verified_name: 'Alia', status: 'PENDING' }]
          : [{ name: 'dorak_login', status: 'APPROVED', language: 'en' }];
      return new Response(JSON.stringify({ data }), { status: 200 });
    }));
    const t = await makeApp({ whatsapp: cloudWhatsApp({ token: 'tok', pinSecret: 's', log: () => {} }) });
    const admin = (await t.login(ADMIN, 'Admin')).accessToken;
    await t.createClinic(admin);
    await t.createClinic(admin, 'c-two');

    const r = await t.call('GET', '/api/admin/whatsapp', undefined, admin);
    expect(r.body.numbers.map((n: any) => [n.id, n.connected])).toEqual([['11111', true], ['22222', false]]);
    expect(r.body.templates).toEqual([{ name: 'dorak_login', status: 'APPROVED' }, { name: 'dorak_update', status: 'MISSING' }]);

    const connect = (clinic: string, phoneNumberId: string) => t.call('POST', `/api/admin/clinics/${clinic}/whatsapp`, { phoneNumberId }, admin);
    expect((await connect('c-test', '33333')).status).toBe(404); // not one of ours
    expect(posts).toHaveLength(0);
    expect((await connect('c-test', '22222')).status).toBe(200);
    expect(posts.map((p) => p.url)).toEqual(['22222/register', '900/subscribed_apps']);
    expect(posts[0]!.body.pin).toMatch(/^\d{6}$/);
    expect((await t.ctx.repos.clinics.byId('c-test'))!.waPhoneNumberId).toBe('22222');
    expect((await connect('c-two', '22222')).body.error).toBe('number_in_use');

    posts.length = 0;
    await t.call('POST', '/api/admin/whatsapp/templates', {}, admin);
    expect(posts.map((p) => p.body.name)).toEqual(['dorak_update']);
    await t.close();
  });

  it('still offers our own number when the token names no account, learns the account from a message, and refuses a phone number as an ID', async () => {
    const own = '1122334455667788';
    const submitted: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
      if (init.method === 'POST' && input.endsWith('/90000/message_templates')) submitted.push(JSON.parse(String(init.body)).name);
      const path = input.replace(/^https:\/\/graph\.facebook\.com\/v23\.0\//, '');
      const number = { id: own, display_phone_number: '+1 555', verified_name: 'Test' };
      const body = path.startsWith('debug_token') ? { data: { granular_scopes: [{ scope: 'whatsapp_business_management' }] } }
        : path.startsWith(own) ? number
          : path.startsWith('90000/phone_numbers') ? { data: [number, { id: '22222', display_phone_number: '+20 101', status: 'PENDING' }] } : { data: [] };
      return new Response(JSON.stringify(body), { status: 200 });
    }));
    let known: () => Promise<string[]> = async () => [];
    const t = await makeApp({ whatsapp: cloudWhatsApp({ token: 'tok', phoneNumberId: own, knownAccounts: () => known(), log: () => {} }), config: { wa: { phoneNumberId: own } as any } });
    known = () => t.ctx.repos.webhooks.accounts();
    const admin = (await t.login(ADMIN, 'Admin')).accessToken;
    await t.createClinic(admin);
    const side = async () => (await t.call('GET', '/api/admin/whatsapp', undefined, admin)).body;

    expect(await side()).toMatchObject({ numbers: [{ id: own, connected: true }], templates: [], problem: expect.stringContaining('Send any WhatsApp message') });
    expect((await t.call('PATCH', '/api/admin/clinics/c-test', { waPhoneNumberId: '01012345678' }, admin)).body.error).toBe('phone_not_id');
    expect((await t.call('POST', '/api/admin/clinics/c-test/whatsapp', { phoneNumberId: own }, admin)).status).toBe(200);

    const hook = (id: string, phone_number_id: string) => t.call('POST', '/webhooks/whatsapp', { entry: [{ id, changes: [{ value: { metadata: { phone_number_id } } }] }] });
    await hook('80000', '999'); // not about our number
    expect(await t.ctx.repos.webhooks.accounts()).toEqual([]);
    await hook('90000', own);
    await hook('90000', own); // only the first one submits
    await vi.waitFor(() => expect(submitted).toEqual(['dorak_login', 'dorak_update']));
    const after = await side();
    expect(after.numbers.map((n: any) => n.id)).toEqual([own, '22222']);
    expect(after.templates).toHaveLength(2);
    await t.close();
  });
});
