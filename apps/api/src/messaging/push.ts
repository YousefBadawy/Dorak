import { createSign } from 'node:crypto';

/** Push notifications to the native apps. FCM delivers to both Android and iOS (via APNs). */
export interface Push {
  name: string;
  /** 'invalid' means the token is dead and should be deleted. */
  send: (token: string, msg: { title: string; body: string; data?: Record<string, string> }) => Promise<'ok' | 'invalid'>;
  /** A silent data message (Android live notification updates); urgent = high priority. */
  sendData?: (token: string, data: Record<string, string>, urgent: boolean) => Promise<'ok' | 'invalid'>;
}

export const mockPush = (log: (line: string) => void = console.log): Push => ({
  name: 'mock',
  send: async (token, msg) => {
    log(`[push:mock] → ${token.slice(0, 12)}…: ${msg.body}`);
    return 'ok';
  },
  sendData: async (token, data) => {
    log(`[push:mock] data → ${token.slice(0, 12)}…: ${data.type ?? ''}`);
    return 'ok';
  },
});

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

/**
 * Firebase Cloud Messaging HTTP v1. FCM_SERVICE_ACCOUNT_JSON holds the service-account key
 * (the JSON downloaded from Firebase console → Project settings → Service accounts).
 */
export const fcmPush = (serviceAccountJson: string): Push => {
  const sa = JSON.parse(serviceAccountJson) as ServiceAccount;
  if (!sa.project_id || !sa.client_email || !sa.private_key) throw new Error('FCM_SERVICE_ACCOUNT_JSON is missing fields');
  let cached: { token: string; exp: number } | null = null;

  const accessToken = async () => {
    if (cached && cached.exp > Date.now() + 60_000) return cached.token;
    const iat = Math.floor(Date.now() / 1000);
    const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp: iat + 3600,
    })}`;
    const sig = createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url');
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`FCM auth ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { access_token: string; expires_in: number };
    cached = { token: data.access_token, exp: Date.now() + data.expires_in * 1000 };
    return cached.token;
  };

  const post = async (message: Record<string, unknown>): Promise<'ok' | 'invalid'> => {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return 'ok';
    const text = await res.text();
    if (res.status === 404 || text.includes('UNREGISTERED') || text.includes('registration-token-not-registered')) return 'invalid';
    throw new Error(`FCM ${res.status}: ${text.slice(0, 200)}`);
  };

  return {
    name: 'fcm',
    sendData: (token, data, urgent) => post({ token, data, android: { priority: urgent ? 'high' : 'normal', ttl: '300s' } }),
    send: async (token, msg) => {
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: msg.title, body: msg.body },
            data: msg.data ?? {},
            android: { priority: 'high', notification: { channel_id: 'queue' } },
            apns: { payload: { aps: { sound: 'default' } } },
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return 'ok';
      const text = await res.text();
      if (res.status === 404 || text.includes('UNREGISTERED') || text.includes('registration-token-not-registered')) return 'invalid';
      throw new Error(`FCM ${res.status}: ${text.slice(0, 200)}`);
    },
  };
};
