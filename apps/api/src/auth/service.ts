import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Config } from '../config';
import type { Db } from '../db/client';
import { makeRepos, type User } from '../db/repos';
import type { Sms } from '../messaging/sms';
import type { WhatsApp } from '../messaging/whatsapp';
import { signAccess } from './jwt';
import { maskPhone } from './phone';

export class AuthError extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Is the store review number an admin or clinic staff account? Then its fixed code works as a standing password. */
export const reviewPhoneHasPrivileges = async (db: Db, phone: string) => {
  const repos = makeRepos(db);
  const user = await repos.users.byPhone(phone);
  return Boolean(user && (user.isAdmin || (await repos.clinics.rolesOf(user.id)).length > 0));
};

export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: { id: string; name: string; phone: string; isAdmin: boolean };
  roles: { clinicId: string; role: 'owner' | 'secretary' | 'doctor' }[];
}

/**
 * Phone login.
 *  - A 6-digit code, stored as sha256(pepper, phone, code), valid 5 minutes, 5 guesses.
 *  - Sent with the WhatsApp authentication template; SMS when WhatsApp is not set up or fails.
 *  - Rate limits per phone and per IP, counted in the database so they hold across servers.
 *  - Sessions: a 15-minute JWT plus a rotating refresh token. Reusing an old refresh token
 *    revokes the whole family (someone copied it).
 */
export const authService = (deps: { db: Db; config: Config; whatsapp: WhatsApp; sms: Sms | null; log: (msg: string) => void }) => {
  const { db, config } = deps;
  const repos = makeRepos(db);
  const codeHash = (phone: string, code: string) => sha256(`${config.otpPepper}:${phone}:${code}`);
  const tokenHash = (token: string) => sha256(`${config.otpPepper}:refresh:${token}`);

  const deliver = async (phone: string, code: string): Promise<string> => {
    try {
      if (await deps.whatsapp.sendAuthCode(phone, code)) return 'whatsapp';
    } catch (err) {
      deps.log(`[otp] WhatsApp failed for ${maskPhone(phone)}: ${(err as Error).message}; trying SMS`);
    }
    if (deps.sms) {
      await deps.sms.send(phone, `Your Dorak code is ${code}. It expires in 5 minutes. Do not share it.\nكود دورك: ${code}`);
      return deps.sms.name === 'console' ? 'console' : 'sms';
    }
    if (!config.isProd) return 'none';
    throw new AuthError('otp_unavailable', 503);
  };

  const issue = async (q: Db, user: User, familyId: string, userAgent?: string): Promise<Session> => {
    const r = makeRepos(q);
    const refreshToken = randomBytes(32).toString('base64url');
    await r.auth.createRefresh({
      userId: user.id, familyId, tokenHash: tokenHash(refreshToken), userAgent,
      expiresAt: new Date(Date.now() + config.refreshTtlDays * 86_400_000),
    });
    const roles = (await r.clinics.rolesOf(user.id)).map((x) => ({ clinicId: x.clinic_id, role: x.role }));
    return {
      accessToken: signAccess({ sub: user.id, adm: user.isAdmin || undefined }, config.jwtSecret, config.accessTtlSec),
      refreshToken,
      expiresIn: config.accessTtlSec,
      user: { id: user.id, name: user.name, phone: user.phone ?? '', isAdmin: user.isAdmin },
      roles,
    };
  };

  return {
    /** Send a code. Returns the code itself only outside production (for development and tests). */
    requestCode: async (phone: string, ip?: string) => {
      const now = Date.now();
      const { otp } = config;
      // The store review account gets its fixed code and no message (reviewers can't receive SMS). It sends nothing,
      // so only the per-network limit applies to a plain patient review account: reviewers sign in many times a day.
      // An admin or staff review account keeps the per-number limits, so its fixed code can't be guessed quickly.
      const review = config.review?.phone === phone ? config.review : undefined;
      const limited = !review || config.adminPhones.has(phone) || (await reviewPhoneHasPrivileges(db, phone));
      if (limited && (await repos.auth.countOtpSince({ phone }, new Date(now - 10 * 60_000))) >= otp.perPhone10m) throw new AuthError('too_many_codes', 429);
      if (limited && (await repos.auth.countOtpSince({ phone }, new Date(now - 86_400_000))) >= otp.perPhoneDay) throw new AuthError('too_many_codes', 429);
      if (ip && (await repos.auth.countOtpSince({ ip }, new Date(now - 3_600_000))) >= otp.perIpHour) throw new AuthError('too_many_codes', 429);
      const code = review ? review.code : String(randomInt(0, 1_000_000)).padStart(6, '0');
      const channel = review ? 'review' : await deliver(phone, code);
      await repos.auth.createOtp({ phone, codeHash: codeHash(phone, code), expiresAt: new Date(now + otp.ttlSec * 1000), channel, ip });
      return { channel, expiresIn: otp.ttlSec, devCode: config.isProd ? undefined : code };
    },

    /** Check a code and sign in, creating the account on first login. */
    verifyCode: async (phone: string, code: string, opts: { name?: string; userAgent?: string } = {}): Promise<Session> => {
      // The attempt counter must be saved even when the guess is wrong, so the check runs in its
      // own transaction and the outcome is acted on afterwards.
      const outcome = await db.tx(async (q) => {
        const r = makeRepos(q);
        const otp = await r.auth.latestOtp(phone);
        if (!otp || otp.consumed || otp.expiresAt <= Date.now()) return 'code_expired';
        if (otp.attempts >= config.otp.maxAttempts) return 'too_many_attempts';
        const a = Buffer.from(otp.codeHash, 'hex');
        const b = Buffer.from(codeHash(phone, code), 'hex');
        if (a.length !== b.length || !timingSafeEqual(a, b)) {
          await r.auth.bumpOtpAttempts(otp.id);
          return otp.attempts + 1 >= config.otp.maxAttempts ? 'too_many_attempts' : 'wrong_code';
        }
        await r.auth.consumeOtp(otp.id);
        return 'ok';
      });
      if (outcome !== 'ok') throw new AuthError(outcome, outcome === 'too_many_attempts' ? 429 : 400);
      return db.tx(async (q) => {
        const r = makeRepos(q);
        let user = await r.users.upsertByPhone(phone, opts.name ?? '');
        if (config.adminPhones.has(phone) && !user.isAdmin) {
          await r.users.setAdmin(user.id, true);
          user = { ...user, isAdmin: true };
        }
        await r.users.touchLogin(user.id);
        return issue(q, user, randomUUID(), opts.userAgent);
      });
    },

    /** Swap a refresh token for a new pair. A token that was already used revokes its family. */
    refresh: async (refreshToken: string, userAgent?: string): Promise<Session> => {
      const result = await db.tx(async (q) => {
        const r = makeRepos(q);
        const row = await r.auth.refreshByHash(tokenHash(refreshToken));
        if (!row) return { error: 'invalid_refresh' } as const;
        if (row.used || row.revoked) {
          await r.auth.revokeFamily(row.familyId);
          return { error: 'refresh_reused' } as const;
        }
        if (row.expiresAt <= Date.now()) return { error: 'refresh_expired' } as const;
        const user = await r.users.byId(row.userId);
        if (!user) return { error: 'invalid_refresh' } as const;
        await r.auth.markRefreshUsed(row.id);
        return { session: await issue(q, user, row.familyId, userAgent) };
      });
      if ('error' in result) throw new AuthError(result.error as string, 401);
      return result.session;
    },

    /** Development only: a session for an account without a code (POST /dev/login). Refuses in production, whoever calls it. */
    devSession: async (userId: string, userAgent?: string): Promise<Session> => {
      const user = config.isProd ? null : await repos.users.byId(userId);
      if (!user) throw new AuthError('not_found', 404);
      return issue(db, user, randomUUID(), userAgent);
    },

    logout: async (refreshToken: string) => {
      await db.tx(async (q) => {
        const r = makeRepos(q);
        const row = await r.auth.refreshByHash(tokenHash(refreshToken));
        if (row) await r.auth.revokeFamily(row.familyId);
      });
    },
  };
};
export type AuthService = ReturnType<typeof authService>;
