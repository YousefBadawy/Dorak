import { createHmac, timingSafeEqual } from 'node:crypto';

/** Minimal HS256 JWT (no dependency). Only HS256 is accepted on verify. */

export interface AccessClaims {
  sub: string; // user id
  adm?: boolean;
  typ: 'access';
  iat: number;
  exp: number;
}

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const HEADER = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

const mac = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest();

export const signAccess = (claims: { sub: string; adm?: boolean }, secret: string, ttlSec: number, now = Date.now()): string => {
  const iat = Math.floor(now / 1000);
  const body = b64(JSON.stringify({ ...claims, typ: 'access', iat, exp: iat + ttlSec } satisfies AccessClaims));
  const sig = mac(`${HEADER}.${body}`, secret).toString('base64url');
  return `${HEADER}.${body}.${sig}`;
};

const parse = (part: string): unknown => {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
};

export const verifyAccess = (token: string, secret: string, now = Date.now()): AccessClaims | null => {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, b, s] = parts as [string, string, string];
  const header = parse(h) as { alg?: string } | null;
  if (header?.alg !== 'HS256') return null;
  const expected = mac(`${h}.${b}`, secret);
  const given = Buffer.from(s, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const c = parse(b) as Partial<AccessClaims> | null;
  if (!c || c.typ !== 'access' || typeof c.sub !== 'string' || typeof c.exp !== 'number') return null;
  if (c.exp * 1000 <= now) return null;
  return c as AccessClaims;
};
