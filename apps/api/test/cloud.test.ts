import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config';
import { cloudWhatsApp } from '../src/messaging/whatsapp';

// Meta's Cloud API; the network is faked here.
describe('WhatsApp Cloud API', () => {
  afterEach(() => vi.unstubAllGlobals());
  const ok = () => vi.fn(async () => new Response('{}', { status: 200 }));
  const notice = (phone: string) => ({ phone, text: 'Your turn is close' }) as never;

  it('calls Graph v23.0, and sends only to allowed numbers', async () => {
    const fetch = ok();
    vi.stubGlobal('fetch', fetch);
    const wa = cloudWhatsApp({ token: 't', phoneNumberId: '123', template: 'dorak_update', authTemplate: 'dorak_login', allowTo: new Set(['+201001112223']), log: () => {} });
    await wa.send(notice('+201112223334'), { lastInboundAt: Date.now() }); // a demo patient: not sent
    expect(fetch).not.toHaveBeenCalled();
    expect(await wa.sendAuthCode('+201112223334', '123456')).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    await wa.send(notice('+201001112223'), { lastInboundAt: Date.now() });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe('https://graph.facebook.com/v23.0/123/messages');
  });

  it('outside production only admins and listed numbers may get messages; production is open unless listed', () => {
    const dev = loadConfig({ NODE_ENV: 'development', WA_TOKEN: 't', ADMIN_PHONES: '01001112223', OPENWA_ALLOW_TO: '01002223334' });
    expect(dev.wa.provider).toBe('cloud');
    expect([...dev.wa.allowTo!].sort()).toEqual(['+201001112223', '+201002223334']);
    const empty = loadConfig({ NODE_ENV: 'development', WA_TOKEN: 't' });
    expect(empty.wa.allowTo?.size).toBe(0); // nobody: a dev laptop sends nothing until a number is listed
  });
});
