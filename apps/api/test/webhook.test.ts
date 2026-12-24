import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, makeApp } from './helpers';

const SECRET = 'test-app-secret';
const PNID = '111222333';
// Open around the clock, so tonight has bookable ranges whenever the tests run.
const ALL_DAY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '00:00' }));

let t: Awaited<ReturnType<typeof makeApp>>;
let seq = 0;
beforeAll(async () => {
  t = await makeApp({ env: { WA_APP_SECRET: SECRET, WA_VERIFY_TOKEN: 'verify-me' } });
  const admin = await t.login(ADMIN);
  await t.createClinic(admin.accessToken, 'c-wa', { waPhoneNumberId: PNID, sessions: ALL_DAY });
});
afterAll(() => t.close());

const message = (from: string, m: Record<string, unknown>, opts: { pnid?: string; id?: string } = {}) => ({
  object: 'whatsapp_business_account',
  entry: [{
    changes: [{
      field: 'messages',
      value: {
        messaging_product: 'whatsapp',
        metadata: { phone_number_id: opts.pnid ?? PNID },
        contacts: [{ wa_id: from, profile: { name: 'Sara WA' } }],
        messages: [{ id: opts.id ?? `wamid.${++seq}`, from, timestamp: '0', ...m }],
      },
    }],
  }],
});
const text = (body: string) => ({ type: 'text', text: { body } });
const button = (id: string, title = id) => ({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title } } });

const post = (payload: unknown, sign: 'good' | 'bad' | 'none' = 'good') => {
  const raw = JSON.stringify(payload);
  const sig = `sha256=${createHmac('sha256', sign === 'bad' ? 'wrong' : SECRET).update(raw).digest('hex')}`;
  return t.app.inject({
    method: 'POST', url: '/webhooks/whatsapp', payload: raw,
    headers: { 'content-type': 'application/json', ...(sign === 'none' ? {} : { 'x-hub-signature-256': sig }) },
  });
};
const lastTo = (phone: string) => [...t.whatsappSent].reverse().find((n) => n.phone === phone)!;
const settle = () => t.ctx.notify.idle();

describe('WhatsApp webhook', () => {
  it('answers Meta\'s verification challenge only with the right token', async () => {
    const ok = await t.app.inject({ method: 'GET', url: '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42' });
    expect(ok.body).toBe('42');
    const bad = await t.app.inject({ method: 'GET', url: '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42' });
    expect(bad.statusCode).toBe(403);
  });

  it('refuses unsigned and wrongly signed calls', async () => {
    expect((await post(message('201001111111', text('hi')), 'none')).statusCode).toBe(401);
    expect((await post(message('201001111111', text('hi')), 'bad')).statusCode).toBe(401);
  });

  it('books end to end on WhatsApp, routed to the clinic that owns the number, and links the account', async () => {
    const from = '201001111111';
    const phone = `+${from}`;
    expect((await post(message(from, text('عايز احجز')))).statusCode).toBe(200);
    await settle();
    expect(lastTo(phone).buttons?.map((b) => b.id)).toEqual(['lang:ar', 'lang:en']);
    await post(message(from, button('lang:en', 'English')));
    await settle();
    expect(lastTo(phone).text).toMatch(/full name/);
    await post(message(from, text('Sara Ali')));
    await settle();
    expect(lastTo(phone).buttons?.some((b) => b.id === 'reason:followup')).toBe(true);
    await post(message(from, button('reason:followup', 'Follow-up')));
    await post(message(from, button('skip', 'Skip')));
    await settle();
    expect(lastTo(phone).buttons!.slice(0, 2).map((b) => b.title)).toEqual(['Today', 'Tomorrow']);
    await post(message(from, button(lastTo(phone).buttons![0]!.id)));
    await settle();
    const range = lastTo(phone).buttons!.find((b) => b.id.startsWith('range:'))!;
    await post(message(from, button(range.id, range.title)));
    await settle();
    const booked = t.whatsappSent.find((n) => n.phone === phone && /^Booked: Sara Ali/.test(n.text))!;
    expect(booked.text).toMatch(/Your turn is expected around \d/);
    expect(booked.text).not.toMatch(/ min\b/); // the visit's length is the clinic's business

    // The booking belongs to an account for that phone; signing in later shows it.
    const sara = await t.login(phone);
    const mine = await t.call('GET', '/api/me/bookings', undefined, sara.accessToken);
    expect(mine.body.bookings).toHaveLength(1);
    expect(mine.body.bookings[0]).toMatchObject({ clinicId: 'c-wa', name: 'Sara Ali', status: 'booked' });
    const me = await t.call('GET', '/api/me', undefined, sara.accessToken);
    expect(me.body.user.name).toBe('Sara Ali');
  });

  it('books another day in the chat; asking about that visit or cancelling it reaches that day', async () => {
    const from = '201006666666';
    const phone = `+${from}`;
    for (const m of [text('book'), button('lang:en'), text('Omar Nabil'), button('reason:new'), button('skip')]) {
      await post(message(from, m));
      await settle();
    }
    await post(message(from, text('tomorrow')));
    await settle();
    expect(lastTo(phone).text).toMatch(/\(Tomorrow\)/);
    await post(message(from, button(lastTo(phone).buttons!.find((b) => b.id.startsWith('range:'))!.id)));
    await settle();
    expect(lastTo(phone).text).toMatch(/^Booked: Omar Nabil with Dr\. Test, Tomorrow, /);
    const admin = await t.login(ADMIN);
    const evening = (day: string) => t.call('GET', `/api/clinics/c-wa/evenings/${day}`, undefined, admin.accessToken).then((r) => Object.values(r.body.state.entries) as any[]);
    expect((await evening(t.tomorrow())).find((e) => e.phone === phone)).toMatchObject({ name: 'Omar Nabil', status: 'booked' });
    expect((await evening('current')).some((e) => e.phone === phone)).toBe(false);
    await post(message(from, text('when is my turn')));
    await settle();
    expect(lastTo(phone).text).toMatch(/estimated turn Tomorrow, /);
    await post(message(from, text('cancel')));
    await settle();
    expect(lastTo(phone).text).toMatch(/^Cancelled Omar Nabil/);
  });

  it('a visit booked in the app for another day can be cancelled on WhatsApp, in the language they pick', async () => {
    const phone = '+201007777777';
    const p = await t.login(phone, 'Nada Samir');
    const r = await t.call('POST', `/api/clinics/c-wa/evenings/${t.tomorrow()}/commands`, { command: { type: 'book', rangeId: 'r10', reason: 'followup', source: 'app' } }, p.accessToken);
    expect(r.body.ok).toBe(true);
    await post(message(phone.slice(1), text('الغاء')));
    await settle();
    expect(lastTo(phone).buttons?.map((b) => b.id)).toEqual(['lang:ar', 'lang:en']);
    await post(message(phone.slice(1), button('lang:ar')));
    await settle();
    expect(lastTo(phone).text).toMatch(/^تم إلغاء زيارة/);
    const mine = await t.call('GET', '/api/me/bookings', undefined, p.accessToken);
    expect(mine.body.bookings.filter((b: any) => b.status === 'booked')).toHaveLength(0);
  });

  it('ignores Meta\'s retries of the same message and messages to unknown numbers', async () => {
    const from = '201002222222';
    await post(message(from, text('hello'), { id: 'wamid.same' }));
    await post(message(from, text('hello'), { id: 'wamid.same' }));
    await settle();
    expect(t.whatsappSent.filter((n) => n.phone === `+${from}`)).toHaveLength(1);
    const before = t.whatsappSent.length;
    expect((await post(message('201003333333', text('hello'), { pnid: '999' }))).statusCode).toBe(200);
    await settle();
    expect(t.whatsappSent.length).toBe(before);
  });

  it('skips a message with no phone number (a WhatsApp username) instead of booking "+undefined"', async () => {
    const before = t.whatsappSent.length;
    const hidden = message('201004444444', text('book'));
    const msg = hidden.entry[0]!.changes[0]!.value.messages[0] as Record<string, unknown>;
    delete msg.from;
    expect((await post(hidden)).statusCode).toBe(200);
    await settle();
    expect(t.whatsappSent.length).toBe(before);
    expect(t.whatsappSent.some((n) => n.phone.includes('undefined'))).toBe(false);
  });

  it('"I\'m here" on WhatsApp waits for the secretary', async () => {
    await post(message('201001111111', text('وصلت')));
    await settle();
    const admin = await t.login(ADMIN);
    const s = await t.call('GET', '/api/clinics/c-wa/evenings/current', undefined, admin.accessToken);
    const e = Object.values(s.body.state.entries).find((x: any) => x.phone === '+201001111111') as any;
    expect(e.status).toBe('here_claimed');
    expect(s.body.state.alerts.some((a: any) => a.kind === 'arrival' && a.open)).toBe(true);
  });
});
