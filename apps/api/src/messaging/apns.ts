import { connect, type ClientHttp2Session } from 'node:http2';
import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import type { Push } from './push';

export interface ApnsConfig { keyId: string; teamId: string; keyP8: string; bundleId: string; sandbox: boolean }
export type ApnsResult = 'ok' | 'invalid';

/**
 * Apple Push over HTTP/2 with a token (.p8) key, shared by iPhone notifications and Live Activity updates.
 * The JWT is reused for 50 minutes (Apple rejects tokens older than an hour and refreshes more often than 20 min).
 */
export const apnsClient = (cfg: ApnsConfig, now: () => number = Date.now) => {
  const key: KeyObject = createPrivateKey(cfg.keyP8.replace(/\\n/g, '\n'));
  const host = cfg.sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
  let jwt: { value: string; at: number } | null = null;
  let session: ClientHttp2Session | null = null;

  const bearer = () => {
    if (jwt && now() - jwt.at < 50 * 60_000) return jwt.value;
    const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${enc({ alg: 'ES256', kid: cfg.keyId })}.${enc({ iss: cfg.teamId, iat: Math.floor(now() / 1000) })}`;
    const sig = sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    jwt = { value: `${unsigned}.${sig}`, at: now() };
    return jwt.value;
  };
  const open = () => {
    if (session && !session.closed && !session.destroyed) return session;
    session = connect(host);
    session.on('error', () => { session = null; });
    session.on('goaway', () => { session = null; });
    return session;
  };

  return {
    bundleId: cfg.bundleId,
    sandbox: cfg.sandbox,
    now,
    /** One push. 'invalid' means the device token is dead and should be forgotten. */
    post: (token: string, headers: { type: 'alert' | 'liveactivity'; topic: string; priority: 5 | 10 }, body: unknown) =>
      new Promise<ApnsResult>((resolve, reject) => {
        const req = open().request({
          ':method': 'POST',
          ':path': `/3/device/${token}`,
          authorization: `bearer ${bearer()}`,
          'apns-push-type': headers.type,
          'apns-topic': headers.topic,
          'apns-priority': String(headers.priority),
          'content-type': 'application/json',
        });
        let status = 0;
        let text = '';
        // a closed stream may never emit 'end', so a timeout rejects by itself
        req.setTimeout(10_000, () => { req.close(); reject(new Error('APNs timeout')); });
        req.on('response', (h) => { status = Number(h[':status']); });
        req.on('data', (d: Buffer) => { text += d.toString(); });
        req.on('end', () => {
          if (status === 200) return resolve('ok');
          if (status === 410 || /BadDeviceToken|Unregistered|ExpiredToken|DeviceTokenNotForTopic/.test(text)) return resolve('invalid');
          reject(new Error(`APNs ${status}: ${text.slice(0, 200)}`));
        });
        req.on('error', reject);
        req.end(JSON.stringify(body));
      }),
  };
};
export type ApnsClient = ReturnType<typeof apnsClient>;

/** iPhone notifications straight through Apple (the app registers its APNs token; no Firebase on iOS). */
export const apnsPush = (apns: ApnsClient): Push => ({
  name: apns.sandbox ? 'apns-sandbox' : 'apns',
  send: (token, msg) =>
    apns.post(token, { type: 'alert', topic: apns.bundleId, priority: 10 }, { aps: { alert: { title: msg.title, body: msg.body }, sound: 'default' }, ...msg.data }),
});
