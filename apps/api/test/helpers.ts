import { addDays, dayKey, type Notice } from '@dorak/core';
import { buildApp } from '../src/app';
import { loadConfig, type Config } from '../src/config';
import { openDb, type Db } from '../src/db/client';
import type { WhatsApp } from '../src/messaging/whatsapp';
import type { Push } from '../src/messaging/push';
import type { Sms } from '../src/messaging/sms';
import { mockLive, type LiveSent } from '../src/messaging/live';
import type { AskAssistant } from '../src/assistant';
import type { SizeVisit } from '../src/ai';

export const ADMIN = '+201000000001';

/**
 * A whole API on an in-memory PGlite database. WhatsApp and push are captured instead of sent.
 * Pass the same `db` to a second call to simulate a server restart.
 */
export const makeApp = async (
  opts: { db?: Db; config?: Partial<Config>; env?: Record<string, string>; now?: () => number; sms?: Sms; whatsapp?: WhatsApp; assistant?: AskAssistant; sizeVisit?: SizeVisit } = {},
) => {
  const db = opts.db ?? (await openDb());
  const config: Config = {
    ...loadConfig({ NODE_ENV: 'test', ADMIN_PHONES: ADMIN, ...opts.env }),
    logLevel: 'silent',
    clinicListMs: 0, // tests read the doctor list right after changing it
    serveWeb: false,
    ...opts.config,
  };
  const whatsappSent: Notice[] = [];
  const pushSent: { token: string; body: string; via: 'fcm' | 'apns' }[] = [];
  // A given adapter (e.g. the real OpenWA one on a fake network) still records every notice here.
  const inner = opts.whatsapp;
  const whatsapp: WhatsApp = {
    name: inner?.name ?? 'mock',
    send: async (n, o) => {
      whatsappSent.push(n);
      await inner?.send(n, o);
    },
    sendAuthCode: async (phone, code) => (inner ? inner.sendAuthCode(phone, code) : false),
    buttonFor: inner?.buttonFor,
    setup: inner?.setup,
  };
  const pushVia = (via: 'fcm' | 'apns'): Push => ({
    name: `test-${via}`,
    send: async (token, msg) => {
      pushSent.push({ token, body: msg.body, via });
      return token.startsWith('dead') ? 'invalid' : 'ok';
    },
  });
  const push = pushVia('fcm');
  const liveSent: LiveSent[] = [];
  const live = mockLive(() => {}, liveSent);
  // no model by default, so tests never reach a real API even with a key in the environment
  const built = await buildApp({ config, db, whatsapp, sms: opts.sms ?? null, push, iosPush: pushVia('apns'), live, now: opts.now, assistant: opts.assistant ?? (async () => null), sizeVisit: opts.sizeVisit ?? (async () => null) });
  await built.app.ready();
  const { app } = built;

  const call = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown, token?: string) => {
    const res = await app.inject({
      method, url, payload: body as never,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    });
    return { status: res.statusCode, body: res.json() as any };
  };

  /** Log in by phone (dev mode returns the code) and return the session. */
  const login = async (phone: string, name?: string) => {
    const req = await call('POST', '/api/auth/otp/request', { phone });
    if (req.status !== 200) throw new Error(`otp request failed: ${JSON.stringify(req.body)}`);
    const ver = await call('POST', '/api/auth/otp/verify', { phone, code: req.body.devCode, name });
    if (ver.status !== 200) throw new Error(`otp verify failed: ${JSON.stringify(ver.body)}`);
    return ver.body as { accessToken: string; refreshToken: string; user: { id: string; phone: string; isAdmin: boolean } };
  };

  /** A clinic open every day 00:00–23:00 in Cairo, created through the admin API. */
  const createClinic = async (adminToken: string, id = 'c-test', extra: Record<string, unknown> = {}) => {
    const r = await call('POST', '/api/admin/clinics', {
      id,
      clinic: { name: 'Test Clinic', area: 'Dokki', address: '1 Test St', deskPhone: '+20233333333' },
      doctor: { name: 'Dr. Test', specialty: 'GP', fee: 300 },
      sessions: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:00' })),
      ...extra,
    }, adminToken);
    if (r.status !== 200) throw new Error(`create clinic failed: ${JSON.stringify(r.body)}`);
    return r.body.clinic;
  };

  const tomorrow = () => addDays(dayKey(Date.now(), 'Africa/Cairo'), 1);

  const close = async (keepDb = false) => {
    await app.close();
    if (!keepDb) await db.close();
  };

  return { app, db, ctx: built.ctx, tick: built.tick, call, login, createClinic, tomorrow, whatsappSent, pushSent, liveSent, close };
};
