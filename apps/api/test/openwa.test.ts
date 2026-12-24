import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { menuText, openwaWhatsApp, optionNumber, parseOpenWaWebhook } from '../src/messaging/openwa';
import { ADMIN, makeApp } from './helpers';

const SECRET = 'openwa-test-secret-123456';
const SESSION = '8f3c2b1a-9d4e-4c7a-8b2f-1e6d5a4c3b2a';
const ALL_DAY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '00:00' }));
const TRIAL_PHONES = '+201005555555,+201006666666,+201007777777,+201004444444';
const OPENWA_ENV = {
  WA_PROVIDER: 'openwa', OPENWA_URL: 'http://openwa.test:2785', OPENWA_API_KEY: 'owa_test', OPENWA_SESSION_ID: 'dorak-own',
  OPENWA_WEBHOOK_SECRET: SECRET, OPENWA_ALLOW_TO: TRIAL_PHONES,
};

/** A fake OpenWA server: records every send-text call. */
const fakeOpenWa = () => {
  const calls: { url: string; key: string | null; chatId: string; text: string }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, key: new Headers(init.headers).get('x-api-key'), chatId: body.chatId, text: body.text });
    return new Response(JSON.stringify({ messageId: `m${calls.length}` }), { status: 201 });
  }) as unknown as typeof globalThis.fetch;
  return { calls, adapter: openwaWhatsApp({ url: 'http://openwa.test:2785/', apiKey: 'owa_test', sessionId: 'dorak-own', minGapMs: 0, fetch }) };
};

describe('OpenWA adapter', () => {
  it('reads numbered replies in every way patients type them', () => {
    for (const t of ['1', ' 1 ', '١', '1️⃣', '1.', '۱']) expect(optionNumber(t)).toBe(1);
    expect(optionNumber('🔟')).toBe(10);
    for (const t of ['', 'yes', '1 2', '123', 'one']) expect(optionNumber(t)).toBeNull();
  });

  it('sends a numbered menu from the clinic\'s session and maps the reply back to the button', async () => {
    const { calls, adapter } = fakeOpenWa();
    const buttons = [{ id: 'coming', title: 'On my way' }, { id: 'push', title: 'Push me back' }, { id: 'cancel', title: 'Cancel' }];
    await adapter.send({ phone: '+201001234567', name: 'Sara', text: 'Will you make it?', buttons, channel: 'whatsapp' }, { from: SESSION });
    expect(calls[0]).toMatchObject({
      url: `http://openwa.test:2785/api/sessions/${SESSION}/messages/send-text`,
      key: 'owa_test',
      chatId: '201001234567@c.us',
      text: menuText('Will you make it?', buttons),
    });
    expect(calls[0]!.text).toContain('2️⃣ Push me back');
    expect(adapter.buttonFor!('+201001234567', '٢')).toBe('push');
    expect(adapter.buttonFor!('+201001234567', 'cancel')).toBe('cancel');
    expect(adapter.buttonFor!('+201001234567', '7')).toBeUndefined();
    expect(adapter.buttonFor!('+201009999999', '1')).toBeUndefined();

    // A later message without options retires the old menu, so a stray "1" isn't misread.
    await adapter.send({ phone: '+201001234567', name: 'Sara', text: 'See you soon', channel: 'whatsapp' }, { from: null });
    expect(calls[1]!.url).toContain('/sessions/dorak-own/');
    expect(adapter.buttonFor!('+201001234567', '1')).toBeUndefined();
  });

  it('with an allowlist, only messages the listed phones', async () => {
    const lines: string[] = [];
    const { calls } = fakeOpenWa();
    const fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, key: null, chatId: JSON.parse(String(init.body)).chatId, text: '' });
      return new Response('{}', { status: 201 });
    }) as unknown as typeof globalThis.fetch;
    const adapter = openwaWhatsApp({ url: 'http://x', apiKey: 'k', sessionId: 's', minGapMs: 0, fetch, allowTo: new Set(['+201001234567']), log: (l) => lines.push(l) });
    await adapter.send({ phone: '+201234445556', name: 'Demo', text: 'Will you make it?', channel: 'whatsapp' }, {});
    expect(await adapter.sendAuthCode('+201234445556', '111111')).toBe(false);
    expect(calls).toHaveLength(0);
    expect(lines[0]).toMatch(/not sent/);
    await adapter.send({ phone: '+201001234567', name: 'Trial', text: 'hi', channel: 'whatsapp' }, {});
    expect(calls).toHaveLength(1);
  });

  it('sends login codes from Dorak\'s own session', async () => {
    const { calls, adapter } = fakeOpenWa();
    expect(await adapter.sendAuthCode('+201001234567', '123456')).toBe(true);
    expect(calls[0]!.url).toContain('/sessions/dorak-own/');
    expect(calls[0]!.text).toContain('123456');
  });

  it('keeps only one-to-one text from patients, and needs a phone for @lid senders', () => {
    const msg = (data: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
      parseOpenWaWebhook({ event: 'message.received', sessionId: SESSION, data: { id: 'x1', from: '201001234567@c.us', body: 'hi', type: 'text', ...data }, ...extra });
    expect(msg({}).messages[0]).toMatchObject({ phone: '+201001234567', phoneNumberId: SESSION, text: 'hi', id: `openwa:${SESSION}:x1` });
    expect(msg({ fromMe: true }).messages).toHaveLength(0);
    expect(msg({ isGroup: true, from: '120363021234567890@g.us' }).messages).toHaveLength(0);
    expect(msg({ type: 'image', body: '' }).messages).toHaveLength(0);
    expect(parseOpenWaWebhook({ event: 'message.ack', data: {} }).messages).toHaveLength(0);
    expect(msg({ from: '98765432109876@lid' })).toEqual({ messages: [], unresolved: 1 });
    expect(msg({ from: '98765432109876@lid', senderPhone: '201001234567' }).messages[0]!.phone).toBe('+201001234567');
  });
});

describe('OpenWA configuration', () => {
  const PROD = { NODE_ENV: 'production', JWT_SECRET: 'j'.repeat(40), OTP_PEPPER: 'p'.repeat(40), DATABASE_URL: 'postgres://x', CORS_ORIGINS: 'https://a.test' };
  it('needs its settings, and an explicit opt-in plus a webhook secret in production', () => {
    expect(() => loadConfig({ WA_PROVIDER: 'openwa' })).toThrow(/OPENWA_URL[\s\S]*OPENWA_API_KEY[\s\S]*OPENWA_SESSION_ID/);
    expect(() => loadConfig({ ...OPENWA_ENV, OPENWA_WEBHOOK_SECRET: 'short' })).toThrow(/16 characters/);
    expect(loadConfig(OPENWA_ENV).wa.provider).toBe('openwa');
    expect(() => loadConfig({ ...PROD, ...OPENWA_ENV })).toThrow(/ALLOW_UNOFFICIAL_WHATSAPP/);
    expect(() => loadConfig({ ...PROD, ...OPENWA_ENV, OPENWA_WEBHOOK_SECRET: '', ALLOW_UNOFFICIAL_WHATSAPP: 'true' })).toThrow(/OPENWA_WEBHOOK_SECRET/);
    expect(loadConfig({ ...PROD, ...OPENWA_ENV, ALLOW_UNOFFICIAL_WHATSAPP: 'true' }).openwa?.sessionId).toBe('dorak-own');
    // Outside production the allowlist always applies (listed phones plus admins); in production only when set.
    const dev = loadConfig({ ...OPENWA_ENV, OPENWA_ALLOW_TO: '01001234567', ADMIN_PHONES: '01159999999' }).openwa!.allowTo!;
    expect([...dev].sort()).toEqual(['+201001234567', '+201159999999']);
    expect(loadConfig({ ...OPENWA_ENV, OPENWA_ALLOW_TO: '' }).openwa!.allowTo!.size).toBe(0);
    expect(loadConfig({ ...PROD, ...OPENWA_ENV, OPENWA_ALLOW_TO: '', ALLOW_UNOFFICIAL_WHATSAPP: 'true' }).openwa!.allowTo).toBeUndefined();
    expect(() => loadConfig({ ...OPENWA_ENV, OPENWA_ALLOW_TO: 'not-a-phone' })).toThrow(/OPENWA_ALLOW_TO/);
    expect(() => loadConfig({ WA_PROVIDER: 'cloud' })).toThrow(/WA_TOKEN/);
    expect(() => loadConfig({ WA_PROVIDER: 'telegram' })).toThrow(/WA_PROVIDER/);
  });
});

describe('OpenWA webhook', () => {
  let t: Awaited<ReturnType<typeof makeApp>>;
  let wa: ReturnType<typeof fakeOpenWa>;
  let seq = 0;
  beforeAll(async () => {
    wa = fakeOpenWa();
    t = await makeApp({ env: OPENWA_ENV, whatsapp: wa.adapter });
    const admin = await t.login(ADMIN);
    await t.createClinic(admin.accessToken, 'c-owa', { waPhoneNumberId: SESSION, sessions: ALL_DAY });
  });
  afterAll(() => t.close());

  const delivery = (from: string, body: string, opts: { session?: string; id?: string } = {}) => ({
    event: 'message.received',
    timestamp: new Date().toISOString(),
    sessionId: opts.session ?? SESSION,
    idempotencyKey: `msg_${++seq}`,
    data: { id: opts.id ?? `true_${from}@c.us_${seq}`, from: `${from}@c.us`, chatId: `${from}@c.us`, body, type: 'text', fromMe: false, isGroup: false, kind: 'individual' },
  });
  const post = (payload: unknown, sign: 'good' | 'bad' | 'none' = 'good') => {
    const raw = JSON.stringify(payload);
    const sig = `sha256=${createHmac('sha256', sign === 'bad' ? 'wrong-secret-0000000' : SECRET).update(raw).digest('hex')}`;
    return t.app.inject({
      method: 'POST', url: '/webhooks/openwa', payload: raw,
      headers: { 'content-type': 'application/json', ...(sign === 'none' ? {} : { 'x-openwa-signature': sig }) },
    });
  };
  const settle = () => t.ctx.notify.idle();
  const lastTo = (phone: string) => [...wa.calls].reverse().find((c) => c.chatId === `${phone}@c.us`)!;

  it('refuses unsigned and wrongly signed deliveries', async () => {
    expect((await post(delivery('201004444444', 'hi'), 'none')).statusCode).toBe(401);
    expect((await post(delivery('201004444444', 'hi'), 'bad')).statusCode).toBe(401);
  });

  it('books end to end with numbered replies, from the clinic\'s own session', async () => {
    const from = '201005555555';
    await post(delivery(from, 'عايز احجز'));
    await settle();
    expect(lastTo(from).text).toContain('2️⃣ English');
    await post(delivery(from, '2'));
    await settle();
    expect(lastTo(from).text).toMatch(/full name/);
    expect(lastTo(from).url).toContain(`/sessions/${SESSION}/`);
    await post(delivery(from, 'Mona Adel'));
    await settle();
    // Keep picking option 1 (first reason, skip the note, earliest range) until booked.
    const booked = () => wa.calls.some((c) => c.chatId === `${from}@c.us` && /^Booked: Mona Adel/.test(c.text));
    for (let i = 0; i < 6 && !booked(); i++) {
      expect(lastTo(from).text).toContain('1️⃣');
      await post(delivery(from, '1'));
      await settle();
    }
    expect(booked()).toBe(true);
    const mona = await t.login(`+${from}`);
    const mine = await t.call('GET', '/api/me/bookings', undefined, mona.accessToken);
    expect(mine.body.bookings[0]).toMatchObject({ clinicId: 'c-owa', name: 'Mona Adel', status: 'booked' });
  });

  it('ignores retried deliveries and messages to sessions no clinic owns', async () => {
    const from = '201006666666';
    await post(delivery(from, 'hello', { id: 'same-id' }));
    await post(delivery(from, 'hello', { id: 'same-id' }));
    await settle();
    expect(wa.calls.filter((c) => c.chatId === `${from}@c.us`)).toHaveLength(1);
    const before = wa.calls.length;
    expect((await post(delivery('201007777777', 'hello', { session: 'someone-else' }))).statusCode).toBe(200);
    await settle();
    expect(wa.calls.length).toBe(before);
  });

  it('ignores chats from anyone not on the allowlist', async () => {
    const before = wa.calls.length;
    expect((await post(delivery('201008888888', 'عايز احجز'))).statusCode).toBe(200);
    await settle();
    expect(wa.calls.length).toBe(before);
    expect(t.whatsappSent.some((n) => n.phone === '+201008888888')).toBe(false);
  });
});

describe('OpenWA webhook when another provider is configured', () => {
  it('does not exist', async () => {
    const t = await makeApp();
    const r = await t.app.inject({ method: 'POST', url: '/webhooks/openwa', payload: { event: 'message.received' } });
    expect(r.statusCode).toBe(404);
    await t.close();
  });
});
