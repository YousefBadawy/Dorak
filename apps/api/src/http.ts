import type { LiveUpdates } from './messaging/live';
import { isIP } from 'node:net';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Role } from '@dorak/core';
import type { Config } from './config';
import type { Db } from './db/client';
import type { Repos, StaffRole, User } from './db/repos';
import type { AuthService } from './auth/service';
import { AuthError } from './auth/service';
import { verifyAccess } from './auth/jwt';
import { EveningError, type EveningService } from './evenings';
import type { WhatsApp } from './messaging/whatsapp';
import type { Notifier } from './messaging/notify';
import type { AskAssistant } from './assistant';
import type { SizeVisit } from './ai';
import type { RulebookStore } from './rulebook';

/** Everything a route module needs. */
export interface AppCtx {
  config: Config;
  db: Db;
  repos: Repos;
  evenings: EveningService;
  auth: AuthService;
  whatsapp: WhatsApp;
  notify: Notifier;
  live: LiveUpdates;
  /** The health assistant's model call (answers null when there is no key or no answer). */
  assistant: AskAssistant;
  /** The AI's guess of how long a visit will take from the patient's note (null: no key or no answer). */
  sizeVisit: SizeVisit;
  /** The rules both assistants follow, edited by admins. */
  rulebook: RulebookStore;
  now: () => number;
}

export class HttpError extends Error {
  constructor(public code: string, public status = 400, public extra?: Record<string, unknown>) {
    super(code);
  }
}

/** Validate input with zod; failures become a 400 with the field paths. */
export const parse = <S extends z.ZodType>(schema: S, data: unknown): z.infer<S> => {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new HttpError('invalid', 400, { issues: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
  }
  return r.data;
};

/** One error shape for every failure: { ok: false, error: code }. */
export const errorHandler = (onUnexpected: (err: Error, route: string) => void) => (err: unknown, req: FastifyRequest, reply: FastifyReply) => {
  if (err instanceof HttpError) return reply.code(err.status).send({ ok: false, error: err.code, ...err.extra });
  if (err instanceof AuthError || err instanceof EveningError) return reply.code(err.status).send({ ok: false, error: err.code });
  const e = err as { statusCode?: number; code?: string; message?: string };
  if (e.statusCode === 429) return reply.code(429).send({ ok: false, error: 'rate_limited' });
  if (e.statusCode && e.statusCode < 500) return reply.code(e.statusCode).send({ ok: false, error: e.code ?? 'bad_request' });
  req.log.error(err);
  onUnexpected(err instanceof Error ? err : new Error(String(err)), `${req.method} ${req.routeOptions.url ?? ''}`);
  return reply.code(500).send({ ok: false, error: 'server_error' });
};

// ---------------------------------------------------------------- who is calling

export interface Caller {
  user: User;
}

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: Buffer;
    caller?: Caller | null;
  }
}

/**
 * The caller's address, for rate limits. X-Forwarded-For can be written by the caller, so only what our own proxy adds
 * counts: X-Real-IP (Railway's edge sets it), else the last X-Forwarded-For entry (added by the nearest proxy).
 */
export const clientIp = (req: FastifyRequest, behindProxy: boolean): string => {
  if (behindProxy) {
    const real = req.headers['x-real-ip'];
    if (typeof real === 'string' && isIP(real.trim())) return real.trim();
    const last = String(req.headers['x-forwarded-for'] ?? '').split(',').pop()?.trim() ?? '';
    if (isIP(last)) return last;
  }
  return req.ip;
};

export const bearer = (h?: string) => (h && /^Bearer\s+/i.test(h) ? h.replace(/^Bearer\s+/i, '').trim() : undefined);

/** The signed-in user, or null. A token for a deleted account counts as no token. */
export const userFromToken = async (ctx: AppCtx, token?: string): Promise<User | null> => {
  if (!token) return null;
  const claims = verifyAccess(token, ctx.config.jwtSecret, ctx.now());
  if (!claims) return null;
  return (await ctx.repos.users.byId(claims.sub)) ?? null;
};

export const optionalUser = async (ctx: AppCtx, req: FastifyRequest): Promise<User | null> => {
  if (req.caller === undefined) {
    const token = bearer(req.headers.authorization);
    const user = await userFromToken(ctx, token);
    if (token && !user) throw new HttpError('unauthorized', 401); // expired or revoked: the client should refresh
    req.caller = user ? { user } : null;
  }
  return req.caller?.user ?? null;
};

export const requireUser = async (ctx: AppCtx, req: FastifyRequest): Promise<User> => {
  const u = await optionalUser(ctx, req);
  if (!u) throw new HttpError('unauthorized', 401);
  return u;
};

export const requireAdmin = async (ctx: AppCtx, req: FastifyRequest): Promise<User> => {
  const u = await requireUser(ctx, req);
  if (!u.isAdmin) throw new HttpError('forbidden', 403);
  return u;
};

/** A user's staff roles at one clinic. */
export const staffRoles = async (repos: Repos, userId: string, clinicId: string): Promise<StaffRole[]> =>
  (await repos.clinics.rolesOf(userId)).filter((r) => r.clinic_id === clinicId).map((r) => r.role);

/** The engine role a user has at a clinic: owner and secretary run the desk; admins too. */
export const roleAt = async (repos: Repos, user: User | null, clinicId: string): Promise<Role> => {
  if (!user) return 'patient';
  if (user.isAdmin) return 'desk';
  const roles = await staffRoles(repos, user.id, clinicId);
  if (roles.includes('owner') || roles.includes('secretary')) return 'desk';
  if (roles.includes('doctor')) return 'doctor';
  return 'patient';
};

/** Admins, or the clinic's owner, may manage its schedule and staff. */
export const requireClinicManager = async (ctx: AppCtx, req: FastifyRequest, clinicId: string): Promise<User> => {
  const u = await requireUser(ctx, req);
  if (u.isAdmin) return u;
  if ((await staffRoles(ctx.repos, u.id, clinicId)).includes('owner')) return u;
  throw new HttpError('forbidden', 403);
};
